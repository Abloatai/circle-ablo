# Circle compatibility fixture for Lobby

This adapts Circle 536701dda31e864ac6b297c619ba5df02fc26b7a for the Lobby
authenticated-source experiment (ABL-1074). It is an adapted application, not a
successful reproduction of the unchanged snapshot. Nothing here deploys Circle.

## Runtime and credentials

The fixture uses published Ablo 0.68.0, React 19.2.8 and Next 16.4.0; install
the committed lock with `pnpm install --frozen-lockfile`. Next 15.2's bundled React
lacked the SDK's `useEffectEvent` dependency even after upgrading React itself.
The build keeps the previous webpack path explicitly. Next 16 removed `next
lint`, so lint now invokes the existing ESLint configuration directly.

Better Auth owns application identity and membership in Postgres. Set
`DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` and the server-only
`ABLO_*` settings of `DEPLOY.md` for an actual acceptance run. Use a fresh disposable database and
Ablo branch. For an isolated backend, set server-side `ABLO_API_URL` and
build-time `NEXT_PUBLIC_ABLO_API_URL` to the same reachable backend. The browser
URL is public configuration; never place the signing key in a `NEXT_PUBLIC_` variable.
Omitting these URLs retains SDK endpoint defaults.

The application migrations currently leave some tenant/team columns nullable
and omit indexes required by the declared Ablo schema. The acceptance harness
adds these constraints to an empty fixture before schema activation. This is not
an existing-data migration: backfill tenant/team values and review index creation
before applying constraints to populated databases. Schema planner rejection
must not be bypassed.

`db/seed.ts` clears application tables: never run it against an
existing customer's database. It now supplies project-label team IDs.

`ablo/sessions.ts` signs every session and `ablo/index.ts` gives the server a
client for the groups of one request. The session route still checks origin and authentication, derives groups from
server-side membership and grants the existing operation allowlist. Agent
issuance retains its narrower run-derived grants. The browser obtains short-lived
credentials through `session.endpoint`; it never receives the signing key.
Authentication failures must remain failures, not fallback privileged access.
The issue-create route validates the requested team and relations, then mints a
short-lived user credential granting only `issue.create` in that team. Its client
is disposed after the write. A session without a row's group does not authorize
writes to it, the server's own included. Other server-side mutating flows remain unverified.

Each schema model has an organization, team or user subject in addition to the
Ablo tenant column. Serialization tests verify those subjects survive the released
SDK. This is not evidence of enforcement: run the negative access test below.
Membership changes and session expiry/revocation still require runtime checks.

## React and presence

Actions use `useAbloClient()`; rendering selectors continue to use `useAblo()`.
Presence consumes the SDK's session/activities projection, collapses an actor's
multiple sessions to its latest activity and resolves issue UUIDs to identifiers.
Issue and project pages announce reads of actual records through `usePresence`;
hidden tabs unmount those reads, letting the SDK release their leases.

This no longer broadcasts arbitrary route labels for list/settings screens.
An absent peer means no visible record activity, not proof they disconnected.
The existing presence display still uses online/offline language; changing that
copy and demonstrating real browser lease cleanup remain acceptance work.
Presence grants no authorization and is not a write lock.

## Verification and remaining gate

CI runs the frozen install, `pnpm exec tsc --noEmit`, `pnpm lint`,
`pnpm test:unit` and `pnpm build` (webpack). The unit suite includes serialization
and multiple-session presence regressions. `unrs-resolver` uses its lockfile-pinned
optional platform binding; its fallback download/install script is explicitly
disabled in `allowBuilds`. Unknown dependency scripts still fail installation.
UI presence has not been browser-verified.

For actual acceptance, run the existing `create-issue.spec.ts` plus
`lobby-access.spec.ts` against the isolated configured services. The latter
requires both an authorized issue and an issue in a team outside the user's
membership; it checks anonymous/cross-origin mint rejection and direct-ID/list
denial. Do not omit either fixture to make a run pass.

The create-issue test polls the actual PostgreSQL row for up to 60 seconds after
submission, retaining its team, count and peer-browser assertions. A fixed
eight-second sleep failed during cold dev-server compilation of `/api/issues`:
the browser trace still had an unfinished POST when the row assertion ran.
A polling timeout remains a test failure; this is not a relaxed persistence check.

