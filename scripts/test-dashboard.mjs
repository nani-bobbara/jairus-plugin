#!/usr/bin/env node
// Tests for the status page (bin/dashboard.mjs, bin/lib/dashboard.mjs). Dependency-free; Node >= 20.
//   node scripts/test-dashboard.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { collect, parseJournal, render, stampOf, writeDashboard } from '../bin/lib/dashboard.mjs';
import { mkdtempSync as isolatedTmp } from 'node:fs';
import { tmpdir as isolatedRoot } from 'node:os';
// keep every page and project list the tests generate off the real ~/.jairus
process.env.JAIRUS_HOME = isolatedTmp(`${isolatedRoot()}/jairus-home-`);
process.env.CLAUDE_CONFIG_DIR ??= isolatedTmp(`${isolatedRoot()}/jairus-claude-`); // no real Claude Code plugin record

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bin = (name, cwd, ...args) => spawnSync(process.execPath, [path.join(root, 'bin', name), ...args], { cwd, encoding: 'utf8' });

const INTENT = `---
schema_version: "3.0"
project_name: jairus-desk
display_name: "Jairus <Desk>"
one_liner: Tickets for small support teams
status: bootstrapped
mode: dev
backend: neon
features:
  - name: tickets
    display_name: Tickets
    description: Requests become tickets.
    out_of_scope: [email import]
    type: feature
    plugin: helpdesk
    plan: all
    depends_on: []
  - name: reports
    display_name: Team reports
    description: Weekly charts.
    out_of_scope: [CSV export]
    type: feature
    plugin: insights
    plan: pro
    depends_on: [tickets]
---
# Product Intent
`;

/** A product folder with .jairus/ seeded the way init and board leave it. */
function project() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jairus-dash-'));
  const j = path.join(dir, '.jairus');
  fs.mkdirSync(j);
  fs.copyFileSync(path.join(root, 'templates', 'jairus.json'), path.join(j, 'jairus.json'));
  fs.copyFileSync(path.join(root, 'templates', 'journal.md'), path.join(j, 'journal.md'));
  fs.writeFileSync(path.join(j, 'INTENT.md'), INTENT);
  assert.equal(bin('make-backlog.mjs', dir, '.jairus/INTENT.md', '--out', '.jairus/product-backlog.json').status, 0);
  return { dir, j };
}

test('no project: no project page; the CLI shows the Jairus home page instead', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jairus-dash-empty-'));
  assert.equal(collect(path.join(dir, '.jairus')), null);
  const r = bin('dashboard.mjs', dir);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /the Jairus home page: .*index\.html \(no jairus project here\)/);
  assert.ok(fs.existsSync(path.join(process.env.JAIRUS_HOME, 'index.html')));
  assert.ok(!fs.existsSync(path.join(dir, '.jairus')), 'nothing is written into a folder that is not a project');
});

test('the home page lists every project, links both ways, follows their state and forgets a removed one', () => {
  const home = process.env.JAIRUS_HOME;
  const { dir, j } = project();
  const list = JSON.parse(fs.readFileSync(path.join(home, 'projects.json'), 'utf8')).projects.map((p) => path.resolve(p.path));
  assert.ok(list.includes(path.resolve(dir)), 'the first state write registered the project');
  let page = fs.readFileSync(path.join(home, 'index.html'), 'utf8');
  assert.match(page, /Jairus &lt;Desk&gt;/, 'the product, escaped');
  assert.match(page, /Open its status page →/, 'links to the project page');
  assert.match(fs.readFileSync(path.join(j, 'dashboard.html'), 'utf8'), /href="file:\/\/\/[^"]*index\.html"[^>]*>All products</, 'the project page links back');
  for (const t of ['Claude Code', 'Cursor', 'OpenAI Codex', 'GitHub Copilot', 'Google Antigravity']) assert.ok(page.includes(t), t);
  for (const c of ['init', 'board', 'ship', 'doctor', 'help', 'dashboard']) assert.match(page, new RegExp(`<strong>${c}</strong>`));
  const stamp = fs.readFileSync(path.join(home, 'home-stamp.js'), 'utf8');
  assert.equal(bin('state.mjs', dir, '.jairus', 'next', '--command', '/jairus:ship', '--reason', 'run the bootstrap card').status, 0);
  assert.notEqual(fs.readFileSync(path.join(home, 'home-stamp.js'), 'utf8'), stamp, 'a project change reloads the home page');
  assert.match(fs.readFileSync(path.join(home, 'index.html'), 'utf8'), /run the bootstrap card/);
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(bin('dashboard.mjs', os.tmpdir(), '--home').status, 0);
  page = fs.readFileSync(path.join(home, 'index.html'), 'utf8');
  assert.match(page, /moved or deleted/);
  const f = spawnSync(process.execPath, [path.join(root, 'bin', 'jairus.mjs'), 'forget', dir], { encoding: 'utf8' });
  assert.equal(f.status, 0, f.stdout + f.stderr);
  assert.ok(!JSON.parse(fs.readFileSync(path.join(home, 'projects.json'), 'utf8')).projects.some((p) => path.resolve(p.path) === path.resolve(dir)));
});

