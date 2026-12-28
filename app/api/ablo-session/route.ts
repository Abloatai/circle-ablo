import { sessions } from '@/ablo/sessions';
import { getViewer } from '@/lib/session';

/**
 * Gives the browser its Ablo session.
 *
 * This is the seam between the two halves of the stack: Better Auth says who
 * the request is, and this route translates that into the sync groups they may
 * subscribe to. A participant never asks for its own scope — it gets the org
 * and the teams its membership implies, and nothing else.
 *
 * It is asked again after `sessions.end`, so both answers are read each time.
 */
const handler = sessions.handler({
   authenticate: () => getViewer(),
   grant: ({ principal: viewer }) => ({
      user: { id: viewer.id },
      can: {
         issue: ['read', 'create', 'update', 'delete'],
         comment: ['read', 'create', 'update', 'delete'],
         issueActivity: ['read', 'create'],
         issueLink: ['read', 'create', 'delete'],
         issuePullRequest: ['read', 'create', 'update', 'delete'],
         project: ['read', 'create', 'update'],
         projectLabel: ['read', 'create', 'delete'],
         projectMilestone: ['read', 'create', 'update', 'delete'],
         projectUpdate: ['read', 'create'],
         projectResource: ['read', 'create', 'delete'],
         initiative: ['read', 'create', 'update', 'delete'],
         cycle: ['read', 'create', 'update', 'delete'],
         label: ['read', 'create', 'update', 'delete'],
         workflowState: ['read', 'create', 'update', 'delete'],
         document: ['read', 'create', 'update', 'delete'],
         documentFolder: ['read', 'create', 'update'],
         savedView: ['read', 'create', 'update', 'delete'],
         notification: ['read', 'create', 'update', 'delete'],
         favorite: ['read', 'create', 'delete'],
         subscription: ['read', 'create', 'delete'],
         agentRun: ['read'],
         agentMessage: ['read'],
         reviewMission: ['read'],
         reviewAnalysis: ['read'],
         reviewFinding: ['read'],
      },
      groups: [
         `org:${viewer.organizationId}`,
         `user:${viewer.id}`,
         ...viewer.teamIds.map((teamId) => `team:${teamId}` as const),
      ],
   }),
});

/**
 * `next start` gives a request its own address (`http://localhost:3000`), and the
 * handler refuses a browser that is not on the address of the request. So it is
 * told the one people use.
 */
export const POST = (request: Request) =>
   handler(
      new Request(new URL('/api/ablo-session', process.env.BETTER_AUTH_URL ?? request.url), request)
   );
