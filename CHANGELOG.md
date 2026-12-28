# Changelog

Notable changes to Circle. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

While the major version is `0`, the public surface — the Ablo schema, the
capability grants in `app/api/ablo-session`, and the agent's tool contract — may
change in a minor release.

## [Unreleased]

### Changed

- **Ablo SDK 0.68.0, and no Ablo key in the running app.** Circle signs its
  people, its agent and itself in with a key pair of its own. Whoever deploys it
  has to connect the database again, register the issuer and set five variables:
  see `DEPLOY.md`.
- **An open page follows a change of team by itself**, in every browser of that
  person.
- **`scout` works for the person who asked**, and stops when they leave the team.

### Fixed

- **`scout` tells the person who asked.** Its session lacked that person's group,
  so the notification was refused, and the refusal was swallowed.
- **Ablo accepts the schema on a database made by the migrations.** It refused
  tables whose tenant or team could be empty, and fields without their index. Run
  `pnpm db:migrate` before `ablo-sync push`; it fills empty rows, or names the
  ones it cannot fill.
- **A failed `pnpm db:migrate` says why.**
- **`pnpm db:seed` runs again.** It imported a module that only loads in Next.js.

## [0.6.1]

A patch to how one review tool reports failure.

### Fixed

- **`get_pull_request` returns an error instead of throwing one.** Resolving the
  run and its review mission happened outside the tool's error handling, so a
  failure there escaped as an exception rather than the readable error every
  other path returns. No reviewer could reach it, but a future tool caller on a
  run without a mission would have seen a raw throw.

## [0.6.0]

Code review stops being a fixture. Two models review the same pinned revision,
challenge each other, and Scout publishes one verdict.

### Added

- **Reviews read live from GitHub, and the surface is on.** The sidebar lists
  real pull requests from every enabled repository mapped to one of the viewer's
  teams, with GitHub's actual commits and bounded unified patches — not the same
  six invented diffs everyone used to see.
- **Deploy review team runs GPT and Claude against one pinned revision.** They
  review independently, are then each given the other's report to challenge, and
  Scout reconciles the four reports into a single verdict. A finding survives
  only when its evidence ties back to the inspected diff, and genuine
  disagreement is recorded as disputed rather than collapsed into consensus.
  Missions, per-model analyses and findings are durable, so the UI can follow a
  run in progress and the result outlives it.
- **Reviewers can read the repository around the diff.** `find_repository_files`,
  `read_repository_file`, and `search_repository_code` resolve the repository
  from the review mission and read the exact commit it pinned, so a finding can
  cite the caller, the shared type, or the test that proves it. All three are
  read-only and bounded — capped per file, per page, and per call, with a cursor
  the model follows deliberately instead of pulling in a whole repository. They
  need no GitHub permission beyond the Contents: read the app already has.
- **The issue says the review started.** Deploying the team moves the issue to
  the team's active status and posts one comment naming the pull request and the
  pinned head SHA, so the several minutes the run takes are not silence.

### Fixed

- **A reviewer is authorized by its session, not by a copied id.** The run is
  resolved from the runtime's parent-session lineage rather than from a run id
  the parent model had to retype into every specialist prompt — where a dropped
  one broke the review and an invented one pointed at another run.
- **A reviewer cannot leave its own mission.** Both the pull request and the head
  SHA are checked against the mission that authorized the run. A URL for another
  pull request is refused, and a revision that moved after the review was pinned
  returns an explicit error asking for a new mission instead of quietly reviewing
  code nobody pinned.
- **A failed review says so.** The mission records the reason and is marked
  terminal, and the linked issue gets one comment explaining what happened — a
  run that gave up used to leave the issue exactly as it found it.

## [0.5.7]

A fix to what the agent is actually given to read.

### Fixed

- **The agent was handed markup instead of prose.** Descriptions and comments
  are stored as JSON blocks, and `get_assignment` returned that stored value
  verbatim, so the model read block objects where a person had written a
  sentence. Both come back as text now; comments saved as plain text before the
  block editor are unchanged.
- **Comments reached the agent out of order.** They are read from the issue's
  own partition ordered by time, so the most recent instruction is identifiable
  rather than wherever pagination happened to put it.

### Changed

- **`get_assignment` names which request is live.** `originalRequest` is the
  issue's own, `activeRequest` is the latest teammate comment when there is
  one, and the reply that wakes a resumed run now carries that comment's text
  with it — so a follow-up instruction is in front of the agent instead of one
  tool call away.

## [0.5.6]

The agent can ask for a pull request to be merged. It cannot merge one.

### Added

