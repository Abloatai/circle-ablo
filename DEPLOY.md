# Deploying Circle

What a production deployment needs, and why each piece is there.

---

## The shape of it

Circle is one Next.js app plus one agent runtime, over one Postgres:

- **Next.js** — the app. Reads and writes workspace data through Ablo, reads
  identity through Drizzle.
- **eve** — the agent runtime `scout` runs in. A separate process, reached over
  HTTP by `app/api/agent/dispatch`.
- **Neon Postgres** — the source of truth. Ablo replicates from it.
- **Ablo** — the write path and the sync stream.

---

## 1. Ablo needs a production plane

`ablo-sync dev` gives you a **sandbox branch**. A branch is an isolation unit:
rows written on it are invisible to production, and its schema history is its
own.

**The key is for the command line only.** The running app holds no Ablo key: it
signs its people, its agent and itself in with a key pair of its own, and the
branch trusts the public half as an **issuer**.

```bash
# 1. Log in as an owner or administrator of the project, and make a secret key
#    (`sk_…`) for steps 2 and 5. It stays in this shell and is shown only once.
npx ablo-sync login
export ABLO_API_KEY="$(npx ablo-sync keys create --can '*,schema:push')"

# 2. Register the production database against the production root.
npx ablo-sync connect apply --url postgres://…   # the DIRECT host, see below
npx ablo-sync connect check

# 3. Register this app as an issuer, on the production branch. This makes the
#    key pair, prints ABLO_SIGNING_KEY once, and shows the other four settings.
npx ablo-sync issuers add circle --issuer https://circle.example.com

# 4. Set the ABLO_* variables of the table below on the app and on eve.

# 5. Push the schema to production, and confirm what the key acts on.
npx ablo-sync push
npx ablo-sync whoami
npx ablo-sync doctor
```

Do not narrow the issuer with `--can`: Circle uses every model of its schema, and
ends a person's sessions when they join or leave a team.

**Coming from SDK 0.67 or earlier**, run all five steps again, step 2 included:
the new version needs a table in your database that the old one did not create.
Run `pnpm db:migrate` before step 5: Ablo refuses the schema while a synced row may
be without its tenant or team. The migration fills empty rows from their issue or
project. If it cannot fill one, it changes nothing and names the row.
`pnpm db:backfill` fills the tenant when no row has it yet; it needs the settings of
step 4.
Then remove `ABLO_API_KEY` from the app and from eve.

**CI gets a key of its own**, with only the words it needs. Make it once and give
it to CI as `ABLO_API_KEY`:

```bash
npx ablo-sync keys create --can branches:write   # makes branches and pushes to them
npx ablo-sync keys create --can schema:push      # pushes to production itself
```

**Register the direct host, not the pooler.** Replication needs a session, and
a pooler terminates it — refusing the connection in the same words a wrong
password would, so a pooled host reads as a credentials problem for as long as
you let it. This is deliberately the opposite of what the _app_ uses:
`db/index.ts` runs request handlers on `DATABASE_URL_POOLED` because many
short-lived handlers are exactly what PgBouncer is for. Two different
connections, two different right answers. Do not "fix" either into the other.

Two more things that bite here:

- **`wal_level = logical` needs a server restart.** It is the one setup step
  with downtime in it — schedule it.
- **Ablo holds the database connections, not your functions.** At most four per
  plane, whether one caller is writing or ten thousand. Size the database for
  that, not for your function count.

---

## 2. Environment

| Variable                    | Needed for               | Missing means                                                               |
| --------------------------- | ------------------------ | --------------------------------------------------------------------------- |
| `DATABASE_URL`              | Migrations, seed, DDL    | Nothing runs.                                                               |
| `DATABASE_URL_POOLED`       | Every request handler    | Falls back to the direct host — works, but see `db/index.ts`.               |
| `BETTER_AUTH_SECRET`        | Sessions                 | Nothing runs.                                                               |
| `BETTER_AUTH_URL`           | Sign-in origin           | Sign-in returns 403 from any other origin.                                  |
| `ABLO_PROJECT`              | Every read and write     | Every page answers 500, and the log names the variable. Eve does not start. |
| `ABLO_BRANCH`               | Every read and write     | The same. The id or the slug of the branch.                                 |
| `ABLO_ISSUER`               | Every read and write     | The same. The name the issuer was registered with.                          |
| `ABLO_AUDIENCE`             | Every read and write     | The same. The audience the issuer was registered with.                      |
| `ABLO_SIGNING_KEY`          | Every read and write     | The same. The private JWK with its `kid`, as JSON. A secret.                |
| `ABLO_API_URL`              | Another engine           | Ablo's hosted engine.                                                       |
| `NEXT_PUBLIC_ABLO_API_URL`  | Another engine, browser  | Ablo's hosted engine. Read when the app is built.                           |
| `EVE_URL`                   | Agent dispatch           | **Dispatch throws** rather than quietly trying localhost.                   |
| `AGENT_CHANNEL_SECRET`      | Agent dispatch           | The channel has no authenticator for Circle's calls and answers 401.        |
| `AI_GATEWAY_API_KEY`        | `scout` completing a run | The agent's tools work; the model call does not.                            |
| `GITHUB_APP_ID`             | GitHub integration       | GitHub cannot be connected.                                                 |
| `GITHUB_APP_SLUG`           | GitHub installation URL  | GitHub cannot be connected.                                                 |
| `GITHUB_APP_PRIVATE_KEY`    | GitHub API access        | Private pull requests cannot be read.                                       |
| `GITHUB_APP_WEBHOOK_SECRET` | GitHub webhooks          | Repository and pull-request changes cannot be accepted safely.              |
| `RESEND_API_KEY`            | Invitation email         | Invitations log to the console. Degrades gracefully — the app still runs.   |
| `EMAIL_FROM`                | Invitation sender        | Falls back to `Circle <onboarding@resend.dev>`.                             |

