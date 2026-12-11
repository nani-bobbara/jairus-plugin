// The AI coding tools jairus supports, in one table: where each reads user-level skills, where it reads a project's
// MCP servers and how its user signs in to them, how to tell it is installed (a folder in the home directory or a
// command on the PATH) and how to tell it is the one running a command (`env`: a variable it documents setting, or null).
// The order is the order of support: it drives `--agent all`, status, the pages and doctor. The jairus command (bin/jairus.mjs) and the MCP writer (bin/mcp-config.mjs) read only this
// table, so supporting a new tool, or following a tool that moved a folder, is a change here. Claude Code gets the
// plugin through its own plugin system (skills: null).
// Sources: each tool's own docs on Agent Skills and MCP (README → Supported tools).

/** @typedef {{ name: string, detect: string[], cli: string[], env: string | null, skills: string | null, reads: string[], mcp: McpFile, mcpAlso?: McpFile[], signIn: string }} Tool */
/** @typedef {{ file: string, format: 'json' | 'toml', key?: string, entry?: (url: string) => object }} McpFile */

/** @type {Record<string, Tool>} */
export const TOOLS = {
  claude: {
    name: 'Claude Code',
    detect: ['.claude'],
    cli: ['claude'],
    env: 'CLAUDECODE',
    skills: null,
    reads: ['.claude/skills'],
    mcp: { file: '.mcp.json', format: 'json', key: 'mcpServers', entry: (url) => ({ type: 'http', url }) },
    signIn: 'in Claude Code run /mcp (or claude mcp login <server>) and sign in',
  },
  copilot: {
    name: 'GitHub Copilot (VS Code and CLI)',
    detect: ['.copilot', '.vscode'],
    cli: ['copilot'],
    env: null,
    skills: '.copilot/skills',
    reads: ['.copilot/skills', '.agents/skills'],
    mcp: { file: '.mcp.json', format: 'json', key: 'mcpServers', entry: (url) => ({ type: 'http', url }) },
    mcpAlso: [{ file: '.vscode/mcp.json', format: 'json', key: 'servers', entry: (url) => ({ type: 'http', url }) }],
    signIn: 'in the Copilot CLI run /mcp; in VS Code open the server\'s actions and choose Authenticate',
  },
  codex: {
    name: 'OpenAI Codex',
    detect: ['.codex'],
    cli: ['codex'],
    env: null,
    skills: '.agents/skills',
    reads: ['.agents/skills'],
    mcp: { file: '.codex/config.toml', format: 'toml' },
    signIn: 'run codex mcp login <server> (Codex reads a project config only in a trusted project)',
  },
  antigravity: {
    name: 'Google Antigravity',
    detect: ['.gemini'],
    cli: [],
    env: null,
    skills: '.gemini/config/skills',
    reads: ['.gemini/config/skills'],
    mcp: { file: '.agents/mcp_config.json', format: 'json', key: 'mcpServers', entry: (url) => ({ serverUrl: url }) },
    signIn: 'Antigravity asks you to sign in when the server first connects',
  },
  cursor: {
    name: 'Cursor',
    detect: ['.cursor'],
    cli: ['cursor-agent'],
    env: null,
    skills: '.agents/skills',
    reads: ['.agents/skills', '.cursor/skills', '.claude/skills', '.codex/skills'],
    mcp: { file: '.cursor/mcp.json', format: 'json', key: 'mcpServers', entry: (url) => ({ url }) },
    signIn: 'in Cursor Settings → MCP, enable the server and sign in',
  },
};

export const TOOL_IDS = Object.keys(TOOLS);

/** Every project MCP file a tool reads: its own, then any it also needs (Copilot: VS Code's older chat). */
export const mcpFiles = (id) => [TOOLS[id].mcp, ...(TOOLS[id].mcpAlso ?? [])];

/** Parse `--tool a,b` (or `all`) into known tool ids; throws on an unknown one. */
export function parseTools(value) {
  const ids = String(value ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (ids.includes('all')) return [...TOOL_IDS];
  const bad = ids.filter((id) => !TOOLS[id]);
  if (bad.length) throw new Error(`unknown tool ${bad.join(', ')} (known: ${TOOL_IDS.join(', ')}, all)`);
  return [...new Set(ids)];
}

/**
 * Which tool runs this: a documented variable the tool sets in the commands it runs (`env` in the table) wins, then the
 * id the command was given (`--tool`, which the doctor skill asks the running AI to pass). Returns { id, via } with id
 * null when neither says; throws on a given id that is not in the table.
 */
export function whichTool(given, env = process.env) {
  const id = given ? String(given).trim().toLowerCase() : null;
  if (id && !TOOLS[id]) throw new Error(`unknown tool ${given} (known: ${TOOL_IDS.join(', ')})`);
  // a variable the tool sets is firmer than what the AI says about itself
  const byEnv = TOOL_IDS.find((t) => TOOLS[t].env && env[TOOLS[t].env]);
  if (byEnv) return { id: byEnv, via: `the ${TOOLS[byEnv].env} variable` };
  return id ? { id, via: '--tool' } : { id: null, via: '' };
}

/** The servers a template declares, as { name: url } (templates/mcp.dev.json in DEV, templates/mcp.json in QA). */
export function serversOf(template) {
  return Object.fromEntries(Object.entries(template.mcpServers ?? {}).map(([n, s]) => [n, s.url]));
}

/**
 * The content one tool's project MCP file should have, given its current text (null when it does not exist).
 * Adds the missing servers and never changes or removes an entry that is there. Returns { text, added, problem }:
 * text is null when nothing has to be written, problem says why a file could not be updated safely.
 */
export function mcpFileFor(tool, current, servers) {
  const mcp = typeof tool === 'string' ? TOOLS[tool].mcp : tool;
  if (mcp.format === 'toml') {
    const have = current ?? '';
    const missing = Object.keys(servers).filter((n) => !new RegExp(`^\\[mcp_servers\\.${n}\\]\\s*$`, 'm').test(have));
    if (!missing.length) return { text: null, added: [] };
    const block = missing.map((n) => `[mcp_servers.${n}]\nurl = ${JSON.stringify(servers[n])}\n`).join('\n');
    return { text: `${have}${have && !have.endsWith('\n') ? '\n' : ''}${have ? '\n' : ''}${block}`, added: missing };
  }
  let doc = {};
  if (current !== null && current.trim() !== '') {
    try { doc = JSON.parse(current); } catch { return { text: null, added: [], problem: `${mcp.file} is not plain JSON (comments?): add the servers to it by hand` }; }
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return { text: null, added: [], problem: `${mcp.file} is not a JSON object` };
  }
  const table = doc[mcp.key] && typeof doc[mcp.key] === 'object' ? doc[mcp.key] : {};
  const missing = Object.keys(servers).filter((n) => !(n in table));
  if (!missing.length) return { text: null, added: [] };
  for (const n of missing) table[n] = mcp.entry(servers[n]);
  doc[mcp.key] = table;
  return { text: `${JSON.stringify(doc, null, 2)}\n`, added: missing };
}