test('every state write regenerates the page, with a .gitignore for the generated files', () => {
  const { dir, j } = project();
  assert.ok(fs.existsSync(path.join(j, 'dashboard.html')), 'make-backlog wrote the page');
  assert.deepEqual(fs.readFileSync(path.join(j, '.gitignore'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')), ['dashboard.html', 'dashboard-stamp.js']);
  const before = fs.readFileSync(path.join(j, 'dashboard-stamp.js'), 'utf8');
  assert.equal(bin('state.mjs', dir, '.jairus', 'next', '--command', '/jairus:ship', '--reason', 'run bootstrap').status, 0);
  assert.notEqual(fs.readFileSync(path.join(j, 'dashboard-stamp.js'), 'utf8'), before, 'state.mjs refreshed it');
  assert.match(fs.readFileSync(path.join(j, 'dashboard.html'), 'utf8'), /run bootstrap/);
  assert.equal(bin('backlog.mjs', dir, '.jairus/product-backlog.json', 'move', 'bootstrap', 'Done').status, 0);
  assert.equal(bin('prelive.mjs', dir, '.jairus/prelive.json', 'add', 'DATABASE_URL', '--before', 'develop').status, 0);
  const html = fs.readFileSync(path.join(j, 'dashboard.html'), 'utf8');
  assert.match(html, /DATABASE_URL/);
  assert.match(bin('state.mjs', dir, '.jairus', 'show').stdout, /dashboard: \.jairus\/dashboard\.html/);
  // a second run does not duplicate the ignore lines
  writeDashboard(j);
  assert.equal(fs.readFileSync(path.join(j, '.gitignore'), 'utf8').match(/dashboard\.html/g).length, 1);
});

test('the model: journey, progress, cards with their intent details and what they wait on', () => {
  const { dir, j } = project();
  bin('state.mjs', dir, '.jairus', 'step', 'F1', 'done');
  bin('backlog.mjs', dir, '.jairus/product-backlog.json', 'move', 'bootstrap', 'Done');
  bin('backlog.mjs', dir, '.jairus/product-backlog.json', 'gap', 'date picker', '--evidence', 'ui test');
  const m = collect(j, { version: '9.9.9' });
  assert.equal(m.product.name, 'Jairus <Desk>');
  assert.equal(m.plugin_version, '9.9.9');
  assert.deepEqual(m.journey.map((x) => x.state), ['done', 'done', 'done', 'current', 'upcoming', 'upcoming']);
  assert.deepEqual(m.progress, { done: 1, total: 5, percent: 20 }, 'the starter request is not work of this product');
  const tickets = m.cards.find((c) => c.name === 'tickets');
  assert.equal(tickets.title, 'Tickets');
  assert.equal(tickets.plugin, 'helpdesk');
  assert.deepEqual(tickets.out_of_scope, ['email import']);
  assert.deepEqual(tickets.waiting_on, ['branding']);
  assert.equal(m.cards.find((c) => c.name === 'environment').ready, true);
  assert.equal(m.cards.find((c) => c.name === 'gap-date-picker').type_label, 'Starter request');
  assert.equal(m.foundation.steps.find((s) => s.id === 'F1').status, 'done');
  assert.equal(m.foundation.steps.find((s) => s.id === 'F2').status, 'pending');
});

test('an intent still in its interview shows as the first step, with init next', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jairus-dash-draft-'));
  fs.mkdirSync(path.join(dir, '.jairus'));
  fs.writeFileSync(path.join(dir, '.jairus', 'INTENT.md'), INTENT.replace('status: bootstrapped', 'status: draft'));
  const m = collect(path.join(dir, '.jairus'));
  assert.equal(m.journey[0].state, 'current');
  assert.match(m.workflow.next.command, /init/);
  assert.deepEqual(m.cards, []);
});

test('the journal: well-formed lines only, newest first, events may contain the separator', () => {
  const lines = parseJournal([
    '# Jairus journal', '',
    '2026-12-08T10:00:00Z · init · — · Gate F1 approved · next: /jairus:board',
    'not a journal line',
    '2026-12-08T11:00:00Z · ship · bootstrap · copied · build proven · next: —',
  ].join('\n'));
  assert.equal(lines.length, 2);
  assert.deepEqual(lines[0], { at: '2026-12-08T11:00:00Z', command: 'ship', card: 'bootstrap', event: 'copied · build proven', next: '' });
  assert.equal(lines[1].card, '');
});

test('the page escapes every value from the state files', () => {
  const { j } = project();
  fs.appendFileSync(path.join(j, 'journal.md'), '2026-12-08T10:00:00Z · ship · — · <img src=x onerror=alert(1)> · next: <b>x</b>\n');
  const html = render(collect(j));
  assert.ok(!html.includes('<img src=x'), 'markup from the journal is escaped');
  assert.ok(!html.includes('<b>x</b>'));
  assert.match(html, /Jairus &lt;Desk&gt;/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('the stamp changes only with what the page shows', () => {
  const { j } = project();
  const m = collect(j);
  assert.equal(stampOf(m), stampOf({ ...m, generated_at: '2030-01-01T00:00:00Z' }));
  assert.notEqual(stampOf(m), stampOf({ ...m, workflow: { ...m.workflow, next: { command: '/jairus:ship', reason: 'other' } } }));
  writeDashboard(j);
  const stamp = /"([0-9a-f]{16})"/.exec(fs.readFileSync(path.join(j, 'dashboard-stamp.js'), 'utf8'))[1];
  assert.match(fs.readFileSync(path.join(j, 'dashboard.html'), 'utf8'), new RegExp(`data-stamp="${stamp}"`));
});

test('--json prints the model and writes nothing new', () => {
  const { dir, j } = project();
  fs.rmSync(path.join(j, 'dashboard.html'));
  const r = bin('dashboard.mjs', dir, '--json');
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).product.project_name, 'jairus-desk');
  assert.ok(!fs.existsSync(path.join(j, 'dashboard.html')));
});

test('a broken state file never breaks the write it follows', () => {
  const { dir, j } = project();
  fs.writeFileSync(path.join(j, 'prelive.json'), '{ not json');
  assert.equal(bin('state.mjs', dir, '.jairus', 'journal', '--command', 'ship', '--event', 'still fine').status, 0);
  assert.match(fs.readFileSync(path.join(j, 'dashboard.html'), 'utf8'), /still fine/);
});

test('the home page walks a new developer through getting started and ticks each step itself', async () => {
  const { collectHome, recordDoctor, writeHome } = await import('../bin/lib/home.mjs');
  const { spell } = await import('../bin/lib/machine.mjs');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jairus-start-'));
  const none = () => false;
  const state = (id) => collectHome({ dir: home, claude: none }).start.find((x) => x.id === id);

  // nothing installed: install is next, with a copy button
  let m = collectHome({ dir: home, claude: none });
  assert.equal(m.next.step, 'install');
  let page = fs.readFileSync(writeHome({ dir: home, claude: none }), 'utf8');
  assert.match(page, /Get started/);
  assert.match(page, /<button class="copy" type="button" data-copy="npx jairus@latest init"/);
  assert.doesNotMatch(page, /data-remember|type="checkbox"/, 'no hidden browser state');

  // installed by hand in Claude Code (/plugin install, no install record): never told it is missing
  m = collectHome({ dir: home, claude: () => true });
  assert.equal(state('install').done, false);
  assert.equal(m.start[0].done, true);
  assert.match(m.start[0].what, /the Claude Code plugin/);
  assert.equal(m.next.step, 'doctor');

  // installed for Claude Code and Cursor: doctor is next, spelled for each tool
  fs.writeFileSync(path.join(home, 'install.json'), JSON.stringify({ version: '0', tools: ['claude', 'cursor'] }));
  m = collectHome({ dir: home, claude: none });
  assert.deepEqual(m.next.say.map((x) => x.say), ['/jairus:doctor', 'jairus-doctor']);
  assert.deepEqual(spell('init', ['codex']).map((x) => x.say), ['jairus-init'], 'only the tools set up');

  // a terminal run does not tick it; a failure inside the tool shows its fix; a clean run ticks it
  const checks = (level) => [{ level: 'pass', name: 'node', detail: 'v22', fix: '' }, { level, name: 'git', detail: 'git not found', fix: 'install git' }];
  recordDoctor({ mode: 'dev', via: 'terminal', checks: checks('pass'), dir: home });
  assert.equal(state('doctor').done, false);
  recordDoctor({ mode: 'dev', via: 'tool', checks: checks('fail'), dir: home });
  assert.equal(state('doctor').failed, true);
  assert.match(fs.readFileSync(path.join(home, 'index.html'), 'utf8'), /Fix: <code>install git<\/code>/, 'recording refreshes the page');
  recordDoctor({ mode: 'dev', via: 'tool', checks: checks('pass'), dir: home });
  assert.equal(state('doctor').done, true);
  assert.ok(state('doctor').at, 'the page says when doctor ran');

  // a doctor run inside a tool alone is evidence of an install
  const bare = fs.mkdtempSync(path.join(os.tmpdir(), 'jairus-bare-'));
  recordDoctor({ mode: 'dev', via: 'tool', checks: checks('pass'), dir: bare });
  assert.equal(collectHome({ dir: bare, claude: none }).next.step, 'product');

  // the accounts step never becomes "what happens next"; the page shows its real folder
  m = collectHome({ dir: home, claude: none });
  assert.equal(m.next.step, 'product');
  page = fs.readFileSync(writeHome({ dir: home, claude: none }), 'utf8');
  assert.match(page, /https:\/\/neon\.com/);
  assert.ok(page.includes(`<code>${home.split(path.sep).join('/')}/</code>`), 'Where things live names the real folder');
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(home, 'doctor.json'), 'utf8'))).sort(), ['at', 'failures', 'mode', 'next', 'passed', 'ready', 'tool', 'tools', 'via', 'warnings']);
});

