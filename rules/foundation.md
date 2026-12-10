# Foundation — from an empty workspace to a verified walking skeleton

Before any product feature, in this order:

1. **`init`** checks the plugin (F0), interviews the human (F1 → `.jairus/INTENT.md`) and scaffolds `.jairus/`: the
   `jairus.json` anchor, the journal, the mode's MCP config and a **placeholder backlog** of the reserved cards. Nothing else.
2. **`board`** adds one card per feature after the reserved cards, in dependency order (Gate 2). It runs nothing.
3. **`ship`** runs the cards in order: **`bootstrap`** brings the starter in and proves it builds, leaving the
   environment as empty files with a checklist; **`environment`** completes it with the human, when they are ready.

The scaffold is **copied or cloned from the starter, never regenerated**; the core stays read only
(`rules/starter-contract.md`). Steps depend on the mode (`rules/modes.md`); one that does not apply is `skipped`. Each
step records `{step: done|deferred|failed|skipped, at, ref}` in `jairus.json → project.foundation.steps`, and every
command records the next action in `jairus.json → workflow` (`bin/state.mjs`). Gate exit criteria: `rules/gates.md`.

## Steps

| Step | Card | DEV | QA |
|---|---|---|---|
| F0 plugin readiness | (`init`) | Node, git, plugin integrity, the local starter | + MCP servers reachable |
| F1 intent 🚦 | (`init`) | interview → `INTENT.md` | same |
| F2 resource plan 🚦 | bootstrap | the local copy only | + GitHub, Neon, Vercel, Stripe |
| F3 project | bootstrap | local copy, `git init`, seed commit | template repo, branch protection, Environment |
| F4 prove build | bootstrap | the starter's prerequisites, install, core gate | same |
| F5 Neon | environment | **deferred** by bootstrap | project + `dev`, `preview`, `main` (ids only) |
| F6 environment 🙋 | environment | **deferred** by bootstrap: empty env files + checklist | env files with the human, then the setup command |
| F7 payments | bootstrap | `skipped` | Stripe test products + webhook |
| F8 hosting | bootstrap | `skipped` | two Vercel projects |
| F9 CI | bootstrap | `skipped` | workflows, secrets, protection confirmed |
| F10 first release 🚦 | bootstrap | `skipped` | first production release (blocked until the starter ships a deploy path) |
| F-VERIFY 🚦 | bootstrap, environment | skeleton proof (scope `skeleton`) | + environment and deployed proof (scope `release`) |

`bootstrap` and `environment` have no design, develop or review stage: `ship` moves each **Backlog → Done**
(`bin/backlog.mjs move`) when it passes. Every feature depends on `bootstrap` and `branding`, so `bootstrap` is the only
unblocked card until it is Done; `branding` waits for the planned build commands. A failed step leaves the card in
Backlog and `/jairus:ship` resumes it. A failure in the **starter's own code** is filed as a `starter-gap` card with the
evidence (`bin/backlog.mjs gap`), never patched. In QA the repo holding the Project board is created by `bootstrap`, so
the order of backlog and repo is settled with the release commands.

## Secrets: the human supplies, the plugin never sees them

The plugin carries no vendor tool: it reads what the starter needs (`bin/starter-requirements.mjs . --status`, names
only), reaches services through the workspace's MCP servers, runs only the starter's own commands and writes no SQL.
A secret value never enters the chat, a command-line argument, a Write/Edit call or a journal line. Three routes, in
this order:

1. **Generatable** (the starter's comment says how): `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))" | node ${CLAUDE_PLUGIN_ROOT}/bin/env-set.mjs <KEY> <file>…`
   (one call per file when each app needs its own value).
2. **Non-secret ids** (project and branch ids, an auth URL, a local origin), read through the MCP server or from the
   starter's comment: `printf <value> | node ${CLAUDE_PLUGIN_ROOT}/bin/env-set.mjs <KEY> <file>…`.
3. **Everything else** (connection strings, keys, passwords, tokens): the **human** puts it in the env file. The plugin
   lists names and files and checks presence; a name the human defers becomes a pre-live item (`bin/prelive.mjs`).

Which env files exist and what each takes come from each app's `apps/<app>/.env.example` (its env file is the
`.env.local` beside it), never from this plugin.

## Step details

### F0 — Plugin readiness
`node ${CLAUDE_PLUGIN_ROOT}/bin/doctor.mjs --mode <dev|qa> --scope plugin`. **Done only with no `FAIL`**; otherwise
`init` stops before F1 and the human acts on each `fix:` line. The starter's own needs are checked at F4.

### F1 — Intent 🚦
Interview: idea, persona, 3–6 features, monetization, entities. Stack and topology are fixed; nothing is asked about
databases, accounts, credentials or hosting. Draft `INTENT.md` per `rules/intent-schema.md`; Gate F1 seeds the rest.

### F2 — Resource plan 🚦
Show exactly what will be created, on which accounts, and create nothing billable before the gate:
```
DEV : local copy of <starter.path>@<sha> into this workspace (its own git repo, no remote)
QA  : GitHub repo <owner>/<name> (private) from <starter.repo>@<starter.ref> + Project board
      Neon: project <name>, branches dev / preview / main · Vercel: <name>-portal, <name>-admin
      Stripe: test-mode products per plan + webhook
```

