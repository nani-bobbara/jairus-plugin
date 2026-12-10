// Tests for doctor's cross-tool checks (bin/lib/health.mjs), the tool identity (bin/lib/tools.mjs → whichTool), the
// two-phase MCP check and the per-tool record (bin/doctor.mjs, bin/lib/home.mjs → recordDoctor). Run through scripts/test-bin.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BIN_TOOLS } from '../bin/lib/doctor.mjs';
import { installChecks, mcpChecks, modeFor, parseMcp, probeList, projectChecks, registryChecks, toolChecks, verdict } from '../bin/lib/health.mjs';
import { MARKER, MARKETPLACE } from '../bin/lib/install.mjs';
import { recordDoctor } from '../bin/lib/home.mjs';
import { TOOLS, whichTool } from '../bin/lib/tools.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), `jairus-${p}-`));
const by = (checks, name) => checks.find((c) => c.name === name);
const write = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data)); };
const noClaude = () => ({ CLAUDE_CONFIG_DIR: tmp('claude') });

/** A machine with jairus installed for `tools` at `version`: the record, the shared copy and each tool's skills. */
function machine(tools, version, { skillVersion = version } = {}) {
  const user = tmp('user');
  const home = path.join(user, '.jairus');
  const kit = path.join(home, 'plugin');
  write(path.join(kit, '.claude-plugin', 'plugin.json'), { version });
  const dirs = [];
  for (const rel of new Set(tools.map((id) => TOOLS[id].skills).filter(Boolean))) {
    const d = path.join(user, rel, 'jairus-doctor');
    write(path.join(d, 'SKILL.md'), `---\nname: jairus-doctor\n---\n<!-- ${MARKER} (jairus ${skillVersion}) -->\n`);
    dirs.push(d);
  }
  write(path.join(home, 'install.json'), { version, tools, kit, skill_dirs: dirs });
  return { user, home, kit, dirs };
}

function project({ mode = 'dev' } = {}) {
  const dir = tmp('proj');
  write(path.join(dir, '.jairus', 'jairus.json'), { mode });
  write(path.join(dir, 'package.json'), { name: 'jairus-desk' });
  return dir;
}

// ---------- which tool ----------
test('the tool: a variable the tool sets wins, else --tool; an unknown id is refused either way', () => {
  assert.deepEqual(whichTool(undefined, { CLAUDECODE: '1' }), { id: 'claude', via: 'the CLAUDECODE variable' });
  assert.deepEqual(whichTool('Codex', {}), { id: 'codex', via: '--tool' });
  assert.deepEqual(whichTool(undefined, {}), { id: null, via: '' });
  assert.throws(() => whichTool('notepad', {}), /unknown tool notepad/);
  assert.throws(() => whichTool('notepad', { CLAUDECODE: '1' }), /unknown tool/);
  assert.equal(whichTool('copilot', { CLAUDECODE: '1' }).id, 'claude', 'the variable is firmer than what the AI says');
});

test('tool checks: not identified is information; set up but not recorded is a warning with the init command', () => {
  const { home } = machine(['codex'], '1.0.0');
  assert.equal(toolChecks({ given: undefined, env: {}, home }).checks[0].level, 'info');
  assert.equal(toolChecks({ given: 'codex', env: {}, home }).checks[0].level, 'pass');
  const cop = toolChecks({ given: 'copilot', env: {}, home }).checks[0];
  assert.equal(cop.level, 'warn');
  assert.equal(cop.fix, 'npx jairus@latest init --agent copilot');
});

// ---------- the copies of jairus ----------
test('install: nothing installed is information, never a failure', () => {
  const checks = installChecks({ version: '1.0.0', home: tmp('empty'), env: noClaude() });
  assert.deepEqual(checks.map((c) => c.level), ['info']);
});

