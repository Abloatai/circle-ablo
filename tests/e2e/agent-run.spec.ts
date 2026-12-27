import finishRun from '@/agent/tools/finish_run';
import getAssignment from '@/agent/tools/get_assignment';
import postUpdate from '@/agent/tools/post_update';
import searchIssues from '@/agent/tools/search_issues';
import setStatus from '@/agent/tools/set_status';
import { expect, test } from '../helpers/fixtures';
import { count, one, query } from '../helpers/db';

/**
 * A run, from the request that starts it to the agent's last write.
 *
 * No model and no agent runtime: the tools are called the way the runtime calls
 * them. The app cannot reach a runtime here, so it records the run as failed,
 * which is the server's own write.
 */
test('the agent works for the person who asked, on their team only', async ({ alice, who }) => {
   const [me] = who;
   const issue = await one<{ id: string; team_id: string; agent: string }>(
      `select i.id, i.team_id, u.id as agent from issue i
         join team_member tm on tm.team_id = i.team_id
         join "user" u on u.id = tm.user_id and u.type = 'agent'
        where i.team_id = any(string_to_array($1, ',')) order by i.created_at limit 1`,
      me.teamIds.join(',')
   );
   expect(issue, 'no issue on a team with an agent').toBeTruthy();

   const dispatched = await alice.request.post('/api/agent/dispatch', {
      data: { issueId: issue!.id, agentUserId: issue!.agent, prompt: 'Look into this' },
   });
   expect(dispatched.status(), await dispatched.text()).toBe(502);
   const run = await one<{ id: string; status: string }>(
      `select id, status from agent_run where issue_id = $1 order by created_at desc limit 1`,
      issue!.id
   );
   expect(run?.status).toBe('failed');
   const runId = run!.id;
   const context = {} as never;

   const assignment = await getAssignment.execute!({ runId }, context);
   expect(assignment).toMatchObject({ runId, originalRequest: 'Look into this' });
   const { status, availableStatuses } = assignment as {
      status: string;
      availableStatuses: string[];
   };
   const next = availableStatuses.find((name) => name !== status)!;

   const onTeam = await count(
      `select count(*)::int as n from issue where team_id = $1`,
      issue!.team_id
   );
   expect(await searchIssues.execute!({ runId }, context)).toMatchObject({ matched: onTeam });

   expect(await setStatus.execute!({ runId, status: next }, context)).toEqual({ status: next });
   expect(
      (
         await one<{ name: string }>(
            `select s.name from issue i join workflow_state s on s.id = i.status_id where i.id = $1`,
            issue!.id
         )
      )?.name
   ).toBe(next);

   const body = `agent run ${Date.now()}`;
   await postUpdate.execute!({ runId, body, step: 'reading' }, context);
   expect(
      await count(`select count(*)::int as n from comment where body like $1`, `%${body}%`)
   ).toBe(1);
   expect(
      await count(
         `select count(*)::int as n from notification
           where user_id = $1 and issue_id = $2 and actor_id = $3`,
         me.id,
         issue!.id,
         issue!.agent
      ),
      'the person who asked was not told'
   ).toBeGreaterThan(0);

   await finishRun.execute!({ runId, result: 'done', outcome: 'succeeded' }, context);
   expect(await one(`select status, current_step from agent_run where id = $1`, runId)).toEqual({
      status: 'succeeded',
      current_step: null,
   });

   // Whoever asked is not on the team any more, so neither is the agent.
   const [membership] = await query<{ id: string }>(
      `delete from team_member where team_id = $1 and user_id = $2 returning id`,
      issue!.team_id,
      me.id
   );
   try {
      await expect(getAssignment.execute!({ runId }, context)).rejects.toThrow(
         'no longer on its team'
      );
   } finally {
      await query(
         `insert into team_member (id, team_id, user_id, created_at) values ($1, $2, $3, now())`,
         membership.id,
         issue!.team_id,
         me.id
      );
   }
});
