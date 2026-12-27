/**
 * The agent's access to Circle's data.
 *
 * Least privilege is enforced here rather than in the prompt: a tool is given a
 * `runId`, loads that run, and then gets a session scoped to the run's team.
 * The model never names a team, an issue outside its run, or a capability — so
 * a confused or adversarial turn cannot widen what the agent can touch.
 */
import Ablo from '@abloatai/ablo';
import { and, asc, eq } from 'drizzle-orm';
import { schema } from '../../ablo/schema';
import { sessions } from '../../ablo/sessions';
import { db } from '../../db';
import { agentRun, comment } from '../../db/schema/app';
import { member, team, teamMember } from '../../db/schema/auth';

export interface RunContext {
   runId: string;
   /** Who handed the work over — they hear about progress. */
   requestedById: string;
   /** The application's organization — every write has to name it. */
   organizationId: string;
   issueId: string | undefined;
   teamId: string;
   agentUserId: string;
   prompt: string;
   /** Scoped to this run's team, with only the operations the agent needs. */
   ablo: ReturnType<typeof runClient>;
}

type Run = typeof agentRun.$inferSelect;

const runClient = (run: Run) =>
   Ablo({
      schema,
      baseURL: process.env.ABLO_API_URL,
      transport: 'http',
      session: () => runSession(run),
   });

/** The agent acts for the person who handed the work over, and only while they are on the run's team. */
async function runSession(run: Run) {
   const asOf = new Date();
   const [requester] = await db
      .select({ id: teamMember.userId })
      .from(teamMember)
      .innerJoin(team, eq(team.id, teamMember.teamId))
      .innerJoin(
         member,
         and(eq(member.organizationId, team.organizationId), eq(member.userId, teamMember.userId))
      )
      .where(and(eq(teamMember.teamId, run.teamId), eq(teamMember.userId, run.requestedById)))
      .limit(1);
   if (!requester) throw new Error('Whoever asked for this run is no longer on its team');

   return sessions.create(
      {
         user: { id: run.requestedById },
         agent: { id: run.agentUserId },
         can: {
            issue: ['read', 'update'],
            comment: ['read', 'create'],
            issuePullRequest: ['read'],
            issueActivity: ['read', 'create'],
            agentRun: ['read', 'update'],
            agentMessage: ['read', 'create'],
            notification: ['create'],
            workflowState: ['read'],
            reviewMission: ['read', 'update'],
            reviewAnalysis: ['read', 'create', 'update'],
            reviewFinding: ['read', 'create', 'update'],
         },
         /**
          * The run's team, its organization, and the person it reports to.
          *
          * The team anchor alone is not enough: `workflowState` is org-scoped, so
          * a team-only session reads zero statuses — and the agent then cannot
          * call `set_status` at all, because `get_assignment` hands it an empty
          * list of names to choose from. It said so itself in a comment before
          * this was found: "no status change was made because the assignment
          * returned no available statuses".
          *
          * This does not widen what the agent can do. The `can` list above is what
          * grants operations, and the only org-scoped model in it is
          * `workflowState`, read-only — which is exactly the reference data it
          * needs to name a status and nothing else. A notification reaches only its
          * own person, so telling them takes their group.
          */
         groups: [`team:${run.teamId}`, `org:${run.organizationId}`, `user:${run.requestedById}`],
      },
      { asOf }
   );
}

async function createRunContext(run: Run): Promise<RunContext> {
   const ablo = runClient(run);
   await ablo.ready();

   return {
      runId: run.id,
      requestedById: run.requestedById,
      organizationId: run.organizationId,
      issueId: run.issueId ?? undefined,
      teamId: run.teamId,
      agentUserId: run.agentUserId,
      prompt: run.prompt,
      ablo,
   };
}

export async function loadRun(runId: string): Promise<RunContext> {
   // Read the run straight from Postgres. It is our own control data, not
   // something humans and agents edit concurrently, so it needs no coordination
   // — and a plain read avoids the sync layer's indexed-read quirks.
   const [run] = await db.select().from(agentRun).where(eq(agentRun.id, runId)).limit(1);
   if (!run) throw new Error(`No agent run ${runId}`);
   return createRunContext(run);
}

/**
 * Resolves a delegated subagent back to the Circle run that created its root
 * Eve session. This keeps authorization in runtime lineage instead of relying
 * on the parent model to copy an opaque run id into every child prompt.
 */
export async function loadRunBySessionId(sessionId: string): Promise<RunContext> {
   const [run] = await db.select().from(agentRun).where(eq(agentRun.sessionId, sessionId)).limit(1);
   if (!run) throw new Error(`No agent run for Eve session ${sessionId}`);
   return createRunContext(run);
}

/**
 * The Ablo comment projection deliberately omits timestamps, and collection
 * pagination does not promise chronological order. Read only the authorized
 * run's exact issue partition here so `get_assignment` can identify the latest
 * teammate instruction deterministically.
 */
export async function listRunComments(context: RunContext) {
   if (!context.issueId) return [];

   return db
      .select({
         authorId: comment.authorId,
         body: comment.body,
         createdAt: comment.createdAt,
      })
      .from(comment)
      .where(
         and(
            eq(comment.organizationId, context.organizationId),
            eq(comment.teamId, context.teamId),
            eq(comment.issueId, context.issueId)
         )
      )
      .orderBy(asc(comment.createdAt), asc(comment.id));
}

/** Body blocks match what the description and comment renderers already read. */
export function textBlocks(text: string) {
   return JSON.stringify(
      text
         .split(/\n{2,}/)
         .map((paragraph) => paragraph.trim())
         .filter(Boolean)
         .map((paragraph) => ({ type: 'paragraph', text: paragraph }))
   );
}

/** Keeps the run row current so the UI can show progress without polling eve. */
export async function reportStep(context: RunContext, currentStep: string) {
   await context.ablo.agentRun.update({
      id: context.runId,
      data: { status: 'running', currentStep },
   });
}

/**
 * A stable key for a write an agent may retry.
 *
 * eve retries a tool call when a connection drops, and the write underneath is
 * usually a `create` with a fresh `crypto.randomUUID()` — so the retry lands a
 * second comment rather than the same one. Ablo dedupes a commit carrying an
 * idempotency key it has already applied, which turns "retried" back into
 * "happened once".
 *
 * Keyed on the run and the content, so one run posting two different updates
 * still gets two.
 */
export function idempotencyKey(runId: string, kind: string, content: string): string {
   let hash = 0;
   for (let i = 0; i < content.length; i++) hash = (hash * 31 + content.charCodeAt(i)) >>> 0;
   return `${runId}:${kind}:${hash.toString(36)}`;
}
