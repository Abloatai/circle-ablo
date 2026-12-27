import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { createAuthMiddleware } from 'better-auth/api';
import { nextCookies } from 'better-auth/next-js';
import { organization } from 'better-auth/plugins';
import { sessions } from '@/ablo/sessions';
import { db } from '@/db';
import { invitationEmail, sendEmail } from '@/lib/email';

/** An Ablo session keeps the groups it began with, so it ends when they change. An open browser asks for the next one by itself. */
const groupsChanged = (id: string) => sessions.end({ user: { id } });

/**
 * Identity for Circle.
 *
 * The organization plugin is what makes the rest of the stack work: it owns
 * `organization`, `member`, `team` and `teamMember`, and puts
 * `activeOrganizationId` / `activeTeamId` on the session. Those are the exact
 * fields Ablo's `identityRoles` read to decide which sync groups a person may
 * subscribe to, so this file is the root of the permission model — not just login.
 */
export const auth = betterAuth({
   appName: 'Circle',
   database: drizzleAdapter(db, { provider: 'pg' }),
   emailAndPassword: { enabled: true },
   user: {
      additionalFields: {
         /** 'agent' rows are eve agents; they are assignable like anyone else. */
         type: { type: 'string', defaultValue: 'human', input: false },
         /** Presence dot in the member lists. */
         status: { type: 'string', defaultValue: 'offline', input: false },
         /** IANA zone, used to show a member's local time. */
         timezone: { type: 'string', required: false },
         /** Job title, shown on the member profile. Editable by the person. */
         title: { type: 'string', required: false },
      },
   },
   hooks: {
      // The organization plugin has no hook for someone who leaves by themselves.
      after: createAuthMiddleware(async (ctx) => {
         const userId = ctx.context.session?.user.id;
         const left =
            ctx.path === '/organization/leave' && !(ctx.context.returned instanceof Error);
         if (left && userId) await groupsChanged(userId);
      }),
   },
   plugins: [
      organization({
         organizationHooks: {
            afterAcceptInvitation: async ({ user }) => void (await groupsChanged(user.id)),
            afterRemoveMember: async ({ user }) => void (await groupsChanged(user.id)),
            afterAddTeamMember: async ({ user }) => void (await groupsChanged(user.id)),
            afterRemoveTeamMember: async ({ user }) => void (await groupsChanged(user.id)),
         },
         teams: { enabled: true, defaultTeam: { enabled: false } },
         async sendInvitationEmail({ id, email, organization: org, inviter }) {
            const base = process.env.BETTER_AUTH_URL ?? 'http://localhost:3000';
            const { subject, text, html } = invitationEmail({
               inviterName: inviter.user.name || inviter.user.email,
               organizationName: org.name,
               acceptUrl: `${base}/invite/${id}`,
            });
            await sendEmail({ to: email, subject, text, html });
         },
         schema: {
            team: {
               additionalFields: {
                  /** Short key in URLs and issue identifiers: CORE, DESIGN. */
                  key: { type: 'string', required: true },
                  icon: { type: 'string', required: false },
                  color: { type: 'string', required: false },
                  /** Set while the team is retired; null while it is active. */
                  archivedAt: { type: 'date', required: false, input: false },
                  /** Free text shown on the team's overview page. */
                  description: { type: 'string', required: false },
               },
            },
         },
      }),
      // Must stay last: it lets server actions set cookies.
      nextCookies(),
   ],
});

export type Session = typeof auth.$Infer.Session;
