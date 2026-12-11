#!/usr/bin/env node
// Doctor: is this machine, and every AI tool on it, ready for jairus, and what exactly fixes what is not.
//   node doctor.mjs [--mode dev|qa] [--tool <id>] [--from <dir>] [--starter <dir>] [--scope all|plugin|starter]
//                   [--via tool|terminal] [--probe] [--mcp name=pass|fail,…|none] [--brief] [--json]
// The mode is the one given, else the project's, else DEV: nothing is asked. The tool is found from a variable it sets
// (bin/lib/tools.mjs → env), else from --tool, which the doctor skill asks the running AI to pass.
// The MCP part takes two runs, because only the AI tool can reach its servers: `--probe` prints the servers to try
// (`PROBE neon github`, or `PROBE none — <why>`) and stops; the tool makes one read per server, then runs the full check
// with `--mcp neon=pass,github=fail`. The verdict and the one next step are decided here, never by the skill.
// Prints the checks grouped by section (`== <section>`, then `PASS|INFO|WARN|FAIL <name> — <detail>` and `  fix: …`),
// then `VERDICT …` and `NEXT …` (scope all). --brief prints only what is not a pass. A full run records its result per
// tool for the Jairus home page (~/.jairus/doctor.json: names, levels and fixes, never a value).
// Exit 0 no failure · 1 a failure · 2 misused.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exitCode, runChecks } from './lib/doctor.mjs';
import { SECTIONS, installChecks, isProject, mcpChecks, modeFor, parseMcp, probeList, projectChecks, registryChecks, toolChecks, verdict } from './lib/health.mjs';
import { TOOL_IDS } from './lib/tools.mjs';

const USAGE = `usage: doctor.mjs [--mode dev|qa] [--tool <${TOOL_IDS.join('|')}>] [--from <dir>] [--starter <dir>] [--scope all|plugin|starter] [--via tool|terminal] [--probe] [--mcp name=pass|fail,…|none] [--brief] [--json]`;
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const misuse = (msg) => { console.error(`${msg}\n${USAGE}`); process.exit(2); };

const given = opt('--mode');
if (given !== undefined && !['dev', 'qa'].includes(given)) misuse('--mode must be dev or qa');
const via = opt('--via') ?? 'terminal';
if (!['tool', 'terminal'].includes(via)) misuse('--via must be tool or terminal');
const scope = opt('--scope') ?? 'all';
if (!['all', 'plugin', 'starter'].includes(scope)) misuse('--scope must be all, plugin or starter');
const from = path.resolve(opt('--from') ?? process.cwd());
const { mode, why } = modeFor(given, from);
let tool;
try { tool = toolChecks({ given: opt('--tool') }); } catch (e) { misuse(e.message); }

if (args.includes('--probe')) {
  const p = probeList({ from, mode, tool: tool.id });
  console.log(p.servers.length ? `PROBE ${p.servers.join(' ')}` : `PROBE none — ${p.why}`);
  process.exit(0);
}
let reached = [];
try { reached = parseMcp(opt('--mcp')); } catch (e) { misuse(e.message); }

const run = (cmd, a) => {
  const r = spawnSync(cmd, a, { encoding: 'utf8', windowsHide: true, shell: process.platform === 'win32', timeout: 20000 });
  return { ok: !r.error && r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
};
const pluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const version = (() => { try { return JSON.parse(fs.readFileSync(path.join(pluginRoot, '.claude-plugin', 'plugin.json'), 'utf8')).version ?? null; } catch { return null; } })();

let checks = runChecks({ mode, run, pluginRoot, from, starterDir: opt('--starter'), scope });
const inProject = isProject(from);
if (scope === 'all') {
  const qa = mode === 'dev' && !inProject ? '; QA also needs GitHub, Vercel and Stripe: their accounts and MCP servers' : '';
  checks = [
    { level: 'info', section: 'machine', name: 'mode', detail: `${mode} (${why})${qa}`, fix: '' },
    ...checks,
    ...(version ? installChecks({ version }) : []),
    ...tool.checks,
    ...projectChecks({ from, mode, tool: tool.id }),
    ...registryChecks(),
    ...mcpChecks(reached, tool.id),
  ];
}
const order = Object.keys(SECTIONS);
checks = checks.map((c, i) => ({ c, i })).sort((a, b) => order.indexOf(a.c.section) - order.indexOf(b.c.section) || a.i - b.i).map((x) => x.c);
const v = verdict(checks, { inProject });

if (args.includes('--json')) console.log(JSON.stringify({ mode, tool: tool.id, checks, verdict: v }, null, 2));
else {
  const brief = args.includes('--brief');
  let section = '';
  for (const c of checks) {
    if (brief && (c.level === 'pass' || c.level === 'info')) continue;
    if (c.section !== section && !brief) { section = c.section; console.log(`== ${SECTIONS[section] ?? section}`); }
    console.log(`${c.level.toUpperCase()} ${c.name} — ${c.detail}`);
    if ((c.level === 'fail' || c.level === 'warn') && c.fix) console.log(`  fix: ${c.fix}`);
  }
  if (scope === 'all') {
    console.log(`VERDICT ${v.ready ? 'ready' : 'not ready'} (${mode.toUpperCase()}): ${v.failed} failed, ${v.warnings} warning${v.warnings === 1 ? '' : 's'}`);
    console.log(`NEXT ${v.next}`);
  }
}
// Then, and only then, the home page: loaded late so a damaged plugin file can never stop doctor reporting it.
if (scope === 'all') {
  try { (await import('./lib/home.mjs')).recordDoctor({ mode, via, tool: tool.id, checks, verdict: v }); } catch { /* the page is a view */ }
}
process.exit(exitCode(checks));