test('install: a current install passes; a stale record, copy or skill warns with the update command', () => {
  const ok = machine(['copilot', 'codex'], '1.0.0');
  const good = installChecks({ version: '1.0.0', home: ok.home, env: noClaude() });
  assert.ok(good.every((c) => c.level !== 'warn' && c.level !== 'fail'), JSON.stringify(good));

  const old = machine(['codex'], '0.9.0');
  const stale = installChecks({ version: '1.0.0', home: old.home, env: noClaude() });
  assert.equal(by(stale, 'install record').level, 'warn');
  assert.equal(by(stale, 'shared copy').level, 'warn');
  assert.equal(by(stale, 'OpenAI Codex commands').level, 'warn');
  assert.match(by(stale, 'install record').fix, /npx jairus@latest update/);
});

test('install: a missing shared copy or skills folder fails', () => {
  const m = machine(['antigravity'], '1.0.0');
  fs.rmSync(m.kit, { recursive: true });
  write(path.join(m.home, 'install.json'), { version: '1.0.0', tools: ['antigravity'], kit: m.kit, skill_dirs: [] });
  const checks = installChecks({ version: '1.0.0', home: m.home, env: noClaude() });
  assert.equal(by(checks, 'shared copy').level, 'fail');
  assert.equal(by(checks, 'Google Antigravity commands').level, 'fail');
});

test('install: a shared skills folder and a tool that reads two folders are explained, not warned', () => {
  const m = machine(['copilot', 'codex', 'cursor'], '1.0.0');
  const checks = installChecks({ version: '1.0.0', home: m.home, env: noClaude() });
  assert.equal(by(checks, 'shared skills folder').level, 'info');
  const twice = by(checks, 'GitHub Copilot (VS Code and CLI) lists twice');
  assert.equal(twice.level, 'info');
  assert.match(twice.detail, /~\/\.copilot\/skills and ~\/\.agents\/skills/);
  assert.ok(!checks.some((c) => c.level === 'warn' || c.level === 'fail'));
});

test('install: Claude Code behind its source warns with the plugin update; a developer checkout is named', () => {
  const m = machine(['claude'], '1.0.0');
  const cfg = tmp('claude');
  const src = tmp('src');
  write(path.join(src, '.claude-plugin', 'plugin.json'), { version: '1.0.0' });
  write(path.join(cfg, 'plugins', 'known_marketplaces.json'), { [MARKETPLACE]: { source: { source: 'directory', path: src } } });
  write(path.join(cfg, 'plugins', 'installed_plugins.json'), { plugins: { [`jairus@${MARKETPLACE}`]: [{ version: '0.9.0' }] } });
  const checks = installChecks({ version: '1.0.0', home: m.home, env: { CLAUDE_CONFIG_DIR: cfg } });
  assert.equal(by(checks, 'Claude Code plugin').level, 'warn');
  assert.match(by(checks, 'Claude Code plugin').fix, /claude plugin update jairus@jairus-plugin/);
  assert.equal(by(checks, 'Claude Code source').level, 'info');
  write(path.join(cfg, 'plugins', 'installed_plugins.json'), { plugins: { [`jairus@${MARKETPLACE}`]: [{ version: '1.0.0' }] } });
  assert.equal(by(installChecks({ version: '1.0.0', home: m.home, env: { CLAUDE_CONFIG_DIR: cfg } }), 'Claude Code plugin').level, 'pass');
  fs.rmSync(path.join(cfg, 'plugins', 'installed_plugins.json'));
  assert.equal(by(installChecks({ version: '1.0.0', home: m.home, env: { CLAUDE_CONFIG_DIR: cfg } }), 'Claude Code plugin').level, 'fail', 'recorded but not installed');
});

// ---------- the project, the list of projects ----------
test('mode: given, else the project\'s, else DEV, never asked', () => {
  assert.equal(modeFor('qa', tmp('x')).mode, 'qa');
  assert.equal(modeFor(undefined, project({ mode: 'qa' })).mode, 'qa');
  assert.deepEqual(modeFor(undefined, tmp('x')), { mode: 'dev', why: 'no project here' });
});