- **`request_pull_request_merge` writes an approval card into the issue.** Scout
  inspects the pull request, pins the head SHA it read, and stops there. A
  workspace owner or admin sees the repository, the merge method and the exact
  commit in the activity feed, and approves it in Circle — that click is what
  calls GitHub.
- **Approvals are pinned to a revision.** GitHub is asked to merge that SHA, so
  a push landing between the request and the approval fails the merge instead of
  shipping code nobody read. The card records who approved it and the resulting
  commit.

### Changed

- **The GitHub App needs Contents: read and write** for merges. Inspection alone
  does not — leave the permission off and the rest of the integration works
  unchanged, which `DEPLOY.md` now spells out. Branch protections and rules
  still apply: Circle asks GitHub to merge, it does not override it.
- **A merge card is only honoured if Circle signed it.** The card carries an
  HMAC keyed by `AGENT_CHANNEL_SECRET`, and approving one sends only its id —
  the pull request, team, method and SHA are re-read from the workspace's own
  record rather than from the browser.

## [0.5.5]

Circle talks to GitHub through a GitHub App. Pull request links resolve in
private repositories, they stay current after they are pasted, and the agent
can read the pull request an issue is about.

### Added

- **Settings → Integrations connects a GitHub App.** A workspace owner or admin
  installs it, chooses which repositories Circle may see, and assigns each one
  to a team. The page was a directory of cards that connected to nothing; it is
  now the actual installation.
- **Pull requests stay current.** A webhook updates a linked pull request's
  title and state as it moves, instead of leaving whatever the paste captured.
  Deliveries are signature-checked and recorded by id, so GitHub's retries do
  nothing twice.
- **The agent can inspect a pull request** — title, body, commits, changed
  files and a bounded diff — through `get_pull_request`, including in private
  repositories. It only reads a pull request that is linked or mentioned in the
  issue it was assigned, and only from a repository enabled for that issue's
  team.

### Changed

- **`GITHUB_TOKEN` is replaced by `GITHUB_APP_ID`, `GITHUB_APP_SLUG`,
  `GITHUB_APP_PRIVATE_KEY` and `GITHUB_APP_WEBHOOK_SECRET`.** Registering the
  app is walked through in `DEPLOY.md`. Set them on the eve deployment as well
  as the Next.js one, because the agent's tool mints its own installation
  token. Nothing in the tracker requires them; without them, pull request links
  resolve the way they did before, for public repositories only.
- **The app's credentials stay in the environment.** Only GitHub's opaque
  installation id is stored, and every call mints a short-lived installation
  token server-side, so neither the database nor the browser holds a
  credential.

### Migrations

- `0019_broken_romulus` adds `github_installation`, `github_repository` and
  `github_webhook_delivery`. Run `pnpm db:migrate` before deploying.

## [0.5.4]

Circle's lists were still partly drawn from the fixtures the template shipped
with. This release finishes moving them onto the workspace's own data, and
scopes what a picker offers to the team the issue belongs to.

### Added

- **An issue can be put in a cycle from the issue itself** — the properties
  panel, the context menu and the create dialog, which now keeps the cycle you
  opened it from. Making a cycle current or upcoming moves whichever cycle held
  that slot, since a team has one of each.
- **The inbox can delete notifications** — all of them, the read ones, or the
  ones whose issue is done.

### Changed

- **Statuses are offered per team.** A workflow state can belong to a team or to
  the whole workspace, and Circle dropped that when reading it, so every picker
  listed every team's states. A picker now shows the shared states plus the
  team's own, and the command palette narrows Assign to… to the team as well.
- **A cycle's scope and progress are computed in one place**, from the issues
  currently in it. Each view counted for itself before, which is how the
  timeline, the header and the details panel could disagree about the same
  cycle.
- **Team pages accept either the team's id or its key** in the URL, so a link
  built from `CORE` and one built from the id both resolve.

### Fixed

- **Status columns, cycle lists and the insights chart showed the seed's data.**
  Statuses came from a hardcoded array and cycles from a fixture lookup, so a
  workspace that renamed a status or created a cycle saw neither on My Issues,
  a project's issues, a member's profile or the insights panel.
- **Settings entries with no page behind them are disabled** rather than
  linking into a route Circle does not have — the whole Features group, Code &
  reviews, Agent personalization, and the rows in team settings and
  notification preferences whose control wrote nowhere.
- **A team with no cycles yet gets an empty state** instead of a blank column.

## [0.5.3]

This release makes an assigned agent something you can talk to: reply in the
issue comments and the run you already have picks the conversation back up.

### Added

