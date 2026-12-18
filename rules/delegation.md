# Delegation — what each agent receives

Single owner of **who does what and with which resources**. The command-skills orchestrate (preflight, input
contract, gates, transitions); the agents execute one bounded task and return a structured result;
`rules/` hold the contracts; **the starter's own docs are the knowledge** (`rules/starter-contract.md`). A
command-skill never restates an agent's resources: it dispatches by name, and this file says what the agent gets.

## Division of responsibility

| Layer | Owns | Never |
|---|---|---|
| **Command-skill** (`skills/<command>/`) | preflight, input contract, dispatch, verifying the return, presenting gates, card moves and control-file writes, MCP reads and gated writes, the commits `rules/transitions.md` names | writes application code or tests |
| **Agent** (`agents/<name>.md`) | one procedure and its return JSON | presents a gate, moves a card, writes a control file or `INTENT.md`, edits the `@hey-jairus/*` core, dispatches another agent |
| **Rules** (`rules/`) | the process contracts, each stated once | procedure for one agent; copies of starter guidance |
| **Starter docs** (in the product) | stack, conventions, security model, how to extend | — they are read, never copied into the plugin |
| **`bin/` tools** | deterministic checks and writes | judgment |

## Agent registry

`tools` must equal the agent's frontmatter (the drift check compares them). All agents are **leaf workers**:
`disallowedTools: Agent`, so no agent can spawn another. Bash cannot be scoped in frontmatter (agent `tools` takes bare names; a `Bash(…)` entry would remove the whole tool), so
each agent file has a *Command discipline* paragraph listing the commands it may run and the project's
`permissions` (`templates/settings.json`) hold the hard limits. Command names in agent files are the starter's
(`rules/starter-contract.md` → What the plugin calls); if the starter renames them, that file is the one place to update. MCP tools are for read-only checks an agent
must repeat itself; gated writes are the command's (`rules/mcp-usage.md`).

**A tool without subagents** (or without this plugin's agents installed) runs the agent's procedure itself: the command
reads `agents/<name>.md` and follows it in the main thread, within the same limits (its *Command discipline*, its
rules, its `May write`), produces the same structured return, and only then goes on with its own steps (verify, gate,
write). The contract is the agent file, not the mechanism that runs it.

| Agent | Dispatched by | Model | Tools | Rules to read | May write |
|---|---|---|---|---|---|
| `planner` | `board` (QA only) | haiku | Read, Glob, Grep, Bash, `mcp__github__*` | `state-model`, `transitions` | GitHub objects of the approved plan |

No agent has `WebFetch`: the starter's READMEs are the documentation, and an agent never asks the human for a fact
those docs state.

## What a dispatch carries

Every dispatch is a CRAFT envelope (`rules/pipeline.md`) with, in its Context and Tone:

1. the agent's registry row: the **rules** to apply (absolute paths under `${CLAUDE_PLUGIN_ROOT}`) and the
   **tools** it may use;
2. the stage's inputs (mode, the intent, the backlog) and its return contract (the agent file).

For starter facts the product's docs win over anything in the plugin; for protocol (gates, transitions, envelopes,
caps) the rules own it.
