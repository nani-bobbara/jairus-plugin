---
name: dashboard
description: "Show the status page. In a project: writes .jairus/dashboard.html, a page anyone on the team can read (technical or not) with what to do now and who acts next (you or a command), the journey from idea to live, the board of cards, what this machine still needs for the product, what must still be supplied before going live and the recent activity, and opens it in the browser. Anywhere else: the Jairus home page, with the getting-started steps, every jairus product on this machine, the AI tools jairus is set up in, how the stages and gates work and the commands. An open page updates itself as things change. Read only; safe any time. Run /jairus:dashboard [--no-open]."
argument-hint: "[--no-open]"
allowed-tools: Read, Bash(node *)
---

# /jairus:dashboard

**Owns:** showing the project's state as a page: rendering `.jairus/dashboard.html` from the `.jairus/` files and opening
it. **Does NOT own** any state: it writes no control file, moves no card and runs no step. Every state write already
regenerates the page (`bin/state.mjs`, `bin/backlog.mjs`, `bin/make-backlog.mjs`, `bin/prelive.mjs`), so this command
is for opening it, or for rebuilding it after a hand edit or a plugin update.

All paths are under `${CLAUDE_PLUGIN_ROOT}`. Arguments: **$ARGUMENTS** (`--no-open` writes the page without opening it).

## Step 0 — Preflight
None (exempt per `rules/preflight.md` → Stage applicability): it reads only.

## Step 1 — Is there a project here
Look for `.jairus/jairus.json` or `.jairus/INTENT.md` in the current directory. Neither → show the Jairus home page
instead: run `node ${CLAUDE_PLUGIN_ROOT}/bin/dashboard.mjs --home --open` (no `--open` as in Step 2), print
`🏠 Jairus home — <path>: getting started, every product on this machine, your AI tools and the commands`, and stop.

## Step 2 — Render and open
Run `node ${CLAUDE_PLUGIN_ROOT}/bin/dashboard.mjs .jairus --open`, without `--open` when the arguments say `--no-open` or
when this session has no desktop to open a browser on (a remote or cloud session). It prints `OK <path>`.

## Step 3 — Report
Print the path and, from `node ${CLAUDE_PLUGIN_ROOT}/bin/state.mjs .jairus show`, the next action in one line:

```
📊 Status page — <path to .jairus/dashboard.html>
   Open it in any browser; while it is open it updates itself whenever the project changes.
Next: <the recorded next action>
```

The page holds names and stages only, never a value; it is gitignored (`.jairus/.gitignore`), and anyone can rebuild it
from the versioned `.jairus/` files with this command.

## On error
| Error | Recovery |
|---|---|
| `FAIL no jairus project` | Run `/jairus:init` in an empty workspace (or `cd` into the product) |
| The browser does not open | Print the path; the human opens it themselves |
| The page looks stale | Re-run this command: it rebuilds the page from the files |
