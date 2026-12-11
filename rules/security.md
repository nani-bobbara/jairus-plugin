# Security — the control plane's safety policy

What the plugin does and never does while it drives agents and tools. **How code must be secure is the
starter's**: its data-access and tenancy model, authentication, RBAC, audit, input validation and delivery
rules are in `README.md` (security and data sections, and section 12, *Making a change*) and the README of each folder, tagged
`[lint]` `[type]` `[test]` `[review]` (`rules/starter-contract.md`); `pnpm gate:core` enforces the
automated ones. Nothing of that is copied here.

## Secrets

- **Never print, log, paste or pass on a command line** a secret or a connection string. A secret reaches a
  file only through a shell pipe or redirect into the product's gitignored env files, never through Read, Write
  or Edit. This holds in every AI tool as an instruction; Claude Code also enforces it (the product's
  `.claude/settings.json` denies Read/Edit/Write on `**/.env*`), and in any tool the git hooks block a staged env file.
- **Presence, never value.** Checks ask "is `NAME` set?" by exit code or by name; no value is read into output
  or into a result.
- **The human supplies what only the human can get** (vendor API keys, tokens); the plugin generates what it
  safely can (random secrets by a shell pipe). Neither enters the chat.
- **Never route a secret through an MCP tool result**: a tool that returns a connection string or key puts it in
  the transcript. MCP does the non-secret work (project, branch and repo ids, read-only checks).
- **`.env*` is never committed** (only each app's `.env.example`). The secret scan, installed as the product's git
  pre-commit and pre-push hooks (`bin/git-hooks.mjs`), blocks a commit or push when it finds key shapes or a staged
  env file, whichever tool makes it: a safety net, not a guarantee. Never bypass it with `--no-verify`. If a transcript is shared, rotate what Foundation
  provisioned.

## Databases

- Agents write **no SQL** through an MCP server; the database MCP is read-only verification (schema, policies).
- A product changes a database only through the starter's CLI (`TARGET_ENV=<env> pnpm db:setup`, and so on)
  against the dev branch, reading the gitignored env files. Its refusals are authoritative.
- **Production credentials and production database changes never reach an agent**: they run only through the
  starter's release path (`rules/gates.md` → Database changes).
- Any change to roles, connection strings, schema or policies requires `pnpm db:verify-rls` to exit 0.

## Publishing and delivery

- **Nothing leaves the machine in DEV**: no repo creation, no push, no PR (publishing is the planned Gate P). In QA
  the only push is the F3 seed commit to `main`. Never force-push.
- **The core is read only** for every agent (`rules/starter-contract.md` → Zones); a failing zone check
  (`pnpm exec jairus check`) is a `[BLOCKER]`.
- **Gated writes only after approval:** every provisioning write waits for its gate (`rules/mcp-usage.md`) and is
  read back to verify it.
- **Hosting (QA):** projects are never Git-connected, so no push or merge can deploy; preview deployments keep
  deployment protection on because they serve whatever data their env points at; production deploys only through
  the starter's release path.
- Agents never approve a gate, move a card or write a control file (`rules/delegation.md`).

## Blockers

An unverified security finding is treated as HIGH until verified. A `[BLOCKER]` stops the work and no gate is
approved over it: a core edit, a secret in source, a data-access or privileged-path violation of the starter's
rules, a missing audit write, a failing build check.