- **A comment on an issue an agent is assigned to reaches the agent.** Posting a
  reply wakes its session and asks it to read the discussion again, so a
  follow-up question or a correction lands in the run that is already open
  instead of needing a fresh assignment. The comment stays the source of truth:
  the route takes a comment id, re-reads it under your workspace and team, and
  never trusts text from the browser. Only the latest run resumes, and a failed
  or canceled one is left alone.

### Changed

- **Agent comments render as Markdown.** The agent writes headings, lists and
  code fences, and the activity feed flattened them into one run of text.
  Images and raw HTML are disallowed and links are checked, because agent output
  is untrusted text. The renderer is loaded only when an agent has commented, so
  a discussion between people does not pay for it.

### Fixed

- **The assignee avatar in the issue properties panel could not assign.** It
  opened a picker with no issue or team to write to, so every choice was
  discarded — including picking an agent, which is how a run gets dispatched.

## [0.5.2]

This release updates Circle to Ablo 0.56 and tightens the boundaries between
workspaces and teams.

### Fixed

- **Workspace membership is checked wherever a session, issue or agent run
  crosses a boundary.** A stale active workspace can no longer select an
  organization the viewer has left; issue creation rejects statuses, assignees,
  projects, cycles, parent issues and labels from outside the active workspace
  or team; and chat and dispatch only select agents that belong to that team.
- **Browser sessions can no longer create agent runs or messages directly.**
  Those records are created by the server routes that validate the viewer,
  workspace and team first.

### Changed

- **Ablo is upgraded from 0.55 to 0.56.0.** The runtime, CLI and Humans package
  are pinned to the same version, with the lockfile updated alongside them.

## [0.5.1]

Ablo calls itself "claim, change, confirm". This codebase did the change part
and had a single `claim()` call in it, so the coordination Ablo exists to
provide went mostly unused. This release uses it where it belongs and fixes
what that audit turned up.

### Fixed

- **A retried agent tool call wrote twice.** eve retries when a connection
  drops, and four writes created a row with a fresh id each time — so the
  retry was a second comment, a second notification, a duplicate "changed
  status to X" in the activity feed, or a duplicate reply in the agent chat.
  All four carry an idempotency key now, derived from the run and the content,
  so one run posting two genuinely different updates still gets two.
- **A finished agent run kept advertising the step it stopped on.** It cleared
  `currentStep` with `undefined`, which is dropped from the payload rather than
  written. Runs already affected were cleared too — fixing a write does not
  repair the rows it already made.

### Changed

- **The title and description editors claim the field while you are in them.**
  These are the two places with a gap between reading a value and writing it
  back: the text is read into a draft, the person types for a while, and the
  write lands on blur. An agent rewriting the same field in between used to be
  overwritten by that blur — `EditableTitle` documented it, "their version wins
  unless this tab has unsaved edits". The claim is released on blur, on cancel
  and on unmount, and fails fast rather than queueing, so a text box never
  freezes behind whoever is holding it.

   Writes made from a picker deliberately take no claim. Their value is decided
   when the call is made, and Ablo merges at field level, so a person setting a
   status and an agent setting a priority already both land.

- **The agent's status change claims one field rather than the row**, so
  someone retitling an issue and an agent moving its status no longer wait for
  each other.
- **The agent's status change carries its read as a premise.** It reads the
  workflow states through Ablo's `context()`, so a status renamed or removed
  between the model choosing one and the write landing rejects the write rather
  than pointing at something that moved.

## [0.5.0]

### Added

- **Every workspace gets an agent.** Only the seed used to create one, so
  handing an issue to an agent — the product's headline capability — existed in
  the demo data and nowhere else. Anyone who signed up got a workspace where
  the assignee picker listed only themselves. Provisioning creates `scout`
  alongside the default statuses and labels now.

## [0.4.0]

### Added

- **Tests.** Nineteen integration tests driving the real UI against a
  production build and asserting against Postgres, plus a handful of unit
  tests. `pnpm test:unit` runs in under a second; `pnpm test:e2e` needs a
  seeded database and Ablo credentials, so it is a pre-release step rather
  than a CI one. `AI_GUIDE.md` says what they cover and why they are
  integration-first.
- **Creating an issue is findable.** The button says "New issue" instead of
  being an unlabelled pencil, `C` opens the dialog, and a team with no issues
  offers to create the first one — which is what a workspace shows immediately
  after signing up.
- **A team description**, edited in place on the team overview. `team.description`
  is a new column.
- The team overview shows live open and total issue counts, and the team's
  cycles.

### Fixed

