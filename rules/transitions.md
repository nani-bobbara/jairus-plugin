# Transitions — card moves and control-file writes

The backlog is the status source of truth; `.jairus/jairus.json` is the cursor + cache
(`rules/state-model.md`). This file lists every allowed card move and every control-file write.
Anything not listed here is not allowed.

## Journal — every command appends one line per event

Besides its rows below, every command appends a line to `.jairus/journal.md` (format and events:
`rules/state-model.md` → `.jairus/journal.md`) when a stage starts, a gate is presented, approved or
declined, the command stops (with the reason), and when a session resumes. The line ends with
`next: <the single next action>`. Agents never write it; it never holds a secret. It is committed with
the rest of `.jairus/` (Commits, below).

## Hard rule — commands write, agents return

- **Only commands** move cards and write `.jairus/jairus.json` / `.jairus/product-backlog.json`.
- **Agents never do either.** An agent returns a structured result (artifacts, findings, gate
  signal, URLs); the command verifies it, presents the gate, then makes the move/write below.
- A gate move happens only after explicit human approval (`rules/gates.md` → Approval rule).
- "The backlog" is `.jairus/product-backlog.json` (DEV) or the GitHub Project (QA), `rules/modes.md`. Every move is
  read back from the store before the command reports success (the file, or github MCP).

## Card transition table

Stage names: `rules/state-model.md`.

| Command | Trigger | Gate | From | To |
|---|---|---|---|---|
| `board` | Gate 2 approved (create mode) | 2 | — (new cards, `bootstrap` first) | Backlog |
| `ship` | Gate F-VERIFY approved | F-VERIFY | Backlog (card `bootstrap` only) | Done |
| `ship` | environment proof passes | F-VERIFY | Backlog (card `environment` only) | Done |
| `board`, `ship` | human typed `CREATE_ISSUE` (Unplanned Work Protocol, `rules/pipeline.md`) | — | — (new card, type `bug`, `change` or `starter-gap`) | Backlog |

Rules:
- Declines and stops never move a card; it stays where it is.
- Never move a card backward and never skip a stage. Only a human moves a card backward.
- `init` moves no card. `ship` moves only the reserved cards it runs (`bootstrap`, `environment`), Backlog → Done.
- The later stages (Design to Deploy) are moved by the planned commands; none ships in this build, so a feature card
  stays in Backlog.

## Finished cards stay finished

A card in **Review Passed**, **Deploy** or **Done** is never re-opened or patched. A change it needs becomes a **new
card** (`bug` or `change`) via the Unplanned Work Protocol (`rules/pipeline.md`).

## Dependency unlock

A card is **unblocked** when every card in its `depends_on` is in **Review Passed or Done** (merged work is enough to
build on; it need not be released). Read stages from the backlog, never from `INTENT.md`.

## Control-file write table

Every write bumps `updated_at`. Commands write `jairus.json` and the journal only through `bin/state.mjs`, and the backlog only through `bin/make-backlog.mjs` and `bin/backlog.mjs`: never by hand (a hand edit lost the backslashes of a Windows path and batched timestamps). Shapes: `${CLAUDE_PLUGIN_ROOT}/templates/jairus.json` (the control file) and `rules/state-model.md` (the backlog file, which `bin/make-backlog.mjs` writes); the template carries every `jairus.json` field named below.

| Command | When | Fields written |
|---|---|---|
| any stage command (preflight) | version check / reconcile | `jairus_version` (patch/minor re-stamp; major only after approval), `snapshot.features`, `snapshot.refreshed_at`; full rebuild from the backlog + git/files when `.jairus/jairus.json` is missing and the backlog exists |
| `init` | Gate F1 approved | seeds `.jairus/jairus.json`: `schema_version`, `jairus_version`, `created_with`, `created_at`, `mode`, `project.{name, backend, topology, plugins: [], backlog: {store, url: "", number: null}, neon, vercel}`, `starter = {source, path, repo, ref, sha: "", dirty: false}`, `remote = null`, `project.foundation = {status: "pending", scope: "", steps: {F0, F1}}`, `cursor`, and the `workflow` block (`phase`, `current`, `next = {command, reason}`, `blockers`); also the placeholder `.jairus/product-backlog.json` (the reserved cards `bootstrap`, `environment`, `branding`, `status: "placeholder"`) |
| every command | it finishes (or stops) | `workflow` (the current step and the **single next action**, written through `bin/state.mjs next`) and one journal line (`bin/state.mjs journal`): this is what `/jairus:help` reads in the next session |
| `board` | Gate 2 approved | `.jairus/product-backlog.json`: the feature cards added after the reserved ones, `order` recomputed, `status: "approved"` (`bin/make-backlog.mjs`); an `upgrade-<ref>` card when the starter is past the pin (`bin/backlog.mjs upgrade`) |
| `init`, `ship` | each F-step finishes | `project.foundation.steps.<F-step> = {step: done\|deferred\|failed\|skipped, at, ref}` |
| `ship` | F3 | `starter.{source, path, repo, ref, sha, dirty}` as copied/cloned; QA also `remote = {url, published_at}` |
| `ship` | F5 | `project.neon = {project_id, branches: {dev, preview, main}}` (branch ids; DEV records only `dev`) |
| `init`, `ship` | a human defers a need, or clears one | `.jairus/prelive.json` through `bin/prelive.mjs` only (add, done, ack): names, never values |
| `ship` | F8 (QA) | `project.vercel = {org_id, portal: {id, name, preview_alias}, admin: {id, name, preview_alias}}` |
| `ship` | Gate F-VERIFY approved | `project.foundation.status = "green"`, `project.foundation.scope = "skeleton"` (DEV) \| `"release"` (QA), `cursor.active_stage = "board"` |
| `board` | Gate 2 approved, objects verified | `project.backlog.{store, url, number}`, `.jairus/product-backlog.json` (DEV create/import), `snapshot.features`, `snapshot.refreshed_at` |
| `ship` | a card it runs finishes | through `bin/state.mjs` and `bin/backlog.mjs` only: the step records, `workflow`, the journal line and the card move of that card |
| `doctor`, `help` | — | never |

`INTENT.md` is never written after Gate F1 (`rules/intent-schema.md`). No command writes progress
into it, and plugins are recorded only in `project.plugins`.

## Commits

`.jairus/` is versioned in the project repo. `ship` makes the one seed commit at F3 (`rules/foundation.md` → F3); after it,
command writes stay uncommitted working-tree changes until the human commits them. No command in this build pushes.
