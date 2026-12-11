---
name: doctor
description: "Check that this machine and this AI tool are ready for jairus and say exactly how to fix what is not: Node and git, the jairus copies in every AI tool on this machine (versions, skills, Claude Code's plugin), this tool, the local starter, the project here and its MCP config, the list of projects, and whether this tool reaches each MCP server. The script decides the verdict and the next step. Never asks for or reads a secret. Safe to run anytime. Run /jairus:doctor [--mode dev|qa]."
argument-hint: "[--mode dev|qa]"
allowed-tools: Bash(node *), mcp__neon__*, mcp__github__*, mcp__vercel__*, mcp__stripe__*
disable-model-invocation: true
---

# /jairus:doctor

**Owns:** readiness, for this machine and the AI tool running it. **Does NOT own** project state, resume or version
checks (`rules/preflight.md` part B), feature status, provisioning, or any secret: it never asks for one, reads one
into output, or writes one. `bin/doctor.mjs` decides every result, the verdict and the next step; this skill only runs
it, makes the MCP reads only the tool can make, and prints what it prints. Do not read plugin sources or rules to
second-guess it.

Arguments: **$ARGUMENTS**. `--mode dev|qa` checks for that mode. Without it, the script uses the project's mode, or
DEV outside a project. Never ask.

**Your tool id**: `claude` (Claude Code), `copilot` (GitHub Copilot, in VS Code or its CLI), `codex` (OpenAI Codex),
`antigravity` (Google Antigravity), `cursor` (Cursor). Pass the one you are running in as `--tool <id>`. Claude Code is
also found without it.

## Step 0 — Preflight
None: doctor runs with no project and no MCP servers (exempt per `rules/preflight.md` → Stage applicability).

## Step 1 — Which MCP servers to try
Run `node ${CLAUDE_PLUGIN_ROOT}/bin/doctor.mjs --probe --tool <id> $ARGUMENTS`. It prints one line:
- `PROBE neon github …`: for each server named, make **one lightweight read** (neon: list projects; github: read the
  repo; stripe: list products; vercel: list projects) and note `pass` or `fail`. A tool you cannot call is `fail`.
- `PROBE none — <why>`: make no MCP call.

## Step 2 — The report
Run `node ${CLAUDE_PLUGIN_ROOT}/bin/doctor.mjs --via tool --tool <id> --mcp <neon=pass,github=fail,… | none> $ARGUMENTS`
and print its output **as it is**: the sections, each `PASS|INFO|WARN|FAIL` line, each `fix:`, then `VERDICT` and
`NEXT`. Add nothing of your own: no summary, no second verdict, no other next step. Exit code 1 means a failure,
which the report already names.

The run also records its result per tool for the Jairus home page (`~/.jairus/doctor.json`: check names, levels and
fixes, never a value), so the page shows where each tool stands and what to do next.

## On error
| Error | Recovery |
|---|---|
| `bin/doctor.mjs` itself fails or is missing | The install is damaged: `npx jairus@latest update`, then restart the tool (Claude Code: `/reload-plugins`) |
| `unknown tool <id>` (exit 2) | Pass one of the ids above |
| An MCP read cannot be made | Mark that server `fail` and go on: the report gives the sign-in step for this tool |