- **The team overview was mostly scenery.** Team resources listed the
  documents fixture, so every team showed the same documents and none of them
  its own; "Add a description..." was that literal string; two icon buttons had
  no handler; "Views" linked to `#`; "Team settings" went to the workspace's
  settings rather than the team's; and a missing team fell through to the first
  one in the list, showing another team's name, members and documents under
  this team's URL.
- **The Views page named a workspace nobody was in.** Its header row read
  "LN · LNDev UI · Workspace" in every workspace — both the badge and the name
  were baked in from the template this began as. The same leftover is gone from
  seven settings files that offered to sync your calendar to "LNDev UI" or
  named the agent "LNDev Agent".

### Changed

- **The Reviews section is switched off** behind `REVIEWS_ENABLED`. It rendered
  an 1185-line fixture — hand-written diffs, invented commit SHAs, the same six
  pull requests for everyone — while every other list in Circle reads live.
  Making it real means real Git data, which is a project rather than a fix.
- **Integrations and Connected accounts are switched off** behind
  `INTEGRATIONS_ENABLED`. Neither connects to anything, and Connected accounts
  went further by listing a GitHub account named "octo-relay" with a Connected
  badge — asserting a link that has never existed.

   What is real: pasting a pull request URL onto an issue resolves its title and
   state from GitHub. There is nothing to connect and no repository to choose —
   the repo is whichever the pasted URL names.

## [0.3.0]

### Added

- **A job title on your profile**, saved from profile settings. `user.title` is
  a new column.

### Fixed

- **The profile page's fields did not save.** Full name, Title and Username
  were inputs with a `defaultValue` and no handler: you could type into them
  and tab away, and the text was gone on the next load. Full name and Title are
  controlled now and save on blur through Better Auth. Identity is Better
  Auth's rather than Ablo's, so the change does not appear live in another
  browser the way workspace data does — it survives a reload, which is the
  right test for this one.

### Changed

- **Username on the profile is disabled rather than editable.** Nothing in the
  app resolves a handle — there are no `@mentions` — so saving one would store
  text that nothing reads.
- The README no longer opens with the contributor rule about Ablo writes. The
  rule and its deliberate exceptions live in `AI_GUIDE.md`, which is where
  someone changing the code will be.

## [0.2.0]

The five surfaces that were left disabled at 0.1.0, and the bug behind every
mysterious stall in development.

### Added

- **Favourites.** Star an issue and it appears in a Favorites group in the
  sidebar. The group resolves each row against the synced pool rather than
  storing a name, so renaming an issue renames it there, and a favourite whose
  target is gone stops rendering instead of becoming a dead link. Private —
  the model is scoped to the person, so nobody sees anyone else's.
- **Subscriptions**, on issues and on teams, and they do something: a
  subscriber is notified when someone comments, even with no other connection
  to the issue. My issues → Subscribed filters on real subscriptions instead
  of falling back to "issues I am involved in", which had made it a duplicate
  of Activity.
- **Leave a team, leave a workspace**, both with a confirmation that says what
  changes. Leaving a workspace keeps everything you wrote exactly where it is.
- **Retire a team** — it keeps all its history and stays readable, and only
  stops taking new issues. Reversible, and enforced server-side rather than by
  hiding a button.
- **Delete a team**, which clears eighteen tables in one transaction. It names
  the real counts and asks for the team's name to be typed.
- **Label groups.** An issue takes at most one label from a group, the way it
  has one status — applying a label replaces whichever sibling was there.
  Groups are headings in the pickers, never applied to issues themselves.

### Fixed

- **The connection pool wedged permanently after a dead client.** Sign-in
  returned 500 after exactly ten seconds while a fresh script reached the same
  endpoint in under two, and only a restart cleared it. The pool was wrapped in
  a `Proxy` with only a `get` trap; `pg-pool` prunes a dead connection by
  assigning `this._clients = this._clients.filter(...)`, so the new array
  landed on the proxy's throwaway target and `_clients` never shrank. The pool
  believed it was permanently full and every checkout queued until the timeout.
- **`pnpm db:migrate` never loaded `.env.local`**, so the third step of the
  README failed for anyone setting the project up.
- **The profile page showed the wrong person** — it read `members[0]` rather
  than the signed-in user, so everyone saw the same stranger's name and avatar.

### Changed

- The team danger zone no longer promises a "30-day restoration window" for
  deletion. There is none, so it now says there is no undo and points at
  retiring instead.

## [0.1.0]

The first release. Circle was a Linear-inspired front end with no backend, where
every mutation lived in a Zustand store; this is the version where it became a
multiplayer product with an agent in it.

### Added