test('project: outside one is information; inside, its state, the home page and the running tool\'s MCP config', () => {
  const home = tmp('home');
  assert.deepEqual(projectChecks({ from: tmp('x'), mode: 'dev', tool: null, home }).map((c) => c.level), ['info']);
  const dir = project();
  let checks = projectChecks({ from: dir, mode: 'dev', tool: 'cursor', home });
  assert.equal(by(checks, 'project state').level, 'pass');
  assert.equal(by(checks, 'home page').level, 'warn');
  assert.equal(by(checks, 'MCP config (Cursor)').level, 'fail', 'the running tool lacks its servers');
  write(path.join(home, 'projects.json'), { projects: [{ path: dir }] });
  write(path.join(dir, '.cursor', 'mcp.json'), { mcpServers: { neon: { url: 'https://mcp.neon.tech/mcp' } } });
  checks = projectChecks({ from: dir, mode: 'dev', tool: 'cursor', home });
  assert.ok(checks.every((c) => c.level === 'pass'), JSON.stringify(checks));
  write(path.join(dir, '.jairus', 'jairus.json'), '{ broken');
  assert.equal(by(projectChecks({ from: dir, mode: 'dev', tool: 'cursor', home }), 'project state').level, 'fail');
});

test('the list of projects: a folder that is gone and one folder listed twice warn with forget', () => {
  const home = tmp('home');
  const dir = project();
  const gone = path.join(tmp('x'), 'nope');
  write(path.join(home, 'projects.json'), { projects: [{ path: dir }, { path: `${dir}${path.sep}` }, { path: gone }] });
  const checks = registryChecks({ home });
  assert.equal(by(checks, 'project gone').level, 'warn');
  assert.match(by(checks, 'project gone').fix, /npx jairus@latest forget/);
  assert.equal(by(checks, 'project listed twice').level, 'warn');
  write(path.join(home, 'projects.json'), { projects: [{ path: dir }] });
  assert.deepEqual(registryChecks({ home }).map((c) => c.level), ['pass']);
});

// ---------- MCP in two phases ----------
test('MCP: the probe lists only declared servers; the results come back as name=pass|fail', () => {
  assert.deepEqual(probeList({ from: tmp('x'), mode: 'dev', tool: 'claude' }).servers, []);
  const dir = project();
  assert.match(probeList({ from: dir, mode: 'dev', tool: 'claude' }).why, /no MCP config/);
  write(path.join(dir, '.mcp.json'), { mcpServers: { neon: { type: 'http', url: 'https://mcp.neon.tech/mcp' } } });
  assert.deepEqual(probeList({ from: dir, mode: 'dev', tool: 'claude' }).servers, ['neon']);
  assert.deepEqual(parseMcp('neon=pass,github=fail'), [{ server: 'neon', ok: true }, { server: 'github', ok: false }]);
  assert.deepEqual(parseMcp('none'), []);
  assert.throws(() => parseMcp('neon=maybe'), /name=pass\|fail/);
  const c = mcpChecks([{ server: 'github', ok: false }], 'codex');
  assert.equal(c[0].level, 'fail');
  assert.match(c[0].fix, /codex mcp login/);
});

test('verdict: the first failure is the next step; ready points at help in a project, init outside one', () => {
  const f = { level: 'fail', name: 'git', fix: 'install git' };
  assert.deepEqual(verdict([f, { level: 'warn' }], { inProject: false }), { ready: false, failed: 1, warnings: 1, next: 'fix git: install git' });
  assert.equal(verdict([], { inProject: true }).next, '/jairus:help');
  assert.match(verdict([], { inProject: false }).next, /^\/jairus:init/);
});