test('doctor --via tool records its run for the home page; a partial scope records nothing; a broken page file never stops the report', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jairus-doc-'));
  const env = { ...process.env, JAIRUS_HOME: home };
  const run = (...a) => spawnSync(process.execPath, [path.join(root, 'bin', 'doctor.mjs'), '--mode', 'qa', ...a], { cwd: os.tmpdir(), encoding: 'utf8', env });
  run('--scope', 'plugin', '--via', 'tool');
  assert.ok(!fs.existsSync(path.join(home, 'doctor.json')));
  assert.equal(run('--via', 'nowhere').status, 2);
  run('--via', 'tool');
  assert.equal(JSON.parse(fs.readFileSync(path.join(home, 'doctor.json'), 'utf8')).via, 'tool');

  // a copy of the plugin with the page code missing: doctor still prints every check
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'jairus-broken-'));
  fs.cpSync(root, copy, { recursive: true, filter: (p) => !p.includes('node_modules') && !p.includes(`${path.sep}.git`) });
  fs.rmSync(path.join(copy, 'bin', 'lib', 'home.mjs'));
  const r = spawnSync(process.execPath, [path.join(copy, 'bin', 'doctor.mjs'), '--mode', 'dev', '--via', 'tool'], { cwd: os.tmpdir(), encoding: 'utf8', env });
  assert.match(r.stdout, /^(PASS|FAIL) node — /m, r.stderr);
  assert.doesNotMatch(r.stderr, /ERR_MODULE_NOT_FOUND/);
});