### F3 — Project from the starter
The workspace becomes the project root. It may hold only `.jairus/`, a `README.md`, `.git` and AI tool folders
(`.claude/`, `.agents/`, `.vscode/`, `.cursor/`, `.codex/`); anything else stops the card, and a seed file is never
overwritten by a starter file.
1. **Bring the starter in** (`rules/modes.md` → Backend 1). DEV: check `starter.path` is a jairus-starter, re-resolving it
   when not (ask only when that fails, and write the corrected path back), then
   `node ${CLAUDE_PLUGIN_ROOT}/bin/copy-starter.mjs --starter <starter.path> --dest . --keep .jairus,.mcp.json,.claude,.agents,.vscode,.cursor,.codex,README.md`.
   QA: `gh repo create <owner>/<name> --private --template <starter.repo>`, then `git init -b main`, add the remote,
   fetch `<starter.ref>` (retry briefly: generation is asynchronous) and `git checkout -B main origin/<starter.ref>`.
2. Team settings: `node ${CLAUDE_PLUGIN_ROOT}/bin/team-settings.mjs --mode <dev|qa>` (`.claude/settings.json`: the
   permissions in every mode; the plugin marketplace entry only in QA, its URL derived, asked only when the tool finds
   none; DEV adds a pre-live item instead and asks nothing); ensure the mode's MCP
   servers (`bin/mcp-config.mjs --mode <dev|qa> --tool <tool>`); install the secret scan (`bin/git-hooks.mjs`); make
   `.gitignore` ignore `.env*` except the `.env.example` files, and **not** `.jairus/`.
3. Record `starter.{source, path|repo, ref, sha, dirty}`.
4. **Seed commit** `chore: jairus seed` of `.jairus/`, `.claude/settings.json`, the MCP config and the lockfile if
   changed. DEV: local only. QA: pushed, the last direct push to `main`.
5. **QA:** protect `main` (`gh api -X PUT repos/<owner>/<name>/branches/main/protection`: PR required, zero approving
   reviews, required check `validate`, `enforce_admins`) and create the Environment `database-ci` the starter's `db.yml`
   uses. A rejected protection feature stops the card: never skip it silently. A newly added MCP server needs the tool
   restarted in this folder; `/jairus:ship` then resumes here.

### F4 — Prove the copy builds
`node ${CLAUDE_PLUGIN_ROOT}/bin/doctor.mjs --mode <dev|qa> --scope starter` (runtime, package manager, core registry); a
`FAIL` records F4 `failed` and stops. Then the build checks (`rules/gates.md` → Build checks), all green. Never scaffold
or hand-wire anything.

### F5 — Neon project
Run by the `environment` card in DEV. After the go-ahead (QA: Gate F2), create the project through the neon MCP, read
back **only** the project and default branch ids and record `project.neon`; QA also creates `preview` and `main`.
Connection strings follow Secrets route 3. No Neon access yet → a pre-live item, and the step waits.

### F6 — Environment with the human 🙋
1. `bin/env-defer.mjs <dir> --mode <dev|qa>`: each missing `.env.local` from the `.env.example` beside it (never
   overwritten); DEV placeholders in billing (`rules/modes.md`: Stripe optional in DEV); one pre-live item per section
   still lacking required names, which a re-run closes. A section the starter calls optional is never asked. *(bootstrap)*
2. Fill what the plugin may: Secrets routes 1 and 2. *(environment)*
3. Show the remaining required names by file with the starter's comment for each (never an `(optional)` one, nor DEV
   billing); the human fills them. Re-check presence; a re-run of `env-defer.mjs` closes what is set and keeps the rest
   deferred. *(environment)*
4. When the setup's variables are present, run the starter's setup command (`rules/starter-contract.md`) with
   `TARGET_ENV=development`. Its refusals (exit 2, naming the missing groups) are authoritative: ask, then retry.
   Require exit 0 and the RLS proof; a second run changes nothing. Record its final line as the `ref`. *(environment)*

### F7 — Payments (QA)
Through the stripe MCP: test-mode products per paid plan in `branding/src/plans.ts` (each `price_…` id goes in its
`STRIPE_PRICE_<PLAN>` variable) and a webhook to the portal's Stripe route; the signing secret follows Secrets route 3.
No live object is created in this build.

### F8 — Hosting (QA)
Two Vercel projects, `<name>-portal` and `<name>-admin`, **never Git-connected** (verify through the MCP), each with a
stable `preview_alias`, its env per its `.env.example` (the portal never holds `DATABASE_URL_ADMIN`; Production → Neon
`main`, Preview → `preview`) and deployment protection on for Preview. Record `project.vercel`.

### F9 — CI (QA)
Confirm `ci.yml`, `db.yml` and `security.yml` exist, protection requires `validate` with `enforce_admins`, and the
secrets and variables exist, by name (github MCP).

### F10 — First release 🚦 (QA)
While `.github/workflows/` holds no deploy workflow: record `failed` with `blocked: the starter ships no deploy path`.
Once it does: Gate F10, run it per the starter's README, and poll each Vercel build to `READY`.

### F-VERIFY — Prove it 🚦
Evidence, not claims: the checks are in the `rules/gates.md` registry. On approval `ship` sets
`project.foundation.status = "green"` and its `scope`, moves the card it ran **Backlog → Done** and lists the cards now
unblocked.

## Resume and idempotency

A re-run skips `done`, `deferred` and `skipped` steps (a deferred step runs only in the `environment` card), retries
`failed` ones, and never re-creates a resource: check first (folder, repo, Neon project and branches, Vercel projects,
Stripe products). The starter's setup command is idempotent.
