import { expect, test } from '../helpers/fixtures';
import { count, one, query } from '../helpers/db';

/**
 * Leaving a team.
 *
 * Asserted against `team_member`, not the sidebar. The hand-written version of
 * this check passed while the membership was completely unchanged, because
 * Better Auth's `removeTeamMember` needs a permission an ordinary member does
 * not have — the sidebar had simply re-rendered.
 */
test('leaving a team removes the membership and keeps the workspace', async ({ alice, who }) => {
   const me = who[0];
   const teamId = `E2EL${Date.now().toString().slice(-6)}`;

   await query(
      `insert into team (id, name, organization_id, created_at, key)
       values ($1, $2, $3, now(), $1)`,
      teamId,
      `E2E Leave ${teamId}`,
      me.orgId
   );
   await query(
      `insert into team_member (id, team_id, user_id, created_at) values ($1, $2, $3, now())`,
      `tm_${teamId}`,
      teamId,
      me.id
   );

   try {
      expect(
         await count(
            `select count(*)::int as n from team_member where team_id = $1 and user_id = $2`,
            teamId,
            me.id
         )
      ).toBe(1);

      await alice.goto(`/${me.orgSlug}/settings/teams/${teamId}`);
      await alice.waitForTimeout(6000);
      await alice.getByRole('button', { name: /^Leave team\.\.\.$/ }).click();
      const dialog = alice.getByRole('alertdialog');
      await dialog.waitFor({ state: 'visible' });
      await dialog.getByRole('button', { name: /^Leave team$/ }).click();
      await alice.waitForTimeout(9000);

      expect(
         await count(
            `select count(*)::int as n from team_member where team_id = $1 and user_id = $2`,
            teamId,
            me.id
         ),
         'the membership row is still there'
      ).toBe(0);

      expect(
         await count(`select count(*)::int as n from member where user_id = $1`, me.id),
         'leaving a team must not leave the workspace'
      ).toBe(1);
   } finally {
      await query(`delete from team_member where team_id = $1`, teamId);
      await query(`delete from team where id = $1`, teamId);
   }
});

/**
 * A page that stays open gets the rows its person may read now.
 *
 * The page is never reloaded: the server ends the person's Ablo sessions, and
 * the browser asks for the next one, with the groups they have by then.
 */
test('an open page follows its person out of a team and back in', async ({
   alice,
   bob,
   secondTab,
   who,
}) => {
   const [me, them] = who;
   const team = await one<{ id: string; key: string }>(
      `select t.id, t.key from team t where t.id = any(string_to_array($1, ',')) and t.id = any(string_to_array($2, ','))
          and exists (select 1 from issue i where i.team_id = t.id) limit 1`,
      me.teamIds.join(','),
      them.teamIds.join(',')
   );
   expect(team, 'the two test people share no team with issues').toBeTruthy();

   const issues = secondTab.locator('a[href*="/issue/"]');
   await secondTab.goto(`/${me.orgSlug}/team/${team!.key}/all`);
   await expect(issues).not.toHaveCount(0, { timeout: 60_000 });
   await secondTab.evaluate(() => Object.assign(window, { stayedOpen: true }));
   const origin = new URL(secondTab.url()).origin;
   const role = await one<{ role: string }>(`select role from member where user_id = $1`, them.id);

   try {
      const left = await alice.request.post(`/api/teams/${team!.id}/leave`, {
         headers: { origin },
      });
      expect(left.status()).toBe(200);
      await expect(issues).toHaveCount(0, { timeout: 60_000 });

      // Adding someone else to a team takes an owner, in their active workspace.
      await query(`update member set role = 'owner' where user_id = $1`, them.id);
      await bob.request.post('/api/auth/organization/set-active', {
         headers: { origin },
         data: { organizationId: them.orgId },
      });
      const joined = await bob.request.post('/api/auth/organization/add-team-member', {
         headers: { origin },
         data: { teamId: team!.id, userId: me.id },
      });
      expect(joined.status(), await joined.text()).toBe(200);
      await expect(issues).not.toHaveCount(0, { timeout: 60_000 });
      expect(await secondTab.evaluate(() => 'stayedOpen' in window)).toBe(true);
   } finally {
      await query(`update member set role = $1 where user_id = $2`, role!.role, them.id);
      await query(
         `insert into team_member (id, team_id, user_id, created_at)
          select $1, $2, $3, now() where not exists
             (select 1 from team_member where team_id = $2 and user_id = $3)`,
         `tm_${team!.id}_${me.id}_back`,
         team!.id,
         me.id
      );
   }
});