test('a product page keeps the onboarding for this machine: MCP servers, secret scan (where git keeps hooks), env files, a teammate joining', async () => {
  const { machineSetup } = await import('../bin/lib/dashboard.mjs');
  const { dir, j } = project();
  const ev = { installed: true, how: 'the install record', tools: ['claude', 'cursor'] };
  fs.mkdirSync(path.join(dir, 'apps', 'portal'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'apps', 'portal', '.env.example'), 'DATABASE_URL=\n');
  let s = machineSetup(dir, 'dev', ev);
  assert.deepEqual(s.servers, ['neon']);
  assert.deepEqual(s.steps.map((x) => [x.id, x.done]), [['tool', true], ['mcp', false], ['env', false]]);
  assert.deepEqual(s.accounts.map((a) => a.name), ['Neon'], 'DEV needs only Neon');
  assert.deepEqual(machineSetup(dir, 'qa', ev).accounts.map((a) => a.name), ['Neon', 'GitHub', 'Vercel', 'Stripe']);

  // the jairus command fixes the MCP files and rebuilds the page
  const fixed = spawnSync(process.execPath, [path.join(root, 'bin', 'jairus.mjs'), 'mcp', '--dir', dir, '--agent', 'claude,cursor'], { encoding: 'utf8' });
  assert.equal(fixed.status, 0, fixed.stdout + fixed.stderr);
  fs.writeFileSync(path.join(dir, 'apps', 'portal', '.env.local'), '');
  s = machineSetup(dir, 'dev', ev);
  assert.equal(s.todo, 0);
  assert.equal(machineSetup(dir, 'qa', ev).steps.find((x) => x.id === 'mcp').done, false, 'QA needs four servers');

  // an MCP file that cannot be read says so instead of "missing"
  fs.writeFileSync(path.join(dir, '.cursor', 'mcp.json'), '{ // a comment\n}');
  assert.match(machineSetup(dir, 'dev', ev).steps.find((x) => x.id === 'mcp').what, /not plain JSON/);
  fs.rmSync(path.join(dir, '.cursor', 'mcp.json'));

  // the secret scan where git keeps the hooks: core.hooksPath is followed
  assert.equal(spawnSync('git', ['init', '-q'], { cwd: dir }).status, 0);
  assert.equal(spawnSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: dir }).status, 0);
  assert.equal(machineSetup(dir, 'dev', ev).steps.find((x) => x.id === 'hooks').done, false);
  assert.equal(spawnSync(process.execPath, [path.join(root, 'bin', 'git-hooks.mjs'), '--dir', dir]).status, 0);
  assert.ok(fs.existsSync(path.join(dir, '.githooks', 'jairus-secret-scan.mjs')));
  assert.equal(machineSetup(dir, 'dev', ev).steps.find((x) => x.id === 'hooks').done, true, 'the page agrees with git-hooks');

  // no tool known: no assumption about Claude Code
  const blank = machineSetup(fs.mkdtempSync(path.join(os.tmpdir(), 'jairus-blank-')), 'dev', { installed: false, how: '', tools: [] });
  assert.match(blank.steps.find((x) => x.id === 'mcp').what, /No AI tool has its MCP file/);

  const page = fs.readFileSync(writeDashboard(j), 'utf8');
  assert.match(page, /Your machine for this product/);
  assert.match(page, /A teammate joining this product/);
  assert.doesNotMatch(page, /DATABASE_URL=/, 'names and presence only');
});

