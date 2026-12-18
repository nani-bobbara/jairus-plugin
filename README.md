# jairus v0.8.1 — agentic micro-SaaS control plane for any AI coding tool

jairus is a plugin for AI coding tools (Claude Code, GitHub Copilot, OpenAI Codex, Google Antigravity and Cursor) that
takes a product **intent** to a verified micro-SaaS. In an empty workspace, `init` interviews you one question at a time
and writes `INTENT.md`; `board` turns it into an ordered backlog; `ship` runs the cards, the first of which creates the
project from the `jairus-starter` template and proves it builds. MCP servers reach every service, you supply every
credential, and you approve at every 🚦 gate. A live **status page** shows anyone on the team, technical or not, where the
project is and what comes next. The commands that design, build, review and release each feature are planned.

The commands are the same in every tool; only how you call them differs: `/jairus:ship` in Claude Code, `jairus-ship` (as a
slash command or by asking for it) in the others. This page writes them the Claude Code way.

The starter's core is **closed**: a product never edits it. Every domain feature is a **plugin**
(`plugins/<id>`) on top of it, product values live in `branding/`, and anything the core cannot
express becomes a `starter-gap` card, never a workaround.

> **Version 0.8.1: this build covers the Start phase** (`doctor`, `init`, `board`, `ship`, `help`, `dashboard`): from
> an idea to a project that builds and reaches its services. The commands that design, build, review and release each
> feature are planned and not in this build. The first release is cut when Start is verified live.

---

## Repository structure

A single-plugin repo: **the repo root is the plugin**, and the same repo is its own marketplace. It is
the control plane, not a product: there is no app code here.

```
jairus-plugin/
├── README.md                     this page: install, how it works, architecture, maintaining
├── package.json                  the npm package `jairus` (npx jairus init → bin/jairus.mjs); version kept with plugin.json
├── .claude-plugin/
│   ├── plugin.json               the plugin manifest (owner of the version and description)
│   └── marketplace.json          the Claude Code marketplace (one plugin entry, source ./)
├── skills/                       the command-skills in this build: doctor, init, board, ship, help, dashboard
│   └── <command>/SKILL.md        a thin dispatcher; the starter's docs are the knowledge
├── agents/                       the leaf-worker agents in this build (rules/delegation.md says what each gets)
├── rules/                        single-owner contracts: modes, state model, gates, pipeline, starter contract…
├── templates/                    files the commands write into a product: INTENT.md, jairus.json, journal,
│                                 MCP servers (mcp.json, mcp.dev.json) and settings
├── bin/                          deterministic tools: doctor, state, backlog, make-backlog, validate-backlog,
│   │                             check-intent, copy-starter, starter-requirements, env-set, env-defer, prelive,
│   │                             team-settings, dashboard, git-hooks, mcp-config, jairus
│   └── lib/                      the shared logic behind them, tested by scripts/test-*.mjs: tools.mjs (the supported AI
│                                 tools), machine.mjs (what this machine has: install, spelling, MCP and hook status),
│                                 lifecycle.mjs (phases, stage hand-offs and gates), dashboard.mjs and home.mjs (the two
│                                 pages), pages.mjs (keeps both current after a state write)
├── scripts/                      the secret scan (installed into products as git hooks) and maintainer checks
│                                 (check-drift, check-starter-refs, test-*, bump-version)
```

---

## Install & share

### Quick start

One command sets jairus up in every AI coding tool on your machine:

```
npx jairus@latest init
```

It finds your tools (their folder in your home directory, their command on the PATH, or the tool running it), asks which
to set up, and gives each the layer it supports:

- **Claude Code** gets the plugin through its own plugin system: `init` runs `claude plugin marketplace add` and
  `claude plugin install jairus@jairus-plugin` for you. The commands are `/jairus:<command>`.
