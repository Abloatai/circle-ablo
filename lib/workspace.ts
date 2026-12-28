import { headers } from 'next/headers';
import { serverClient } from '@/ablo';
import { db } from '@/db';
import * as t from '@/db/schema';
import { auth } from '@/lib/auth';
import { labels as defaultLabels } from '@/lib/domain/labels';
import { status as defaultStatuses } from '@/lib/domain/status';

/** What a new workspace's agent is called. The seed uses the same name. */
const AGENT_NAME = 'scout';

/**
 * Creates a workspace for someone who just signed up.
 *
 * A new organization is not usable until it has a workflow: an issue points at
 * a status id, so an org with no statuses can hold no issues. The default set
 * is the same one the UI already knows how to render, which is why it is read
 * from lib/domain rather than re-invented here.
 */
export async function createWorkspace(input: {
   userId: string;
   organizationName: string;
   slug: string;
   teamName: string;
   teamKey: string;
}): Promise<{ slug: string; teamKey: string }> {
   const requestHeaders = await headers();
   const teamKey = input.teamKey.toUpperCase();

   const organization = await auth.api.createOrganization({
      body: { name: input.organizationName, slug: input.slug, userId: input.userId },
      headers: requestHeaders,
   });
   if (!organization) throw new Error('Could not create the workspace');

   const team = await auth.api.createTeam({
      body: { name: input.teamName, organizationId: organization.id, key: teamKey },
      headers: requestHeaders,
   });

   await auth.api.addTeamMember({
      body: { teamId: team.id, userId: input.userId },
      headers: requestHeaders,
   });

   // The workflow and labels a new workspace cannot function without: an issue
   // needs a `statusId`. One commit, so it gets all of them or none.
   await serverClient(
      ['workflowState.create', 'label.create'],
      [`org:${organization.id}`]
   ).commits.create({
      wait: 'confirmed',
      operations: [
         ...defaultStatuses.map((status, index) => ({
            action: 'create' as const,
            model: 'workflowState',
            id: `${organization.id}_${status.id}`,
            data: {
               workspaceId: organization.id,
               name: status.name,
               color: status.color,
               category: status.category,
               position: index,
            },
         })),
         ...defaultLabels.map((label) => ({
            action: 'create' as const,
            model: 'label',
            id: `${organization.id}_${label.id}`,
            data: { workspaceId: organization.id, name: label.name, color: label.color },
         })),
      ],
   });

   await provisionAgent({
      organizationId: organization.id,
      teamId: team.id,
      createdBy: input.userId,
   });

   await auth.api.setActiveOrganization({
      body: { organizationId: organization.id },
      headers: requestHeaders,
   });

   return { slug: input.slug, teamKey };
}

/**
 * Gives the workspace its agent.
 *
 * Handing an issue to an agent is an ordinary assignment — the assignee picker
 * lists it beside the people — so a workspace with no agent user has no way to
 * reach the feature at all. Only the seed used to create one, which meant the
 * headline capability of the product existed in the demo data and nowhere else:
 * anyone who signed up got a workspace where it was simply absent.
 *
 * The agent is per workspace rather than one row shared between them. It is
 * referenced by `issue.assignee_id` and by every run, and renaming yours should
 * not rename anyone else's.
 *
 * There is deliberately no `account` row: an agent never signs in. It is
 * reached through `app/api/agent/dispatch`, which mints a session scoped to the
 * run's team.
 */
async function provisionAgent(input: {
   organizationId: string;
   teamId: string;
   createdBy: string;
}): Promise<void> {
   const agentId = `agent_${input.organizationId}`;

   await db.insert(t.user).values({
      id: agentId,
      name: AGENT_NAME,
      // Unique per workspace because `user.email` is unique, and never
      // deliverable — nothing should be able to send here.
      email: `${AGENT_NAME}+${input.organizationId}@agents.invalid`,
      emailVerified: true,
      image: `https://api.dicebear.com/9.x/glass/svg?seed=${AGENT_NAME}`,
      type: 'agent',
      status: 'online',
      timezone: 'UTC',
      createdAt: new Date(),
      updatedAt: new Date(),
   });

   await db.insert(t.member).values({
      id: `member_${agentId}`,
      organizationId: input.organizationId,
      userId: agentId,
      role: 'member',
      createdAt: new Date(),
   });

   await db.insert(t.teamMember).values({
      id: `tm_${agentId}_${input.teamId}`,
      teamId: input.teamId,
      userId: agentId,
      createdAt: new Date(),
   });
}

/** Turns a workspace name into a URL-safe slug. */
export function slugify(value: string): string {
   return value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
}