test('every card says who has it and the single next move, from the journal; no command outside this build is offered', async () => {
  const { HANDOFF, handoffOf, phasesFor } = await import('../bin/lib/lifecycle.mjs');
  const { STAGES } = await import('../bin/lib/jairus.mjs');
  assert.deepEqual(Object.keys(HANDOFF), STAGES, 'one hand-off per stage, in order');
  const phase1 = new Set(['doctor', 'init', 'board', 'ship', 'help', 'dashboard']);
  const all = new Set([...phase1, 'extend', 'design', 'develop', 'review', 'deploy']);
  const card = (stage, extra = {}) => ({ stage, type: 'feature', ready: true, waiting_on: [], ...extra });
  assert.deepEqual(handoffOf(card('Backlog', { type: 'bootstrap' }), { have: phase1 }), { who: 'you', command: 'ship', available: true, text: 'run ship' });
  assert.deepEqual(handoffOf(card('Backlog'), { have: phase1 }), { who: 'you', command: 'design', available: false, text: 'next: design, planned, not in this build yet' });
  assert.equal(handoffOf(card('Design'), { have: phase1 }).available, false, 'no command, nothing is "in" it');
  assert.equal(handoffOf(card('Backlog', { ready: false, waiting_on: ['tickets'] }), { have: phase1 }).text, 'waits on tickets');
  // with the build commands built: in a command until the journal says it stopped
  assert.equal(handoffOf(card('Design'), { have: all }).who, 'command');
  assert.match(handoffOf(card('Design'), { have: all }).text, /in design: .*it stops at Gate 3 for your yes/);
  const stopped = handoffOf(card('Design'), { have: all, last: { event: 'Gate 3 declined' } });
  assert.equal(stopped.who, 'you');
  assert.match(stopped.text, /stopped \(Gate 3 declined\): run design again/);
  assert.match(handoffOf(card('Review Passed'), { have: all, mode: 'dev' }).text, /publishes the project when you choose \(Gate P\)/);
  assert.match(handoffOf(card('Review Passed'), { have: all, mode: 'qa' }).text, /next deploy/);
  assert.equal(handoffOf(card('Done'), { have: all }).who, 'done');
  assert.equal(handoffOf(card('Review', { type: 'starter-gap' }), { have: all }).who, 'starter');
  for (const h of Object.values(HANDOFF)) assert.doesNotMatch(JSON.stringify(h), /\/jairus:/, 'bare command names only');
  const phases = phasesFor({ current: 'build' });
  assert.deepEqual(phases.map((p) => p.state), ['done', 'current', 'upcoming']);
  for (const p of phases) for (const x of p.steps) assert.equal(x.available, fs.existsSync(path.join(root, 'skills', x.command, 'SKILL.md')), x.command);
});