- **Realtime multiplayer writes on Ablo.** Every list reads live off a synced
  local pool, and every change to workspace data is an Ablo write — optimistic
  locally, confirmed against the authoritative database, delivered to everyone
  watching the same sync group.
- **An agent that is a teammate.** Assign an issue to `scout` and it reads the
  issue and its discussion, comments, and moves the status. Ask it a question on
  the agent page and it reads the team's issues to answer. It works through the
  same Ablo write path people do, on a session minted per run and scoped to that
  run's team — the model only ever sees a run id.
- **Identity and workspaces** via Better Auth: sign-up, sign-in, organizations,
  teams, and the full invitation flow through to accepting one.
- **Write paths for every model**: issues (including delete, sub-issues, links
  and attached pull requests), comments (edit, delete, reactions), projects and
  their milestones, resources and updates, initiatives, cycles, labels, saved
  views, documents and folders, and the workflow states themselves.
- **Live presence** — who is in the workspace and what they are looking at.
- **Per-recipient notifications** for comments, assignment and mentions.
- **Pull request links that resolve themselves** from GitHub, including merged
  and draft states, without a token in the browser.
- `DEPLOY.md`, and an `.env.example` that documents what breaks while each
  variable is missing.

### Changed

- **Drizzle owns all DDL.** Ablo never migrates; the schema is `db/schema/` and
  the contract is `ablo/schema.ts`.
- **Request handlers use Neon's pooled endpoint**, with real timeouts.
  `connectionTimeoutMillis` defaults to 0 in `pg`, which turns an unavailable
  connection into a request that waits forever at 0% CPU rather than an error.
- Web search runs through Exa on the Vercel AI Gateway.

### Removed

- `store/issues-store.ts` and `store/project-updates-store.ts`, deleted rather
  than fixed — a mock-seeded store with a mutation on it is how the next surface
  gets wired to it by accident.
- The mock agent chat, which answered from keyword-matched canned text while the
  real agent worked elsewhere.
- Template branding, funding links and metadata belonging to the project this
  began as.

### Fixed

Each of these was silent rather than loud, which is why it is worth naming:

- **Four surfaces wrote to memory and reported success** — the command palette,
  the issue context menu, the project update composer, and the issue activity
  feed. The last copied its prop into `useState` on mount and went deaf to every
  update afterwards, which no reload test could catch.
- **Signing up produced an unusable workspace.** Its statuses and labels were
  written without Ablo's tenancy column, so they could never reach a client and
  the new member could not create an issue at all.
- **The agent could not see a single status**, because its session was scoped to
  a team while `workflowState` is org-scoped — so `set_status` was unreachable.
- **The agent read an empty discussion on every run**, having narrowed a server
  read by a reference field. It uses `listAllWhere` now — see `AI_GUIDE.md`.
- **The new-issue dialog reset itself in a loop**, discarding a draft whenever
  anyone touched a workflow state.
- **Three models could never be created**, having no field mapped to a NOT NULL
  `organization_id`.
- Sixteen links hardcoded the workspace slug, so they navigated to a workspace
  that only existed in the seed.

[unreleased]: https://github.com/Abloatai/circle-ablo/compare/v0.6.1...HEAD
[0.6.1]: https://github.com/Abloatai/circle-ablo/releases/tag/v0.6.1
[0.6.0]: https://github.com/Abloatai/circle-ablo/releases/tag/v0.6.0
[0.5.7]: https://github.com/Abloatai/circle-ablo/releases/tag/v0.5.7
[0.5.6]: https://github.com/Abloatai/circle-ablo/releases/tag/v0.5.6
[0.5.5]: https://github.com/Abloatai/circle-ablo/releases/tag/v0.5.5
[0.5.4]: https://github.com/Abloatai/circle-ablo/releases/tag/v0.5.4
[0.5.3]: https://github.com/Abloatai/circle-ablo/releases/tag/v0.5.3
[0.5.2]: https://github.com/Abloatai/circle-ablo/releases/tag/v0.5.2
[0.5.1]: https://github.com/Abloatai/circle-ablo/releases/tag/v0.5.1
[0.5.0]: https://github.com/Abloatai/circle-ablo/releases/tag/v0.5.0
[0.4.0]: https://github.com/Abloatai/circle-ablo/releases/tag/v0.4.0
[0.3.0]: https://github.com/Abloatai/circle-ablo/releases/tag/v0.3.0
[0.2.0]: https://github.com/Abloatai/circle-ablo/releases/tag/v0.2.0
[0.1.0]: https://github.com/Abloatai/circle-ablo/releases/tag/v0.1.0
