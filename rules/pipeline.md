# Pipeline — how a command runs, the dispatch envelope, stage contracts

How every command is built, what an agent receives and returns, and the protocols for doubt and unplanned work.
Everything else has one owner elsewhere in `${CLAUDE_PLUGIN_ROOT}/rules/` (modes, preflight, gates, transitions,
state model, intent schema, starter contract, foundation, delegation, MCP usage, security): link it, never restate it.

## How every command works

```
STEP 0 — PREFLIGHT         rules/preflight.md (stage: <name>) — stop on any failure.
STEP 1 — VERIFY INPUT      the stage contract below; any miss → stop with its error.
STEP 2 — DO OR DISPATCH    the command's own steps, or one agent in a CRAFT envelope; wait for its structured return.
STEP 3 — VERIFY OUTPUT     read the result back (Verification, below); failing → revise within the caps (rules/gates.md).
STEP 4 — GATE + TRANSITION present the gate; on approval make the move or write in rules/transitions.md.
```

The command never writes application code or tests: it verifies, presents gates and performs transitions. Agents
return structured results; they never present a gate, move a card or write a control file. One agent at a time.

## Stage contracts

| Stage | Command | Needs | Produces | Gate → next |
|---|---|---|---|---|
| 0 — Intent | `init` | an empty workspace (a README, `.git` and AI tool folders `.claude/`, `.agents/`, `.vscode/`, `.cursor/`, `.codex/` allowed) or a draft `.jairus/INTENT.md`; no credential is ever asked | `.jairus/INTENT.md` (`status: bootstrapped`, `rules/intent-schema.md`), `.jairus/jairus.json`, the journal, the placeholder backlog, the mode's MCP config for the tool in use (`bin/mcp-config.mjs`, URLs only) | F1 → `board` |
| 1 — Backlog | `board` (agent `planner` in QA) | `INTENT.md` with `status: bootstrapped`; QA: the github MCP with `repo` + `project` scope | DEV: `.jairus/product-backlog.json`, the reserved cards then one card per feature, each depending on `bootstrap` and `branding`, in dependency `order`. QA: the GitHub Project, milestones, issues and `blocked-by` labels, columns = the canonical stages | 2 → `ship` |
| 1 — Cards | `ship` | an approved backlog | the `bootstrap` card, then the `environment` card (`rules/foundation.md`) | F2, F10 (QA), F-VERIFY → foundation green |

A non-empty workspace that is not a jairus project stops `init`, which offers a fresh directory: adopting an existing
repository is not supported. Every 🚦 pauses for an explicit human yes. A feature card then waits in Backlog: the
commands that design, build, review and release it are planned.

## CRAFT dispatch envelope

Every agent dispatch is complete; the agent never infers context, role or standards. Paths are absolute (agents
have no shell expansion), and a return that does not match the agent's JSON is rejected and re-dispatched.

```
CRAFT DISPATCH
Context : plugin root and project root (absolute) · mode · project name and one-liner · the stack (Next.js + Neon on
          jairus-starter; the core is read only) · current state · the agent's resources (rules/delegation.md)
Role    : you are the <agent>; you own <its one task>; you do NOT present gates, move cards, write control files or
          INTENT.md, edit the @hey-jairus/* core, or dispatch another agent
Action  : produce <the outputs of its contract> · in order · blockers to signal back
Format  : the return JSON in your agent file, untruncated; signal a gate through it, never by presenting one
Tone    : the rules files to apply (absolute paths) · any BLOCKER stops the work
```

## Verification — created is not done

"The command succeeded" is not verification; read the result back. A step that cannot be verified is not complete:
report the gap.

| Write | Read back |
|---|---|
| Card move, backlog write | the backlog file, or the github MCP |
| Database setup | `pnpm db:verify-rls` exit 0 inside `db:setup`, and RLS `ENABLE` + `FORCE` via the read-only neon MCP |
| Repo, Vercel project, Stripe object (QA) | the object through its MCP server (Vercel: `READY`) |

## Ambiguity protocol

When a decision cannot be derived from `INTENT.md`, the rules or the starter's docs, ask; never default silently on
anything affecting architecture, security or the data model:

```
⚠️  AMBIGUITY — [card] · [who asks]
Need: [one specific question]
Options:  A) [option] — [consequence]   B) [option] — [consequence]
Recommend: [letter] — [one-line reason]
```

## Unplanned Work Protocol

Work not in the backlog is not started. Found work becomes a draft card (title, why found, acceptance criteria,
severity, type `bug`, `change` or `starter-gap`); the command shows it and waits for the human to type `CREATE_ISSUE`,
then adds it to Backlog in the dependency graph. A change to a card in Review Passed or Done is always a new card.
A `starter-gap` card is worked in the starter, never in the product, and the core is never patched to avoid one.