test('the product page answers what to do now as each tool spells it, and the home page explains the lifecycle', () => {
  const { dir, j } = project();
  fs.writeFileSync(path.join(process.env.JAIRUS_HOME, 'install.json'), JSON.stringify({ version: '0', tools: ['cursor'] }));
  const f = path.join(j, 'product-backlog.json');
  const b = JSON.parse(fs.readFileSync(f, 'utf8'));
  b.cards.bootstrap.stage = 'Done'; b.cards.environment.stage = 'Done'; b.cards.tickets.stage = 'Design';
  fs.writeFileSync(f, JSON.stringify(b));
  assert.equal(bin('state.mjs', dir, '.jairus', 'next', '--command', '/jairus:ship', '--reason', 'then /jairus:help').status, 0);
  const page = fs.readFileSync(writeDashboard(j), 'utf8');
  assert.match(page, /What to do now/);
  assert.match(page, /data-copy="jairus-ship"/, 'spelled for Cursor');
  assert.match(page, /then jairus-help/);
  assert.doesNotMatch(page, /\/jairus:/, 'no Claude spelling for a Cursor-only machine');
  assert.match(page, /Phase: Build/);
  assert.match(page, /<span>You<\/span>next: jairus-design, planned, not in this build yet/);
  assert.doesNotMatch(page, /at work/);
  assert.doesNotMatch(page, /How the work moves|What do the stages mean/, 'the lifecycle reference lives on the home page');
  assert.equal(bin('dashboard.mjs', dir, '--home').status, 0);
  const home = fs.readFileSync(path.join(process.env.JAIRUS_HOME, 'index.html'), 'utf8');
  assert.match(home, /How jairus works/);
  assert.match(home, /Every stage a card passes/);
  assert.match(home, /the command stops at every 🚦 gate until you say yes/);
  assert.match(home, /Where things live/);
  fs.rmSync(path.join(process.env.JAIRUS_HOME, 'install.json'));
});

