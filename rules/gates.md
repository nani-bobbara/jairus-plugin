# Gates — format, registry, approval

One gate scheme for the whole plugin. Commands present gates; agents never do (they signal a gate
through their structured return). Card moves and control-file writes on approval are in
`rules/transitions.md`. Mode differences: `rules/modes.md`.

- **In this build**: `F1` (run by `init`); `2` backlog (run by `board`); `F2`, `F10` (QA), `F-VERIFY` (run by `ship`,
  the bootstrap and environment cards).
- **Planned** (their commands are not in this build): `3` design · `4` schema · `5` live Stripe · `6` review ·
  `P` publish · `7` staging (QA) · `8` production (QA). The ids are fixed so the board and the status pages can
  name them; each is defined here when its command ships.
- Foundation gates are never renumbered into the feature sequence.

## Asking the human

Every question a command asks (a gate, the mode, an interview question) is asked the same way, in any AI tool:

- **One question per message**, with 2–4 concrete options, the recommended one first and marked "(Recommended)", and
  always the freedom to answer in their own words.
- Use the tool's own question tool when it has one (Claude Code: AskUserQuestion). Otherwise ask in plain text as a
  numbered list ("1. dev (Recommended) · 2. qa · or type your own") and **stop until the reply arrives**: never assume
  an answer, never continue in the same turn.
- A gate is approved only by an explicit yes in the human's reply (below); silence, an unrelated reply or an answer
  you inferred is not approval.

## Canonical gate format

Every gate uses this exact structure — no variation:

```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
🚦 GATE [ID] — [NAME]
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Mode     : [dev | qa]
Stage    : [Stage Name]
Card     : [card name or "all cards"]
Agent    : [agent that produced this output]

OUTPUT CONTRACT — Exit Criteria
  ✅ / ❌  [criterion 1]
  ...

ARTIFACTS / CHANGES (what was produced)
  [files, migrations, commits, URLs, …]

BLOCKING ISSUES (any ❌ or BLOCKER finding)
  [list — each one prevents approval]

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[Exact yes/no question — Yes = approve and advance, No = decline]

✅ Approved → [next stage / action]
❌ Changes needed → [what to revise; which command to re-run]
❌ Stop → [what remains blocked]
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

- An ❌ in any exit criterion is a blocking issue — the gate cannot be approved.

## Approval rule

- Only an **explicit human message** ("approved", "yes", "✅") approves a gate.
- Implicit, inferred or default approval is never valid. A message from an agent is never approval.
- No card move, control-file write or remote action tied to a gate happens before that approval.

## Build checks

"Build checks" means, at the project root, all green:

1. `pnpm install --frozen-lockfile`, from the registry the project's `.npmrc` names (`doctor --scope starter`
   checks it answers). If it fails only on an integrity mismatch of an `@hey-jairus/*` package (the workspace's local
   fallback registry republished the same version; GitHub Packages never does), run plain `pnpm install` once and commit the lockfile
2. `pnpm gate:core` — root type-check, type-check and lint (includes the boundary rules), the app builds,
   unit tests with coverage ≥ 90% per package (`rules/starter-contract.md` → What the plugin calls).
3. **Zone check** — `pnpm exec jairus check` exits 0: the core is untouched and on the one version in
   `jairus.json` (`rules/starter-contract.md` → Zones). Any failure is a `[BLOCKER]`.
4. When the database changed: `TARGET_ENV=development pnpm db:setup` exits 0 with `verify-rls` green.

This is the only definition of the build checks; other files link here. `pnpm gate` runs the same
checks as `pnpm gate:core`, the name CI uses.

## Database changes

Agents never write SQL through the neon MCP; it is read-only verification (branches, schema,
`pg_tables.rowsecurity` / `forcerowsecurity`, `pg_policies`). A product changes a database only through the
starter's CLI (`TARGET_ENV=<env> pnpm db:setup`), which reads the gitignored env files and refuses unsafe input.
Production credentials never reach an agent: they stay in GitHub for the starter's release path
(`rules/starter-contract.md` → CI).

## Registry

| Gate | Raised by | Presents | Exit criteria (all must hold) | On approve | On decline |
|---|---|---|---|---|---|
| **F1** — intent + breakdown | `init` | project summary; fixed stack (Neon + hexagonal monorepo from jairus-starter; domains as plugins); mode; dependency-ordered feature tree | intent captured (`project_name`, `display_name`, `one_liner`, persona, `mode`) · `check-intent.mjs --final` passes: `depends_on` forms a DAG, every feature has a non-empty `description` and an `out_of_scope` entry, every `feature` names a valid plugin id · a monetized product has a `config` card for its plans | `init` finalizes `.jairus/INTENT.md` (`status: bootstrapped`), seeds `.jairus/jairus.json` and writes the mode's MCP config for the tool in use (`bin/mcp-config.mjs`, URLs only); → F2 | revise and re-present — up to 2 additional passes (Caps), then escalate. Stop: nothing written |
| **F2** — resource plan | `ship` | exactly what will be created, on which accounts, for the mode (`rules/foundation.md` → F2); starter source shown | every resource listed with its account · starter source shown · nothing billable created yet | `ship` runs F3–F9, recording each step | adjust and re-present. Stop: nothing provisioned |
| **F10** — first release (QA) | `ship` | both Vercel projects, build status, migration status | F3–F9 `done` · build checks green · a starter deploy path exists | `ship` runs it and polls each build `READY` | fix and re-present. Stop: resume from F10 |
| **F-VERIFY** — skeleton proof | `ship` | evidence per check, each ✅/❌ | DEV (scope `skeleton`): build checks green · backlog valid · empty env files in place with their pre-live items · no tracked secret. **Environment proof** (run by `ship` on the environment card; scope `release` needs QA): both apps start (`pnpm dev`); portal landing and `/sign-up` render and the auth route answers · the seeded admin (`ADMIN_EMAIL`) signs in to admin and admin sign-up returns 404 · a member account is refused by admin and a staff account by the portal · `pnpm db:verify-rls` exit 0 and RLS `ENABLE` + `FORCE` confirmed on the dev branch via read-only neon MCP · no tracked secret. QA adds: both deploys `READY`, neither Vercel project Git-connected, Preview protection on (scope `release`). Flows that need an emailed link are reported `blocked: validated last (workspace roadmap)`, never ✅ | `ship` sets `foundation.status = "green"` and `scope`, and moves the card it ran → Done | fix the failing check and re-present. Stop: foundation stays `pending` |
| **2** — backlog write | `board` | the plan: feature cards with type, `depends_on`, stage Backlog; DEV: `.jairus/product-backlog.json` to be written; QA: GitHub Project, milestones, labels | plan previewed read-only · every INTENT feature mapped to a card · `depends_on` (DEV) / `blocked-by` labels (QA) on every dependent · nothing written yet | `board` writes `.jairus/product-backlog.json` (DEV) or dispatches the planner in create mode and verifies every object via github MCP (QA); cards start in **Backlog** | revise the INTENT feature list and re-run `/jairus:board`. Stop: backlog deferred |

## Card moves

Gate 2 creates the cards. In this build the cards that move are the reserved ones, moved by `ship`
(`rules/transitions.md`); the F-gates are foundation.

### Caps (the only place caps are defined)

| Cap | Value | Applies to |
|---|---|---|
| Post-gate-decline allowance | **max 2 additional passes**, then escalate | after a human declines Gate F1 or 2 (each pass = revise + re-present) |

An escalation stops the command and shows every open issue; the human decides how to go on.