test('doctor CLI: --probe prints the servers and stops; --mcp feeds the MCP section; VERDICT and NEXT close the report', () => {
  const env = { ...process.env, JAIRUS_HOME: tmp('home'), CLAUDE_CONFIG_DIR: tmp('claude') };
  delete env.CLAUDECODE;
  const doctor = (cwd, ...a) => spawnSync(process.execPath, [path.join(root, 'bin', 'doctor.mjs'), ...a], { cwd, encoding: 'utf8', env });
  const dir = project();
  write(path.join(dir, '.mcp.json'), { mcpServers: { neon: { type: 'http', url: 'https://mcp.neon.tech/mcp' } } });
  const probe = doctor(dir, '--probe', '--tool', 'claude');
  assert.equal(probe.status, 0);
  assert.equal(probe.stdout.trim(), 'PROBE neon');
  assert.match(doctor(tmp('x'), '--probe').stdout, /^PROBE none — /);
  const full = doctor(dir, '--tool', 'claude', '--mcp', 'neon=fail', '--from', dir);
  assert.match(full.stdout, /^== MCP servers$/m);
  assert.match(full.stdout, /^FAIL neon — not reached$/m);
  assert.match(full.stdout, /^VERDICT not ready \(DEV\): \d+ failed, \d+ warnings$/m);
  assert.match(full.stdout, /^NEXT /m);
  assert.equal(full.status, 1);
  const brief = doctor(dir, '--tool', 'claude', '--mcp', 'neon=fail', '--from', dir, '--brief');
  assert.doesNotMatch(brief.stdout, /^(PASS|INFO) /m, 'brief prints only what needs attention');
  assert.equal(doctor(dir, '--mcp', 'neon=maybe').status, 2);
});

// ---------- the record for the pages ----------
test('doctor.json: the latest run on top, the latest per tool beside it, and a run with no tool keeps the others', () => {
  const dir = tmp('home');
  const checks = [{ level: 'pass', name: 'node', detail: 'v22', fix: '' }];
  const fail = [{ level: 'fail', name: 'git', detail: 'missing', fix: 'install git' }];
  recordDoctor({ mode: 'dev', via: 'tool', tool: 'claude', checks, dir, now: '2026-01-01T00:00:00Z' });
  recordDoctor({ mode: 'dev', via: 'tool', tool: 'codex', checks: fail, dir, now: '2026-01-02T00:00:00Z' });
  recordDoctor({ mode: 'dev', via: 'terminal', checks, dir, now: '2026-01-03T00:00:00Z' });
  const d = JSON.parse(fs.readFileSync(path.join(dir, 'doctor.json'), 'utf8'));
  assert.equal(d.via, 'terminal');
  assert.equal(d.tool, null);
  assert.deepEqual(Object.keys(d.tools).sort(), ['claude', 'codex']);
  assert.equal(d.tools.claude.ready, true);
  assert.equal(d.tools.codex.ready, false);
  assert.equal(d.tools.codex.failures[0].fix, 'install git');
  assert.ok(!fs.existsSync(path.join(dir, 'doctor.json.tmp')), 'written through a temporary file');
  // a record from before per-tool results still reads
  write(path.join(dir, 'doctor.json'), { at: 'x', mode: 'dev', via: 'tool', passed: 1, warnings: [], failures: [] });
  recordDoctor({ mode: 'dev', via: 'tool', tool: 'copilot', checks, dir });
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(dir, 'doctor.json'), 'utf8')).tools), ['copilot']);
});

test('the home page shows each tool\'s last doctor run: ready, or how many to fix and the next step', () => {
  const dir = tmp('home');
  const fail = [{ level: 'fail', name: 'git', detail: 'missing', fix: 'install git' }];
  recordDoctor({ mode: 'dev', via: 'tool', tool: 'codex', checks: fail, verdict: { ready: false, next: 'fix git: install git' }, dir, now: '2026-02-03T00:00:00Z' });
  recordDoctor({ mode: 'dev', via: 'tool', tool: 'claude', checks: [], verdict: { ready: true, next: '/jairus:help' }, dir, now: '2026-02-04T00:00:00Z' });
  const page = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  assert.match(page, /doctor: 1 to fix · <time datetime="2026-02-03T00:00:00Z">2026-02-03<\/time><br>next: <code>fix git: install git<\/code>/);
  assert.match(page, /doctor: ready · <time datetime="2026-02-04T00:00:00Z">/);
  assert.match(page, /doctor: not run in this tool yet/);
});

test('the bin tools doctor checks are exactly the scripts in bin/', () => {
  const files = fs.readdirSync(path.join(root, 'bin')).filter((f) => f.endsWith('.mjs')).map((f) => f.slice(0, -4)).sort();
  assert.deepEqual([...BIN_TOOLS, 'doctor'].sort(), files);
});