The prior hosted run failed because initial snapshots appended Postgres column
names without schema field mapping. The correction is
[Ablo PR #55](https://github.com/Abloatai/monorepo/pull/55), not a deployed dependency.
The isolated scoped-session test passes anonymous/cross-origin rejection and
foreign-team ID/filter denial, with an allowed issue read as a positive control.
The October 14 isolated baseline also passed the existing create-issue test:
real sign-in, a persisted Postgres row, and appearance in a second authenticated
browser without reloading. Foreign-team issue creation returned 403. This uses
the corrected backend source build and real test-harness HTTP/WebSocket routes,
with fresh Postgres and Redis; it is not a released/deployed-backend proof.
Repeat against mounted
source during accepted edits and reconnects; this migration alone establishes no
mount latency, writable-mount behavior or model-agent performance claim.

## Accepted source changes and reconnects

`tests/e2e/lobby-source-live.spec.ts` is an opt-in check for the isolated Lobby
source-control harness. Set `LOBBY_CONTROL_URL` and `LOBBY_CONTROL_TOKEN` in the
Playwright process; without them the test is explicitly skipped. These are test
bridge settings, not application endpoints or browser configuration. The bridge
must authenticate `/edit?label=...`, `/pause` and `/resume`, apply edits through
native claims and durable acceptance, and disconnect/reconnect the mounted
source feed. Use a disposable copy: this test changes the issue button label
and restores it on success. A failed run can leave the fixture label changed.

Run the app with `next dev --webpack` on the mounted copy and execute:

```sh
pnpm exec playwright test tests/e2e/create-issue.spec.ts tests/e2e/lobby-access.spec.ts tests/e2e/lobby-source-live.spec.ts --project=e2e
```

The live check observes an accepted label change in two authenticated browsers,
keeps the old label during a source-feed disconnection despite a second accepted
version, then verifies catch-up after reconnect. It checks zero new main-frame
document requests and unchanged document markers/time origins; same-document
router events do not count as reloads. It then creates an issue through the
updated control and verifies persistence, team, count and delivery to the peer.

All three tests passed in the October 15 isolated mounted run, with real Redis
leases and native durable source acceptance. Typechecking passed as well. The
control operations were scripted, with one application VM and two browser
contexts; this is not a new model-agent or whole-network-partition result.
Detailed measurements and runtime limitations are maintained in
[Lobby PR #21](https://github.com/Abloatai/lobby/pull/21). Cold dev compilation and
multi-second hot refresh remain visible performance costs.

## Repeated source-update measurements

`tests/e2e/lobby-source-perf.spec.ts` is an opt-in check for the isolated source
control harness. In addition to `LOBBY_CONTROL_URL` and `LOBBY_CONTROL_TOKEN`, set
`LOBBY_PERF_OUTPUT` to a private JSON output path and `LOBBY_CASE` to the case name.
These are runner-only variables; never expose the control token to the browser.
The control endpoint accepts the same `/edit?label=` operations as the live test.

The check alternates the sidebar label six times. Each sample records the native
acceptance duration, operation ID, source manifest, and both authenticated
browsers' DOM-mutation and subsequent animation-frame timestamps. It asserts that
both labels become visible without another document request or document-identity
change, and restores the original label in `finally`. HMR console events are
recorded separately. Run the existing create-issue, access, and reconnect specs
alongside it; timing alone does not establish application correctness.

All clocks in the October 15 experiment ran on one VM. The animation-frame
measurement is an observation proxy, not physical screen paint. The first sample
is the first _measured_ edit; preceding functional checks may already have warmed
the compiler. Report the remaining five samples as a small warm distribution,
not a production percentile. Keep cold compiler startup and full-suite duration
separate. Logs and JSON evidence stay outside Git except sanitized summaries.

## Ten agents across two application hosts

`tests/e2e/z-lobby-agents.spec.ts` adds an opt-in two-round model-agent check after
the baseline source tests. In addition to the control and output variables above,
set `LOBBY_PEER_WS`, `LOBBY_PEER_CONTROL` and `LOBBY_PEER_TOKEN`. `secondTab` then
connects to the peer's Playwright server, using the same authenticated fixture
storage state and localhost app port. Without the peer URL, existing tests retain
their local second browser context. These endpoints grant test/browser control;
keep them inside the disposable experiment network and out of application config.

The runner owns two source mounts, isolated application services and ten CLI
participants. Its authenticated `/agents` starts a concurrent round; `/status`
returns completion, errors, stale rejections and accepted operations. Each agent
changes one selector attribute plus its own marker on the shared New issue button
in a single guarded command. Five selector components are shared by pairs of
agents; all ten contend on the button. Markers are test instrumentation. Round two
resumes the same conversations with new attribute values. Agents choose their own
commands and retries; the test supplies no replacement source.

The peer control's `/pause` and `/resume` block and restore its encrypted SSH link
to the authority host, including source events, application API and database
connections. Object storage and browser control remain reachable. The test checks
old peer content while disconnected, final attributes in both real form dialogs,
unchanged documents, and issue persistence/delivery after reconnect. Assertions
inspect all ten markers and all five paired selector attributes. CLI completion
alone never passes the test. Run only on disposable source copies; failure can
leave edits or a paused connection, so the owning runner must close both controls
and tear down the test resources in `finally`.

The output records round completion, HMR events, controller-clock catch-up duration
and application assertions. Round duration includes model calls, retries and
browser checks; it is not per-edit transport latency. Do not compare browser wall
clocks across VMs without measuring clock offset. The exact run result and trace
review live in [Lobby PR #21](https://github.com/Abloatai/lobby/pull/21).

## Full application suite on deployed staging

Use released SDK/CLI/humans 0.68.0 and the frozen lockfile. The operator owns a
fresh synthetic Ablo tenant and a disposable application database reachable by
the staging backend. Never point the seed or tests at the staging control-plane
database. Database and Ablo credentials stay outside Git and test reports.

`CIRCLE_ACCEPTANCE_MAPPING` names a JSON file containing `fixtureId`,
`databaseName`, `databaseRole`, `abloTenantId`, `organizationId`, `teamId`, and
three distinct `userIds`. The database name must begin `circle_acceptance_`.
The operator must install the database comment
`circle-acceptance/<fixtureId>/<abloTenantId>` only on the freshly created,
exclusively owned test database. This marker is checked with the actual database,
role, and schema; it does not restrict the privileges of the supplied credential.

For the existing seed, use organization `org_circle`, shared team `DESIGN`, and
users `abigail`, `aiden`, `alex`, in that order. Supply the actual synthetic Ablo
tenant separately. Login refuses mixed tenant rows or a different organization;
it does not select whichever organization happens to be oldest. The pool prefers
`DATABASE_URL_POOLED` when set, so verify that connection as well.

Apply migrations and the reviewed source database contract, register the source
using `ablo-sync connect apply`, then push the schema. Seed refuses occupied public
tables and never truncates them. A partial seed must be inspected rather than
rerun over existing data. After seeding, request `ablo-sync connect resnapshot` and
wait for `ablo-sync connect check` to confirm readiness.

Build with both `ABLO_API_URL` and `NEXT_PUBLIC_ABLO_API_URL` targeting
`https://api-staging.abloatai.com`. Record the build ID and source/lock hashes;
this is a different artifact from the earlier loopback build. Set `CI=1` so
Playwright starts its own production server, then run the full inventory:

```sh
pnpm exec playwright test --project=e2e --list
PLAYWRIGHT_JSON_OUTPUT_NAME=/private/test-results.json CI=1 \
  pnpm exec playwright test --project=e2e --workers=1 --retries=0 \
  --trace=retain-on-failure --reporter=list,json
```

The three source/model-agent tests skip unless their dedicated harness variables
are supplied. Report those skips separately; application acceptance does not
reprove live source propagation or ten-agent behavior. Review real browser and
database assertions, not only an exit code. Traces can contain session tokens;
keep them private. On completion or failure, remove only the owned source
registration, credentials, synthetic tenant, database and compute resources,
and independently verify cleanup. Existing staging services remain in place.