- **Every other tool** gets the commands as [Agent Skills](https://agentskills.io) named `jairus-<command>`, in its own
  skills folder, all pointing at one copy of the plugin in `~/.jairus/plugin`.
- **Inside a jairus project** (a folder with `.jairus/jairus.json`) it also writes each tool's MCP config and installs
  the git hooks that block committed secrets.

`init` then runs doctor briefly (only what needs attention, each with its fix) and ends with the link to your **Jairus home page** (`~/.jairus/index.html`) and opens it: your starting point. Its
**Get started** checklist walks you through the rest and ticks each step itself: restart your tool and run doctor in it,
have the accounts your mode needs, then start your first product with `/jairus:init` (Claude Code) or "run jairus-init"
in an empty folder.
Without questions, for scripts and CI: `npx jairus@latest init -y --agent cursor,codex` (`--agent all` for every tool).

Before the package is on npm, run the same command from the repository (`npx github:<owner>/jairus-plugin init`) or
from a clone (`node bin/jairus.mjs init`).

### Let your agent set it up

Paste this into any supported tool, and it installs jairus for itself:

```text
Set up jairus for me. Run `npx jairus@latest init -y --agent <you>` in a terminal, where <you> is the tool you are:
claude, copilot, codex, antigravity or cursor. Show me what it printed, then tell me to restart you and to ask you
to run jairus-help (in Claude Code: /jairus:help).
```

### Prerequisites

- One of the supported AI coding tools (below), Node.js 20 or newer and `git`. That is all the plugin itself needs:
  everything the product needs (its Node range, package manager and environment variables) is read from the starter,
  and `/jairus:doctor` reports it.
- Accounts the starter uses (Neon always; GitHub, Vercel and Stripe for QA mode), reached through the MCP servers
  in the workspace; you sign in to each from your own tool (the table below says how).
- **A `jairus-starter` to copy.** DEV mode copies a local folder (found through `JAIRUS_STARTER_PATH` or a
  sibling `jairus-starter` directory); QA mode uses the GitHub repository named by `JAIRUS_STARTER_REPO`
  (`<owner>/jairus-starter`; private: you need read access).
- **Credentials stay with you.** The plugin never asks for, reads or prints a secret value: it lists the
  variable names the starter needs, generates only what the starter says to generate, and you put the rest in
  the gitignored env files yourself. Anything you defer is tracked in `.jairus/prelive.json`.

### Supported tools

The plugin is written once: the skills follow the open Agent Skills format, the tools in `bin/` are plain Node, and the
rules are Markdown. Each tool reads them from its own place, kept in one table: [bin/lib/tools.mjs](bin/lib/tools.mjs).

| Tool (`--agent`) | Gets | Where (user level) | Project MCP config | Sign in to a server |
|---|---|---|---|---|
| Claude Code (`claude`) | the plugin | the Claude Code plugin cache | `.mcp.json` | `/mcp` or `claude mcp login <server>` |
| GitHub Copilot, VS Code and CLI (`copilot`) | skills | `~/.copilot/skills` | `.mcp.json` and `.vscode/mcp.json` | Copilot CLI: `/mcp`; VS Code: the server's actions → Authenticate |
| OpenAI Codex (`codex`) | skills | `~/.agents/skills` | `.codex/config.toml` (trusted projects) | `codex mcp login <server>` |
| Google Antigravity (`antigravity`) | skills | `~/.gemini/config/skills` | `.agents/mcp_config.json` | asked when the server first connects |
| Cursor (`cursor`) | skills | `~/.agents/skills` | `.cursor/mcp.json` | Cursor Settings → MCP |

Copilot gets the same servers in two files: `.mcp.json`, which the Copilot CLI reads (shared with Claude Code), and
`.vscode/mcp.json`, which VS Code reads. Every tool reads the product's instructions from `AGENTS.md` (Claude Code
through `CLAUDE.md`, which imports it), so no tool needs its own instructions file.

Claude Code gets the fullest experience: its question prompts, the planner agent as a subagent, and pre-approved
commands. In the other tools the same steps run in the main conversation: questions come as numbered options, and an
agent's procedure is followed by the command itself (`rules/delegation.md`). Gates, state, the status page and the
secret scan are identical everywhere. Any other tool that reads Agent Skills should work by pointing it at the kit's
skills; only the tools above are tested.

### Update, check, remove

```
npx jairus@latest update       # every tool jairus is in, to the latest version; restart them afterwards
npx jairus@latest status       # what is installed, where
npx jairus@latest doctor       # this machine and every tool jairus is in: what is wrong, its fix, the one next step
npx jairus@latest uninstall    # removes exactly what jairus wrote (the Claude Code plugin included)
```

Everything written is recorded in `~/.jairus/install.json`. A skill folder jairus did not write is never touched, and a
`jairus-plugin` marketplace you added yourself in Claude Code (a clone you work on) is kept and refreshed, never replaced.
Without the `claude` command on the PATH, `init` prints the two lines to type in Claude Code instead
(`/plugin marketplace add <folder>`, `/plugin install jairus@jairus-plugin`).

### Doctor, in every tool