test('the product page: one place for what waits on you, a guide back on track, and how to run the apps', () => {
  const { dir, j } = project();
  fs.mkdirSync(path.join(dir, 'apps', 'cli'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'apps', 'cli', '.env.example'), ['# ── Origins ──────────', 'PORTAL_URL=http://localhost:3001', 'ADMIN_URL=http://localhost:3002', '# ── First admin ──────────', 'ADMIN_EMAIL=', 'ADMIN_INITIAL_PASSWORD=', ''].join('\n'));
  assert.equal(bin('state.mjs', dir, '.jairus', 'next', '--command', '/jairus:ship', '--reason', 'environment card', '--blocker', 'core fix pending').status, 0);
  assert.equal(bin('prelive.mjs', dir, '.jairus/prelive.json', 'add', 'cli · Neon management: SERVICE_API_KEY', '--before', 'develop').status, 0);
  assert.equal(bin('prelive.mjs', dir, '.jairus/prelive.json', 'add', 'portal · Billing: STRIPE_SECRET_KEY', '--before', 'qa').status, 0);
  assert.equal(bin('prelive.mjs', dir, '.jairus/prelive.json', 'add', 'old hand-made item', '--before', 'develop').status, 0);
  assert.equal(bin('prelive.mjs', dir, '.jairus/prelive.json', 'ack', 'P3', 'superseded').status, 0);
  assert.equal(bin('backlog.mjs', dir, '.jairus/product-backlog.json', 'gap', 'verify-rls throws on app.user_account', '--evidence', 'db:setup').status, 0);
  let page = fs.readFileSync(writeDashboard(j), 'utf8');
  assert.equal(page.match(/core fix pending/g).length, 1, 'a blocker appears once');
  assert.match(page, /Put in the env file yourself:<\/strong> cli · Neon management: SERVICE_API_KEY/);
  assert.match(page, /1 more to supply later<\/a>, before qa/);
  assert.match(page, /1 done or set aside/, 'closed pre-live items are folded away');
  assert.match(page, /Lost\? Get back on track/);
  for (const c of ['help', 'doctor', 'dashboard']) assert.match(page, new RegExp(`data-copy="/jairus:${c}"`), c);
  assert.match(page, /Run the apps <span class="tag open">not yet/);
  assert.doesNotMatch(page, /localhost:3001/, 'no addresses before the environment card is done');
  assert.match(page, /verify-rls throws on app\.user_account/, 'a gap card keeps its readable title');
  const f = path.join(j, 'product-backlog.json');
  const b = JSON.parse(fs.readFileSync(f, 'utf8'));
  b.cards.environment.stage = 'Done';
  fs.writeFileSync(f, JSON.stringify(b));
  page = fs.readFileSync(writeDashboard(j), 'utf8');
  assert.match(page, /Run the apps <span class="tag done">ready/);
  assert.match(page, /href="http:\/\/localhost:3002"/);
  assert.match(page, /sign in with <code>ADMIN_EMAIL<\/code> and <code>ADMIN_INITIAL_PASSWORD<\/code>; open <code>apps\/cli\/\.env\.local<\/code>/);
  assert.match(page, /<strong>Portal<\/strong> <a href="http:\/\/localhost:3001"/);
  assert.doesNotMatch(page, /class="lane/, 'the board is rows, not lanes');
});