---

## 3. Register the GitHub App

Each Circle deployment owns one GitHub App. This keeps credentials out of the
repository and lets every fork use its own name, URL, and trust boundary.

In GitHub, create a GitHub App with these values, replacing `circle.example`
with the deployment origin:

- Homepage URL: `https://circle.example`
- Setup URL: `https://circle.example/api/github/callback`
- Redirect on update: disabled (updates opened directly in GitHub do not carry
  Circle's signed setup state)
- Webhook URL: `https://circle.example/api/github/webhook`
- Webhook secret: a new high-entropy value
- Repository permissions: **Metadata: read-only**, **Pull requests: read and
  write**, and **Contents: read and write**. Pull-request write lets signed-in
  team members submit review comments, approvals, and change requests from
  Circle. Contents write is used only after a workspace admin approves a
  SHA-pinned merge request in Circle. Leave Contents write off if this
  deployment should support reviews without merging.
- Subscribe to events: **Installation**, **Installation repositories**, and
  **Pull request**

Generate a private key after registering the app. Set its app id, URL slug,
private key, and webhook secret as the four `GITHUB_APP_*` variables above.
`GITHUB_APP_PRIVATE_KEY` may be the PEM with `\\n` in place of line breaks, or
the complete PEM base64 encoded.

Set all four variables on both the Next.js deployment and the eve deployment.
The app handles installation and webhooks; Scout's `get_pull_request` tool runs
inside eve and mints a short-lived installation token there. The token is kept
server-side and is never sent to the model or browser.

After deploying, a workspace admin opens **Settings → Integrations**, connects
GitHub, and maps each repository to a Circle team. An unassigned or disabled
repository is unavailable to agents even if the GitHub installation can access
it.

Scout can inspect linked pull requests with `get_pull_request`. When a person
explicitly asks for a merge, `request_pull_request_merge` creates an approval
card in the issue activity feed. It does not merge on its own: a workspace
admin must confirm the repository, merge method, and pinned head SHA. Circle
then calls GitHub, which still enforces the repository's branch protections and
rules.

The **Reviews** sidebar reads pull requests live from every enabled repository
mapped to one of the viewer's teams. It shows GitHub's actual commits and
bounded unified patches; review comments, approvals, and change requests are
written back through the GitHub App installation token. **Deploy review team**
on a pull request reuses its linked Circle issue or creates one, then starts an
issue-scoped cross-model run. GPT-5.6 Terra and Claude Sonnet 4.6 inspect the
same pinned revision independently, critique each other's reports, and Scout
publishes the reconciled verdict and findings through Ablo.

Specialist reviewers read beyond the diff, and only within the mission. Each one
can list paths, read bounded file excerpts, and search source at the exact commit
the mission pinned, through the same installation token — so a finding can cite
the caller or the test that proves it. Every one of those reads is scoped to that
mission's repository and revision, capped in files, bytes and lines per call, and
read-only: reviewers cannot merge, comment on GitHub, or modify code. This needs
no permission beyond the **Contents: read** the app already has.

GitHub's registration, setup-URL, and webhook-signature references:

- https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app
- https://docs.github.com/en/apps/creating-github-apps/setting-up-a-github-app/about-the-setup-url
- https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries

---

## 4. What the agent channel accepts

`agent/channels/eve.ts` walks its authenticators in order and stops at the first
that authenticates:

1. `vercelOidc()` — the eve TUI and other Vercel deployments.
2. `localDev()` — `eve dev` and the REPL. It reads the deployment, never the
   request, so no header can flip it on a production host.
3. `httpBasic()` — Circle's own dispatch, and **only when
   `AGENT_CHANNEL_SECRET` is set**. An empty password would otherwise
   authenticate anyone who sent an empty password.
4. `placeholderAuth()` — a deliberate 401.

`placeholderAuth` stays last so a deployment with no secret configured
**refuses** rather than serving. Making the agent public is `none()`, which is a
decision to take on purpose for a demo — not something that should happen by
forgetting a variable.

Verified: no credential, wrong password and wrong username each get 401; the
correct credential is accepted; and with no secret configured even a
correct-looking credential is refused.

---

## 5. Order

1. Neon: production database, `wal_level = logical`, restart.
2. Drizzle: `pnpm db:migrate` against `DATABASE_URL`, always before the push.
3. Ablo: the five steps of section 1, in that order.
4. Register the GitHub App and configure its four environment variables on the
   app and eve.
5. Deploy the app with the table above filled in.
6. Deploy eve, set `EVE_URL` and `AGENT_CHANNEL_SECRET` on both sides.
7. Connect GitHub in workspace settings, map repositories to teams, then assign
   an issue with a pull-request link to `scout`.

Seeding is for development. `pnpm db:seed` truncates the work tables.