`/jairus:doctor` (`jairus-doctor` elsewhere, `npx jairus@latest doctor` from a terminal) checks, in sections: this
machine (Node, git, the mode), jairus in your AI tools (the install record, the shared copy, each tool's skills and
their version, Claude Code's own plugin against its source, a skills folder two tools share), the tool running it, the
starter, the project here and that tool's MCP config, your list of projects (gone or listed twice), and whether the tool
reaches each MCP server. Each problem prints its `fix:`; the script, not the AI, ends with `VERDICT` and one `NEXT`.
The mode is the project's, else DEV: doctor never asks.

Claude Code sets `CLAUDECODE`, so doctor knows it is running there; the other tools set no documented variable, so the
skill passes `--tool <id>`. Only the tool can reach its MCP servers, so the skill runs doctor twice: `--probe` names the
servers the project declares, the tool makes one read each, and the full run takes the results
(`--mcp neon=pass,github=fail`). The skill prints the report as it is, which keeps each run short.

**One state for every tool.** `~/.jairus/` holds what is per machine (`install.json`, the shared copy in `plugin/`,
`projects.json`, `doctor.json` with the last result of each tool, and the home page); each product's `.jairus/` holds
the rest. Every tool reads and writes the same files, so you can switch tools at any step and resume where you left off.

### Share with a team

Each teammate runs `npx jairus@latest init` for their own tool; the product holds everything else. Its `.jairus/`
folder is versioned, so any teammate, in any tool, resumes where the last one stopped. Run in the product, `init` adds
the MCP servers for that teammate's tool and installs the git hooks (each clone needs its own: they live in `.git/`);
`npx jairus@latest mcp` and `npx jairus@latest hooks` do just one of the two. For Claude Code, the bootstrap card in QA
also writes this into the product's `.claude/settings.json` (`bin/team-settings.mjs --mode qa`), with the URL taken
from `JAIRUS_PLUGIN_REPO` or else your installed jairus marketplace (a local checkout through its git origin); teammates
who trust the folder are prompted to add the marketplace and enable the plugin. A DEV product has no teammates: it gets
the permissions only, and the marketplace entry waits on the pre-live list until the product has a shared repo.

```json
{
  "extraKnownMarketplaces": {
    "jairus-plugin": { "source": { "source": "git", "url": "https://github.com/<owner>/jairus-plugin.git" } }
  },
  "enabledPlugins": { "jairus@jairus-plugin": true }
}
```

---

## How it works

```
empty workspace ──/jairus:init──▶ mode · INTENT.md (interview) · .jairus/ scaffold with a placeholder backlog
                ──/jairus:board─▶ the plan: reserved cards (bootstrap, environment, branding), then a card per feature, in order
                ──/jairus:ship──▶ runs the next card: bootstrap (starter in place · build proven · env files and the pre-live list),
                                  then environment (infra and env values, when you are ready)
   planned      ──design · develop · review · deploy──▶ each feature, then the release        (not in this build)
   any time     ──/jairus:doctor · /jairus:help──▶ readiness and every dependency · where you are and what is next
   any time     ──/jairus:dashboard──▶ the live status page, for the whole team
```

### Two modes

| | **dev** — build and test locally | **qa** — GitHub-backed |
|---|---|---|
| Starter | local `jairus-starter` folder, copied | GitHub template repo |
| Backlog | `.jairus/product-backlog.json` | GitHub Project board |
| Git | local only, never pushed | the repo is created and seeded at F3 |
| Cloud | Neon `dev` branch only | Neon, Vercel, Stripe |

`init` asks once; a project keeps its mode (moving DEV to QA comes with the planned release commands). Rules: [rules/modes.md](rules/modes.md).

### What `init` leaves in your product

Everything jairus keeps lives in the product's own **`.jairus/`** folder, isolated from the starter's
files, versioned, and removable without affecting the build (rules: [rules/state-model.md](rules/state-model.md)):

```
.jairus/INTENT.md              the seed, created by the interview
.jairus/jairus.json            the anchor: version, mode, starter pin and zones, foundation, and `workflow` (the current step and next action)
.jairus/product-backlog.json   the DEV backlog, a placeholder from init until board plans it (QA: the GitHub Project)
.jairus/prelive.json           what you still have to supply or decide before something live (names, never values)
.jairus/journal.md             append-only session log
.jairus/dashboard.html         the status page, rebuilt from the files above (gitignored, with dashboard-stamp.js)
```

The MCP config of each tool in use (`.mcp.json`, `.vscode/mcp.json`, `.codex/config.toml`, …) and `.claude/settings.json`
stay at the project root, where the tools read them. The backlog is the source of truth for each card's stage;
`jairus.json → workflow` records where the project is and the single next action, so a new session starts with
`/jairus:help`. Commands write these files only through `bin/state.mjs`, `bin/make-backlog.mjs`, `bin/backlog.mjs` and
`bin/prelive.mjs`, never by hand.

### The status page

`.jairus/dashboard.html` is where anyone starts, without a terminal or an AI tool, with every command written the way
your AI tools spell it (Claude Code `/jairus:ship`, the others `jairus-ship`) and a Copy button. From the top:

- **What to do now:** the next step and why, then **Waiting on you first**, each thing once: blockers, the values to put
  in an env file yourself (by name), what can wait until later, setup left on this machine, and each card whose next
  move is yours or that is inside a command.
- **The journey** from idea to live, with the cards done and the last step.
- **Lost? Get back on track:** six fixed instructions for whoever lost the thread: `help` for where you are, run the
  step at the top again (every command resumes), `doctor` when the machine misbehaves, never paste a secret, a new
  session picks up from `.jairus/`, and `dashboard` rebuilds the page.
- **Run the apps:** "not yet" until the environment card is Done (until then nobody can sign in); then `pnpm dev`, each
  app's local address and where the first admin's login is, all read from the starter's own env examples (names only).
- **The board:** one row per card in build order, its stages as a bar and its single next move: "You: run ship",
  "In a command" with the gate where that command stops for your yes, "stopped: run it again" (read from the journal),
  or the planned command it waits for. A card is "in a command" only while its last journal event is not a stop or a
  decline: nothing runs between sessions. No command outside this build is offered.
- Folded below: **Before going live** (open while something is open; done and set-aside items folded inside), the setup
  steps, **Your machine for this product** (open while a step is left: jairus in your AI tool, the mode's MCP servers
  in each tool's file with how to sign in, the secret scan, each app's env file, the accounts and three steps for a
  teammate joining; `npx jairus@latest mcp` and `hooks` fix a step) and the recent activity.

What each stage means and how a card is handed on is on the home page (**How jairus works**), drawn from
`bin/lib/lifecycle.mjs`, a view of `rules/transitions.md` and `rules/pipeline.md`.

Every state write rebuilds it, and an open page reloads itself within seconds when the project changes (it polls the
small `dashboard-stamp.js` beside it, so it works as a plain file: no server, no network). It reloads only when what it
shows changed, and the **Live** button pauses it. `/jairus:dashboard` opens it (or rebuilds it after a plugin update).
It holds names and stages, never a value, and it is gitignored: the versioned `.jairus/` files are the source, so anyone
can rebuild it.

### The Jairus home page

`~/.jairus/index.html` is one page for everything jairus on your machine, and where you start. `npx jairus init` prints
its link (and opens it when you run it in a terminal). It shows:

- **Get started**, four steps, each with its command spelled for the tools you have and a copy button:
  1. install jairus in your AI tools, ticked by any evidence that it is installed: the install record, the Claude Code
     plugin installed by hand (`/plugin install`), a doctor run inside a tool, or a product on the machine;
  2. restart your tool and run doctor in it, ticked when doctor passes inside a tool (the page says when it last ran;
     `npx jairus@latest update` clears it, since it checked the old version); a failure lists its fixes;
  3. have your accounts ready (Neon for DEV; GitHub, Vercel and Stripe too for QA), needed only at the environment
     card, so it never blocks you; you sign in from your tool and never paste a key;
  4. start your first product, ticked when one exists. `/jairus:init` also writes the product's MCP servers for your
     tool, so they are in place before any card runs.

  The checklist stays on the page: once every step is done it folds to one line, "This machine is set up", and a step
  that breaks later opens it again. A product's own setup on this machine is on its status page, and its card here says how many
  steps are left;
- **every jairus product** on the machine: its progress, the step it is on, its next command and why, its blockers, and
  a link to its own status page (which links back with **All products**);
- **your AI tools**: which have jairus, what the commands are called there, their MCP file, how to sign in, and each
  one's last doctor result (ready, or how many to fix and the next step), so you can pick up in any tool;
- **how jairus works**: the three phases and their commands, what each leaves behind, its 🚦 gates and which are
  planned, and every stage a card passes with how it is handed on. You run each command; agents work only inside one,
  and the command stops at every gate until you say yes;
- **the commands**, with the ones you must type yourself marked;
- **where things live** (with this machine's real folder): what is per machine, what is committed with a product, what is generated and what never
  leaves your machine;
- **this machine**: Node.js, git and where the starter is found;
- **how to keep jairus current**: `update`, `status`, `uninstall`.

A project is added the first time its state is written, and every state write refreshes the page; an open page reloads
itself, the same way the project page does. `npx jairus@latest dashboard` outside a project opens it, and
`npx jairus@latest forget <folder>` takes a moved or deleted project off it. It lives only on your machine: names, paths
and stages, never a value.

---

## The commands

| Phase | Commands, in order | What it does | Status |
|---|---|---|---|
| **1 · Start** | `doctor`, `help`, `dashboard` (any time) · `init` → `board` → `ship` | readiness, reference and the status page; the intent; the ordered backlog; running the next card (bootstrap, environment) | **in this build**; script-tested, live checks pending |
| **2 · Build** | design, develop, review | design, implement and review one feature card | planned |
| **3 · Release** | deploy | publish, then staging and production | planned |

Each command owns one responsibility: preflight → input contract → dispatch → verify → gate →
transition. `init`, `doctor` and `ship` have side effects and are never run by the AI on its own: ask for them yourself.

### Quick start

`/jairus:doctor`, `/jairus:help` and `/jairus:dashboard` can be run at any time: `doctor` reports the plugin's own needs and every dependency of the starter (a heads-up before init, a hard check inside a project); `help` shows what is available and planned.

```
mkdir my-product && cd my-product   # an empty workspace; open your AI tool here
/jairus:init                        # mode → interview (one question at a time) → INTENT.md → board (the plan)
/jairus:ship                        # card 1: the starter in place, build proven, env files and what you must supply
/jairus:ship                        # later, when you have filled the env files: the environment card
/jairus:help                        # any time: where you are and what is next
/jairus:dashboard                   # any time: the status page in your browser, live
```

`init` never asks for Neon, database or credential details. The `bootstrap` card (`/jairus:ship`) brings the starter in, checks
its prerequisites, proves the build and creates the gitignored env files from the starter's examples, with one pre-live item
per section you must still supply (in DEV, billing gets placeholders and waits until QA, and optional values are never
asked); fill them in your editor when you are ready, then run `/jairus:ship` again for the `environment` card. A failure in the starter's own code is filed as a
`starter-gap` card and never patched. Re-running any command resumes.

### Gates

In this build: `F1` intent · `2` backlog · `F2` resource plan · `F10` first release (QA) · `F-VERIFY` skeleton proof.
Planned: `3` design · `4` schema · `5` live Stripe · `6` review · `P` publish · `7` staging · `8` production. Only an
explicit human message approves a gate. Registry and caps: [rules/gates.md](rules/gates.md).

### Stack

A pnpm + turbo hexagonal monorepo from the starter: Next.js apps (portal, admin, cli) over a closed
`@hey-jairus/*` core, Neon Postgres with row-level security and Managed Better Auth, Stripe, and the
product's own `plugins/*` and `branding/`. Every starter fact the plugin assumes:
[rules/starter-contract.md](rules/starter-contract.md); the product's own READMEs win at runtime.

---

## Safety notes

- **Human gates.** No gate is approved implicitly. In DEV nothing leaves your machine.
- **The core is read only.** The `@hey-jairus/*` core is installed from a registry, never in the product; review fails when `jairus check` does (a patched, overridden or copied core package); gaps are `starter-gap` cards.
- **Secrets.** The plugin never asks for, reads, prints or writes a secret value. It generates only what the starter says to
  generate (through `bin/env-set.mjs`, never echoed), and you put every other value in the gitignored env files yourself.
  `.env*` is never committed. A secret scan in the product's git hooks blocks a commit or push that holds key shapes or an
  env file, whichever tool makes it (a safety net, not a guarantee; never bypass it with `--no-verify`). If you share a transcript, rotate any credential that was ever shown in it.
- **Databases.** Agents write no SQL through the Neon MCP (read-only verification). A product changes a
  database only through the starter's CLI against the dev branch; production credentials never reach an agent.
- **QA hosting.** Vercel projects are never Git-connected, and preview deployments keep deployment
  protection on.

### Git hooks

The bootstrap card installs the secret scan as the product's git **pre-commit** and **pre-push** hooks
(`bin/git-hooks.mjs`): the staged changes, then the commits about to be pushed, are scanned for likely secrets and
`.env` files, and the value is never printed. Being git hooks, they guard every commit, from any AI tool or a terminal.
The scanner is copied beside the hooks, so they survive a plugin update; a hook you wrote yourself is never overwritten
(the line to add is printed). Hooks live in `.git/`, so each clone installs them once: `doctor` warns when they are
missing and prints the command. Types are checked by the starter's gate (`rules/gates.md` → Build checks), not on every edit.

## Known limitations

- **Core registry.** A product installs the core from GitHub Packages, which needs a GitHub token with `read:packages`
  (and, while the core is private, read access to its packages): `doctor` checks it and prints the sign-in command.
- **QA release is blocked.** The starter ships no deploy workflows, so Gate F10 stops with a clear message until it
  does.
- **DEV is not fully offline.** Neon Managed Better Auth exists only on Neon.
- **Exercised live in DEV** from the interview through the bootstrap card to the environment card's Neon project. **Not
  yet:** the environment card end to end (the starter's setup command, the admin signing in, `verify-rls`), and all of QA.
- **Tools other than Claude Code:** the installer, the skills' rendering and the MCP config are tested by script; an end-to-end run of
  `init → board → ship` in Copilot, Codex, Antigravity and Cursor is still to be done by hand, once per tool (*Verifying
  across tools*, under Maintaining).
- **Codex and Cursor share `~/.agents/skills`;** the Copilot CLI reads that folder as well as its own, so with Codex or Cursor installed
  too it may list each jairus skill twice (identical copies).

## Not supported

- **Adopting an existing repository.** `init` works only in an empty workspace; it stops and offers a
  new directory otherwise.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Edits to the plugin don't show up | `npx jairus@latest update` (from a clone: `node bin/jairus.mjs update`), then restart the tool; Claude Code: `/reload-plugins` |
| The jairus commands do not appear | `npx jairus@latest status`; restart the tool; for a tool not found automatically, `npx jairus@latest init --agent <name>` |
| `MCP server <name> is not connected` | sign in from your tool (Supported tools, above), restart it, then re-run |
| A commit is blocked by the secret scan | remove or unstage the secret (or the env file) and commit again; never `--no-verify` |
| The status page is stale or missing | `/jairus:dashboard` rebuilds it from `.jairus/` |
| `This repo is not initialized` | run `/jairus:init` in the product workspace |
| Local starter not found | set `JAIRUS_STARTER_PATH` or place `jairus-starter` next to the workspace |
| Plugin or marketplace rejected (Claude Code) | `claude plugin validate . --strict` |
| Docs and plugin disagree | `node scripts/check-drift.mjs` (maintainers) |

---

## Architecture

The plugin is a **control plane**: it takes an intent to a verified product built on
`jairus-starter`. It owns process and state; the starter owns the code. Rules (`rules/`) are the
contracts, the command-skills are thin dispatchers, agents do bounded work, `bin/` holds the
deterministic tools.

### The control chain

```
 doctor ─▶ init ─────────────────────────────▶ board ─────────▶ ship ──────────────────────────▶ (planned: design ─▶ develop ─▶ review ─▶ deploy)
 machine   mode · INTENT.md · .jairus/ · MCP     backlog         bootstrap card: the starter in place, build proven
 ready                                           (cards)         environment card: database and env values
```

The starter is copied **in place** (DEV: local folder · QA: GitHub template). Its core is read only;
every feature is a plugin; anything the core cannot express is a `starter-gap` card.

### State (one owner each — `rules/state-model.md`)

The plugin's own files stay where the tool installed them (Claude Code: the plugin cache, `${CLAUDE_PLUGIN_ROOT}`; other
tools: the kit, `~/.jairus/plugin`) and are never copied into a product, except the secret scan into its `.git/hooks`. A new session resumes from `.jairus/jairus.json`, the backlog and the tail of `.jairus/journal.md`.

| Layer | File | Written by |
|---|---|---|
| Intent seed | `.jairus/INTENT.md` | `init` (created by interview), final at Gate F1 |
| Backlog (stage = truth) | `.jairus/product-backlog.json` (DEV) · GitHub Project (QA) | `board`, then the commands that move cards |
| Control footprint | `.jairus/jairus.json` | commands per `rules/transitions.md` |
| Session log | `.jairus/journal.md` | every command appends one line per event; agents never |
| Status page | `.jairus/dashboard.html` (gitignored) | rebuilt by every state write; `dashboard` opens it |

### The commands in this build

| Command | Role | Owns (only) | Agent | Reads | Writes | Toolchain |
|---|---|---|---|---|---|---|
| `doctor` | readiness | this machine and every AI tool jairus is in: node ≥ 20, git, plugin integrity, the installed copies and their versions, the tool running it, the local starter and what it declares, the project and its MCP config, the list of projects, MCP reach; the verdict and the next step | — | machine, `~/.jairus`, each tool's skills and Claude Code's plugin records, starter, project | nothing in a project; its result per tool for the home page (`~/.jairus/doctor.json`) | `bin/doctor --probe`, `bin/doctor --mcp`, one MCP read per server |
| `init` | intent | mode, the one-question-at-a-time interview, Gate F1; scaffolds `.jairus/` (`jairus.json`, journal, placeholder backlog) | — (invokes `board`) | templates, the local starter's path and sha | `.jairus/INTENT.md`, `.jairus/jairus.json`, `.jairus/journal.md`, `.jairus/product-backlog.json` (placeholder), the tool's MCP config | `bin/check-intent`, `bin/doctor --scope plugin`, `bin/state`, `bin/make-backlog --placeholder`, `bin/mcp-config` |
| `board` | the backlog plan | reads the intent and the placeholder, adds the feature cards after the reserved ones in dependency order, Gate 2; offers an `upgrade` card when the starter has moved past the pin | `planner` (QA only) | `.jairus/INTENT.md`, the placeholder, the starter's HEAD | `.jairus/product-backlog.json` · GitHub Project | `bin/make-backlog`, `bin/backlog`, `bin/validate-backlog`, `bin/state` |
| `ship` | run the next card | the first unblocked card in order: `bootstrap` (starter in place, prerequisites, build proof, env files and pre-live items, pin and zones) and `environment` (Neon via MCP, env values with the human); cards that need the planned build commands are named, not run; a defect in the starter becomes a `starter-gap` card | — | `.jairus/jairus.json`, the backlog | the starter copy, `.claude/settings.json`, the git hooks, env files, `.jairus/prelive.json`, the tool's MCP config; card moves | `bin/copy-starter`, `bin/team-settings`, `bin/env-defer`, `bin/git-hooks`, `bin/mcp-config`, `bin/doctor --scope starter`, `bin/starter-requirements`, `bin/env-set`, `bin/prelive`, `bin/state`, `bin/backlog`, the starter's own commands; neon MCP |
| `dashboard` | the status page | rendering `.jairus/dashboard.html` from the state files and opening it; read only | — | `.jairus/` | `.jairus/dashboard.html` (also rebuilt by every state write) | `bin/dashboard` |

**Verification checklist (live, in a fresh empty workspace, DEV first):**
1. `doctor` prints ✓/✗ with the exact fix for the plugin's needs and the starter's declared requirements, and the env checklist.
2. `init`: mode → interview → `check-intent --final` passes → Gate F1 → `.jairus/` seeded, nothing else created.
3. `board`: Gate 2 → `validate-backlog` passes with the reserved cards first and every feature depending on `bootstrap` and `branding`.
4. `ship` (card `bootstrap`): Gate F2 → starter copied in place → pin and zones recorded → seed commit → `doctor --scope starter` → the starter's install and core gate green → env files and pre-live items (`bin/env-defer`) → Gate F-VERIFY (scope `skeleton`) → `bootstrap` Done.
5. `ship` (card `environment`, after you fill the env files): Neon project via MCP; the starter's setup command green, a second run changes nothing; both apps start, the seeded admin signs in, `verify-rls` exit 0.
6. QA variant: template repo, protection, the GitHub Project from the planner.
7. In each other supported tool, once: `node bin/jairus.mjs init --agent <tool>`, restart, then steps 1–4 there; the questions
   arrive as numbered options and `/jairus:dashboard`'s page matches what Claude Code shows.

Automated proof: `node scripts/test-bin.mjs` (intent parsing and checks, backlog creation and validation, the local
copy with kept seed files and the root `jairus.json`, doctor including the core registry, the state tool),
`node scripts/test-dashboard.mjs` (the status page: its model, escaping, rebuild on every write) and
`node scripts/test-install.mjs` (the jairus command: init, update, uninstall, the Claude Code plugin through a stand-in `claude`, the rendered skills, each tool's MCP config, the secret scan blocking a
real commit).
`node scripts/check-starter-refs.mjs` checks every starter path named in the rules against a starter checkout.

### Agents

| Agent | Model class | Job |
|---|---|---|
| `planner` | Haiku | the GitHub backlog from the approved plan (QA) |

Agents return structured JSON; only commands present gates, move cards and write control files.

### Planned

The Build and Release phases add the commands that take each feature card through design, develop, review and
release, with gates 3 to 8 and P. They are not in this build; the card stages and gate ids already exist so the
board and the pages can show where a card will go next.

---

## Maintaining this repo

The layout is in *Repository structure* at the top of this page.

README files are the only documentation.
Claude Code copies the whole repo into its plugin cache on install; the maintainer checks in
`scripts/` ship too and are inert. Plugin files are written in Claude Code's form and refer to each other with
`${CLAUDE_PLUGIN_ROOT}/…`, never relative paths; for the other tools the installer rewrites exactly that root (to the kit),
`/jairus:<command>` (to `/jairus-<command>`), `$ARGUMENTS` and the skill frontmatter (`bin/lib/install.mjs`), so there is one
source and no copy to keep in step. **Tool-neutral wording:** a skill, agent or rule names a Claude Code-only mechanism
(AskUserQuestion, the Skill tool, `/mcp`, `mcp__*` names) only beside the way that works in every tool, marked
"(Claude Code: …)"; the drift check enforces it. **Supporting a new tool**, or following a tool that moved a folder, is a
row in `bin/lib/tools.mjs`.

**Two kinds of work.** *Build a product*: run `/jairus:*` in an empty product workspace; output goes
into that project, never into this repo. *Edit the harness*: change files here and, in Claude Code, `/reload-plugins`;
do not enable the plugin while editing it (you would run the cached copy), load it with
`claude --plugin-dir .` instead. In another tool, run `node bin/jairus.mjs update` from this clone after each change.

**Single owners** (state a fact once, link everywhere else):

- `rules/modes.md` — DEV/QA and the starter-source and backlog backends
- `rules/state-model.md` — the `.jairus/` folder, stages, backlog shape, journal
- `rules/transitions.md` — card moves, control-file writes, dependency unlock, commits
- `rules/gates.md` — gate format and registry, build checks, caps
- `rules/preflight.md` — connectivity, resume + version check
- `rules/foundation.md` (F-steps) · `rules/intent-schema.md` · `rules/pipeline.md` (dispatcher, CRAFT envelope, stage contracts)
- `rules/starter-contract.md` — every fact about the starter: zones, plugins, env, commands
- `rules/delegation.md` (who does what) · `rules/mcp-usage.md` · `rules/security.md`

Only **commands** write `.jairus/jairus.json`, `.jairus/product-backlog.json` and `.jairus/journal.md`
and move cards; agents return structured results. Agent `tools:` list bare tool names and
`mcp__<server>__*` only; `Bash(<cmd> *)` patterns belong in command `allowed-tools`.

**Checks** (run them before committing; there is no CI yet):

```
node scripts/check-drift.mjs          # stale strings, frontmatter, counts, manifests, links, tool-neutral wording
node scripts/test-bin.mjs             # tests of bin/ (intent, backlog, local starter copy)
node scripts/test-dashboard.mjs       # the status page
node scripts/test-install.mjs         # the jairus command, per-tool MCP config, the git-hook secret scan
node scripts/test-doctor.mjs && node scripts/test-state.mjs && node scripts/test-requirements.mjs
node --test scripts/test-health.mjs   # doctor across tools: copies, versions, the tool, projects, the MCP phases
node scripts/check-starter-refs.mjs   # starter paths named in the plugin exist in ../jairus-starter HEAD (local only)
claude plugin validate . --strict     # the plugin and the marketplace
```

Bump the version with every change set that should reach installed copies, because Claude Code updates an
installed plugin only when the version changes: `node scripts/bump-version.mjs patch|minor|major` (patch for fixes
and docs, minor for new capability) writes `plugin.json`, `package.json`, the README heading and its Version line; the drift
check fails if they disagree. The version stays `0.x` until the first release.

**Non-negotiables.** Never skip a 🚦 gate. The starter's core is read only for every agent: a feature
is a plugin, a gap is a `starter-gap` card. Nothing is pushed or released without its gate. Never commit secrets or `.env*` files. Docs never hand-count
parts (commands, agents, skills, rules) and never copy tables owned by a rules file. No retired names
or paths; the drift check lists the forbidden strings.

### Verifying across tools

Before a version is released, each line below passes. **Script** means one of the checks above covers it; **by hand**
means a person runs it in that tool and compares the output with the expected result.

| # | Case | Claude Code | Copilot (VS Code, CLI) | Codex | Antigravity | Cursor | Expected |
|---|---|---|---|---|---|---|---|
| 1 | `npx jairus@latest init` finds the tool and installs it | script + by hand | script + by hand | script + by hand | script | script | the tool is listed with its commands' folder; `init` ends with doctor's `VERDICT` |
| 2 | after a restart, the commands are listed | by hand | by hand | by hand | by hand | by hand | `/jairus:help` or `jairus-help` answers |
| 3 | doctor outside a project | by hand | by hand | by hand | by hand | by hand | `PROBE none`, then sections, `VERDICT`, `NEXT /jairus:init …`; the skill adds nothing of its own |
| 4 | doctor names the tool | automatic (`CLAUDECODE`) | `--tool copilot` | `--tool codex` | `--tool antigravity` | `--tool cursor` | the *This tool* section names it |
| 5 | doctor inside a project, MCP signed in, then signed out | by hand | by hand | by hand | by hand | by hand | `PASS neon — reached`, then `FAIL neon — not reached` with this tool's sign-in step |
| 6 | a stale install (`~/.jairus/install.json` an older version) | script | script | script | script | script | `WARN install record` with `npx jairus@latest update` |
| 7 | Claude Code's plugin behind its source | script + by hand | — | — | — | — | `WARN Claude Code plugin` with the `claude plugin update` line |
| 8 | MCP config written for the tool | script | script (both files) | script | script | script | `mcp --check` passes; doctor's *This project* passes |
| 9 | switch tools mid-project: init and board in one, ship in another | by hand: any two tools, both orders | | | | | the second tool resumes at the recorded next action; the home page shows both tools' doctor results |
| 10 | `init → board → ship` (bootstrap card) end to end | by hand | by hand | by hand | when installed | when installed | the card reaches Done; the status page shows it |
| 11 | `npx jairus@latest uninstall` | script | script | script | script | script | everything in `install.json` is removed; nothing else is touched |

"Script" lines run in `scripts/test-install.mjs`, `scripts/test-health.mjs` and `scripts/test-dashboard.mjs` with a
stand-in home folder. A tool that is not installed on the release machine is verified by script only, and the release
notes say so.
