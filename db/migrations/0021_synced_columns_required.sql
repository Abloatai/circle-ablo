-- Ablo's push refuses the synced tables while their tenant or team may be empty.
-- Rows that are still empty are filled first. One that cannot be filled stops the
-- migration, which then changes nothing.
DO $$
DECLARE
	child record;
	ids text;
	lost text := '';
BEGIN
	FOR child IN SELECT * FROM (VALUES
		('comment', 'issue', 'issue_id'),
		('issue_activity', 'issue', 'issue_id'),
		('issue_link', 'issue', 'issue_id'),
		('project_label', 'project', 'project_id'),
		('project_milestone', 'project', 'project_id'),
		('project_resource', 'project', 'project_id'),
		('project_update', 'project', 'project_id')
	) AS t (name, parent, parent_id) LOOP
		EXECUTE format('UPDATE %I c SET team_id = p.team_id FROM %I p WHERE p.id = c.%I AND c.team_id IS NULL', child.name, child.parent, child.parent_id);
		EXECUTE format('SELECT string_agg(id, '', '' ORDER BY id) FROM %I WHERE team_id IS NULL', child.name) INTO ids;
		IF ids IS NOT NULL THEN
			lost := lost || format(E'\n%s without its %s: %s', child.name, child.parent, ids);
		END IF;
	END LOOP;
	IF lost <> '' THEN
		RAISE EXCEPTION 'These rows have no team, and the issue or project that would tell it is gone. Give each a team_id or delete it, then migrate again.%', lost;
	END IF;
END $$;--> statement-breakpoint
DO $$
DECLARE
	name text;
	names text[] := ARRAY[
		'agent_message', 'agent_run', 'comment', 'cycle', 'document', 'document_folder', 'favorite', 'initiative', 'issue',
		'issue_activity', 'issue_link', 'issue_pull_request', 'label', 'notification', 'project', 'project_label',
		'project_milestone', 'project_resource', 'project_update', 'review_analysis', 'review_finding', 'review_mission',
		'saved_view', 'subscription', 'workflow_state'
	];
	ids text;
	empty text := '';
	tenants text[];
BEGIN
	EXECUTE (SELECT 'SELECT array_agg(DISTINCT tenant) FROM (' || string_agg(format('SELECT ablo_tenant_id AS tenant FROM %I WHERE ablo_tenant_id IS NOT NULL', n), ' UNION ') || ') s' FROM unnest(names) n) INTO tenants;
	FOREACH name IN ARRAY names LOOP
		-- One database belongs to one Ablo organization, so the filled rows tell it for the others.
		IF cardinality(tenants) = 1 THEN
			EXECUTE format('UPDATE %I SET ablo_tenant_id = $1 WHERE ablo_tenant_id IS NULL', name) USING tenants[1];
		END IF;
		EXECUTE format('SELECT string_agg(id, '', '' ORDER BY id) FROM %I WHERE ablo_tenant_id IS NULL', name) INTO ids;
		IF ids IS NOT NULL THEN
			empty := empty || format(E'\n%s: %s', name, ids);
		END IF;
	END LOOP;
	IF empty <> '' THEN
		RAISE EXCEPTION 'These rows have no ablo_tenant_id, and the other rows name % organizations instead of one. Run "pnpm db:backfill", then migrate again.%', COALESCE(cardinality(tenants), 0), empty;
	END IF;
END $$;--> statement-breakpoint
ALTER TABLE "agent_message" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_run" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "comment" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "comment" ALTER COLUMN "team_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "cycle" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "document" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "document_folder" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "favorite" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "initiative" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "issue" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "issue_activity" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "issue_activity" ALTER COLUMN "team_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "issue_link" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "issue_link" ALTER COLUMN "team_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "issue_pull_request" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "label" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "notification" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "project" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "project_label" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "project_label" ALTER COLUMN "team_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "project_milestone" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "project_milestone" ALTER COLUMN "team_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "project_resource" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "project_resource" ALTER COLUMN "team_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "project_update" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "project_update" ALTER COLUMN "team_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "review_analysis" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "review_finding" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "review_mission" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "saved_view" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "workflow_state" ALTER COLUMN "ablo_tenant_id" SET NOT NULL;--> statement-breakpoint
CREATE INDEX "comment_team_idx" ON "comment" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "favorite_entity_idx" ON "favorite" USING btree ("entity_id");--> statement-breakpoint
CREATE INDEX "issue_identifier_only_idx" ON "issue" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "issue_status_idx" ON "issue" USING btree ("status_id");--> statement-breakpoint
CREATE INDEX "issue_activity_team_idx" ON "issue_activity" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "issue_link_team_idx" ON "issue_link" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "issue_pull_request_team_idx" ON "issue_pull_request" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "project_label_team_idx" ON "project_label" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "project_milestone_team_idx" ON "project_milestone" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "project_resource_team_idx" ON "project_resource" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "project_update_team_idx" ON "project_update" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "review_analysis_team_idx" ON "review_analysis" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "review_finding_team_idx" ON "review_finding" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "review_mission_head_idx" ON "review_mission" USING btree ("head_sha");--> statement-breakpoint
CREATE INDEX "subscription_entity_id_idx" ON "subscription" USING btree ("entity_id");