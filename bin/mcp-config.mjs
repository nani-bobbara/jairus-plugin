#!/usr/bin/env node
// Writes the product's MCP servers into the project config file of each AI tool named (bin/lib/tools.mjs): the
// fixed server set of the mode (templates/mcp.dev.json in DEV, templates/mcp.json in QA). Missing servers are added;
// an existing entry is never changed or removed. The files hold server URLs only, never a token: each person signs in
// from their own tool, as printed.
//   node mcp-config.mjs --mode dev|qa --tool <claude|copilot|codex|antigravity|cursor>[,…]|all [--dir <project>] [--check]
// --check writes nothing and exits 1 when a server is missing. Exit 0 ok · 1 missing or refused · 2 misused.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOLS, mcpFileFor, mcpFiles, parseTools, serversOf } from './lib/tools.mjs';

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const usage = (why) => { console.error(`${why ? `${why}\n` : ''}usage: mcp-config.mjs --mode dev|qa --tool <${Object.keys(TOOLS).join('|')}>[,…]|all [--dir <project>] [--check]`); process.exit(2); };
const mode = opt('--mode');
if (!['dev', 'qa'].includes(mode)) usage();
let tools;
try { tools = parseTools(opt('--tool')); } catch (e) { usage(e.message); }
if (!tools.length) usage('name the tool you are running in with --tool');
const dir = path.resolve(opt('--dir') ?? '.');
const check = args.includes('--check');

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const servers = serversOf(JSON.parse(fs.readFileSync(path.join(kit, 'templates', mode === 'dev' ? 'mcp.dev.json' : 'mcp.json'), 'utf8')));

let failed = false;
// One file can serve two tools (Claude Code and Copilot both read .mcp.json): each is written once.
const done = new Set();
for (const id of tools) for (const mcp of mcpFiles(id)) {
  const { name, signIn } = TOOLS[id];
  if (done.has(mcp.file)) continue;
  done.add(mcp.file);
  const file = path.join(dir, ...mcp.file.split('/'));
  const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  const plan = mcpFileFor(mcp, current, servers);
  if (plan.problem) { console.log(`FAIL ${name}: ${plan.problem}`); failed = true; continue; }
  if (!plan.text) { console.log(`OK ${name}: ${mcp.file} has ${Object.keys(servers).join(', ')}`); continue; }
  if (check) { console.log(`FAIL ${name}: ${mcp.file} lacks ${plan.added.join(', ')}`); failed = true; continue; }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, plan.text);
  console.log(`OK ${name}: added ${plan.added.join(', ')} to ${mcp.file}. Sign in: ${signIn}. A server added while the tool runs is picked up after a restart.`);
}
process.exit(failed ? 1 : 0);
