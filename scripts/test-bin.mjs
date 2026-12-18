#!/usr/bin/env node
// Tests for the plugin's deterministic scripts in bin/ (dependency-free; Node >= 20).
//   node scripts/test-bin.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { STAGES, addGap, addUpgrade, checkBacklog, checkIntent, fillBacklog, makeBacklog, moveCard, nextCard, parseIntent, parseYaml, placeholderBacklog, unblockedCards } from '../bin/lib/jairus.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bin = (name, ...args) => spawnSync(process.execPath, [path.join(root, 'bin', name), ...args], { encoding: 'utf8' });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'jairus-test-'));

const INTENT = (features) => `---
schema_version: "3.0"
project_name: jairus-notes          # a comment
display_name: "Jairus Notes"
one_liner: Notes for teams
status: draft
mode: dev
backend: neon
features:
${features}
---

# Product Intent
`;
const F = (name, extra = '') => `  - name: ${name}
    display_name: ${name}
    description: "Does ${name}."
    out_of_scope: [nothing else]
    type: feature
    plugin: notes
    plan: all
    depends_on: []
${extra}`;

test('parseYaml handles maps, lists, flow lists, quotes and comments', () => {
  const y = parseYaml('a: 1  # c\nb: "x # not a comment"\nc: [p, "q, r"]\nd:\n  - e: 1\n    f: [ ]\n  - g\n');
  assert.deepEqual(y, { a: '1', b: 'x # not a comment', c: ['p', 'q, r'], d: [{ e: '1', f: [] }, 'g'] });
});

// moves a card forward one stage at a time, as the build commands will
const walk = (b, name, stage) => { while (b.cards[name].stage !== stage) moveCard(b, name, STAGES[STAGES.indexOf(b.cards[name].stage) + 1]); };

test('a valid intent passes the final check and yields cards', () => {
  const intent = parseIntent(INTENT(`${F('notes')}${F('sharing').replace('depends_on: []', 'depends_on: [notes]')}`));
  assert.deepEqual(checkIntent(intent, { final: true }), []);
  const b = makeBacklog(intent, '2026-01-01T00:00:00Z');
  assert.deepEqual(b.order, ['bootstrap', 'environment', 'branding', 'notes', 'sharing'], 'reserved cards first, then the features in dependency order');
  assert.equal(b.status, 'approved');
  assert.equal(b.cards.sharing.plugin, 'notes');
  assert.deepEqual(b.cards.notes.depends_on, ['bootstrap', 'branding']);
  assert.deepEqual(b.cards.environment.depends_on, ['bootstrap']);
  assert.deepEqual(checkBacklog(b), []);
  assert.deepEqual(unblockedCards(b), ['bootstrap'], 'only the bootstrap card is unblocked at first');
  moveCard(b, 'bootstrap', 'Done');
  assert.deepEqual(unblockedCards(b), ['environment', 'branding']);
  assert.equal(nextCard(b), 'environment');
  walk(b, 'branding', 'Review Passed');
  assert.deepEqual(unblockedCards(b), ['environment', 'notes']);
  assert.throws(() => moveCard(b, 'notes', 'Review'), /not the next stage/);
  assert.throws(() => moveCard(b, 'notes', 'Done'), /not the next stage/);
  const skipped = structuredClone(b);
  skipped.cards.notes.depends_on = [];
  assert.ok(checkBacklog(skipped).some((e) => e.includes('bootstrap and branding')));
  delete skipped.cards.bootstrap;
  assert.ok(checkBacklog(skipped).some((e) => e.includes('no bootstrap card')));
  for (const name of ['bootstrap', 'environment', 'branding', 'upgrade-x', 'gap-y']) assert.ok(checkIntent(parseIntent(INTENT(F(name)))).some((e) => e.includes('reserved')), name);
});

test('the placeholder holds only the reserved cards, board fills it, and a rerun adds only what is missing', () => {
  const p = placeholderBacklog('2026-01-01T00:00:00Z');
  assert.equal(p.status, 'placeholder');
  assert.deepEqual(Object.keys(p.cards), ['bootstrap', 'environment', 'branding']);
  assert.deepEqual(checkBacklog(p), []);
  assert.deepEqual(unblockedCards(p), ['bootstrap']);
  p.cards.stray = structuredClone(p.cards.bootstrap);
  p.cards.stray.type = 'feature';
  p.cards.stray.plugin = 'x';
  assert.ok(checkBacklog(p).some((e) => e.includes('placeholder')));
  const intent = parseIntent(INTENT(F('notes')));
  const filled = fillBacklog(placeholderBacklog('2026-01-01T00:00:00Z'), intent, '2026-01-02T00:00:00Z');
  moveCard(filled, 'bootstrap', 'Done', '2026-01-03T00:00:00Z');
  const more = fillBacklog(filled, parseIntent(INTENT(`${F('notes')}${F('extra')}`)), '2026-01-04T00:00:00Z');
  assert.deepEqual(more.order.slice(-2), ['notes', 'extra']);
  assert.equal(more.cards.bootstrap.stage, 'Done', 'existing cards are never changed');
  assert.equal(more.cards.notes.history.length, 1);
});

test('upgrade and starter-gap cards: an upgrade waits for work in progress, a gap never leaves Backlog', () => {
  const b = makeBacklog(parseIntent(INTENT(F('notes'))), '2026-01-01T00:00:00Z');
  moveCard(b, 'bootstrap', 'Done');
  walk(b, 'branding', 'Review Passed');
  addUpgrade(b, 'v1.4.0');
  assert.ok(b.cards['upgrade-v1-4-0']);
  assert.ok(unblockedCards(b).includes('upgrade-v1-4-0'));
  moveCard(b, 'notes', 'Design');
  assert.ok(!unblockedCards(b).includes('upgrade-v1-4-0'), 'no upgrade while a card is in progress');
  addGap(b, 'Portal lint fails on a test file', 'pnpm gate:core portal#lint');
  assert.ok(b.cards['gap-portal-lint-fails-on-a-test-file']);
  assert.throws(() => moveCard(b, 'gap-portal-lint-fails-on-a-test-file', 'Design'), /never leaves Backlog/);
  assert.deepEqual(checkBacklog(b), []);
  assert.equal(checkBacklog({ ...b, order: ['notes'] }).filter((e) => e.includes('order')).length, 1);
});

test('backlog problems are reported', () => {
  const b = { schema_version: 1, cards: { a: { stage: 'Nope', type: 'feature', plugin: 'x', depends_on: ['z'], history: [{ stage: 'Backlog' }] } } };
  const errs = checkBacklog(b);
  assert.ok(errs.some((e) => e.includes('unknown stage')));
  assert.ok(errs.some((e) => e.includes('"z"')));
  assert.ok(errs.some((e) => e.includes('does not match')));
  assert.ok(errs.some((e) => e.includes('no bootstrap card')));
});

test('CLI: check-intent, make-backlog (placeholder, then fill), validate-backlog, backlog', () => {
  const dir = tmp();
  const intentFile = path.join(dir, 'INTENT.md');
  fs.writeFileSync(intentFile, INTENT(F('notes')));
  assert.equal(bin('check-intent.mjs', intentFile, '--final').status, 0);
  const out = path.join(dir, 'product-backlog.json');
  assert.equal(bin('make-backlog.mjs', '--placeholder', '--out', out).status, 0);
  assert.equal(bin('make-backlog.mjs', '--placeholder', '--out', out).status, 1, 'never replaces an existing backlog');
  assert.match(bin('validate-backlog.mjs', out, '--unblocked').stdout, /OK 3 cards \(placeholder\)/);
  const dry = bin('make-backlog.mjs', intentFile, '--out', out, '--dry-run');
  assert.equal(dry.status, 0, dry.stdout);
  assert.equal(JSON.parse(fs.readFileSync(out, 'utf8')).status, 'placeholder', 'a dry run writes nothing');
  const made = bin('make-backlog.mjs', intentFile, '--out', out);
  assert.equal(made.status, 0, made.stdout);
  assert.match(made.stdout, /notes/);
  const v = bin('validate-backlog.mjs', out, '--unblocked');
  assert.equal(v.status, 0);
  assert.match(v.stdout, /UNBLOCKED bootstrap/);
  assert.ok(!/UNBLOCKED notes/.test(v.stdout));
  assert.match(bin('backlog.mjs', out, 'next').stdout, /NEXT bootstrap/);
  assert.equal(bin('backlog.mjs', out, 'move', 'notes', 'Done').status, 1);
  assert.equal(bin('backlog.mjs', out, 'move', 'bootstrap', 'Done').status, 0);
  assert.match(bin('backlog.mjs', out, 'next').stdout, /NEXT environment/);
  assert.equal(bin('backlog.mjs', out, 'gap', 'Lint fails', '--evidence', 'gate:core').status, 0);
  assert.equal(bin('backlog.mjs', out, 'upgrade', 'main').status, 0);
  assert.equal(bin('validate-backlog.mjs', out).status, 0);
  fs.writeFileSync(intentFile, INTENT(F('a').replace('out_of_scope: [nothing else]', 'out_of_scope: []')));
  assert.equal(bin('check-intent.mjs', intentFile, '--final').status, 1);
  assert.equal(bin('make-backlog.mjs', intentFile, '--out', path.join(dir, 'x.json')).status, 1); // refuses a non-final intent
});

test('intent problems are reported', () => {
  const cyc = parseIntent(INTENT(`${F('a').replace('depends_on: []', 'depends_on: [b]')}${F('b').replace('depends_on: []', 'depends_on: [a]')}`));
  assert.ok(checkIntent(cyc).some((e) => e.includes('cycle')));
  const reserved = parseIntent(INTENT(F('a').replace('plugin: notes', 'plugin: billing')));
  assert.ok(checkIntent(reserved).some((e) => e.includes('core namespace')));
  const noScope = parseIntent(INTENT(F('a').replace('out_of_scope: [nothing else]', 'out_of_scope: []')));
  assert.deepEqual(checkIntent(noScope), []); // a draft is structural only
  assert.ok(checkIntent(noScope, { final: true }).some((e) => e.includes('out_of_scope')));
  const missingDep = parseIntent(INTENT(F('a').replace('depends_on: []', 'depends_on: [ghost]')));
  assert.ok(checkIntent(missingDep).some((e) => e.includes('ghost')));
  const config = parseIntent(INTENT(F('plans').replace('type: feature', 'type: config')));
  assert.ok(checkIntent(config).some((e) => e.includes('no plugin')));
});

test('CLI: copy-starter copies tracked + untracked files, skips ignored files, writes jairus.json, reports sha and dirty', () => {
  const dir = tmp();
  const starter = path.join(dir, 'jairus-starter');
  const sh = (cwd, ...a) => spawnSync('git', a, { cwd, encoding: 'utf8' });
  fs.mkdirSync(path.join(starter, 'apps', 'portal'), { recursive: true });
  fs.mkdirSync(path.join(starter, 'node_modules', 'x'), { recursive: true });
  fs.writeFileSync(path.join(starter, 'package.json'), JSON.stringify({ name: 'jairus-starter', devDependencies: { '@hey-jairus/config': '1.2.0' } }));
  fs.writeFileSync(path.join(starter, '.gitignore'), 'node_modules\n.env.local\n');
  fs.writeFileSync(path.join(starter, 'apps', 'portal', 'package.json'), JSON.stringify({ name: 'portal', dependencies: { '@hey-jairus/domain': '1.2.0', '@product/branding': 'workspace:*' } }));
  fs.writeFileSync(path.join(starter, 'apps', 'portal', 'a.ts'), 'a');
  fs.writeFileSync(path.join(starter, 'gone.txt'), 'g');
  fs.writeFileSync(path.join(starter, 'LICENSE'), 'MIT'); // the template's licence: never copied
  fs.writeFileSync(path.join(starter, 'node_modules', 'x', 'i.js'), 'i');
  sh(starter, 'init', '-q');
  sh(starter, 'add', '-A');
  sh(starter, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init');
  fs.rmSync(path.join(starter, 'gone.txt')); // tracked, deleted in the tree
  fs.writeFileSync(path.join(starter, 'untracked.txt'), 'u');
  fs.writeFileSync(path.join(starter, '.env.local'), 'SECRET=1'); // ignored: never copied

  const dest = path.join(dir, 'product');
  const r = bin('copy-starter.mjs', '--starter', starter, '--dest', dest);
  assert.equal(r.status, 0, r.stderr);
  const info = JSON.parse(r.stdout);
  assert.equal(info.source, 'local');
  assert.equal(info.dirty, true);
  assert.match(info.sha, /^[0-9a-f]{40}$/);
  const has = (f) => fs.existsSync(path.join(dest, ...f.split('/')));
  assert.ok(has('package.json') && has('apps/portal/a.ts') && has('untracked.txt'));
  assert.ok(!has('node_modules/x/i.js') && !has('gone.txt') && !has('.env.local') && !has('LICENSE'));
  assert.ok(has('.git'));
  assert.equal(info.core, '1.2.0');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dest, 'jairus.json'), 'utf8')), { version: '1.2.0' });
  assert.equal(sh(dest, 'symbolic-ref', '--short', 'HEAD').stdout.trim(), 'main');
  assert.equal(bin('copy-starter.mjs', '--starter', starter, '--dest', dest).status, 1); // non-empty destination
  fs.writeFileSync(path.join(starter, 'apps', 'portal', 'package.json'), JSON.stringify({ name: 'portal', dependencies: { '@hey-jairus/domain': '1.3.0' } }));
  const split = bin('copy-starter.mjs', '--starter', starter, '--dest', path.join(dir, 'p3'));
  assert.equal(split.status, 1); // the core on two versions
  assert.match(split.stderr, /several versions/);
  fs.writeFileSync(path.join(starter, 'package.json'), JSON.stringify({ name: 'other' }));
  assert.equal(bin('copy-starter.mjs', '--starter', starter, '--dest', path.join(dir, 'p2')).status, 1); // not a starter
});

test('CLI: copy-starter in place keeps the seed files and refuses foreign content', () => {
  const dir = tmp();
  const starter = path.join(dir, 'jairus-starter');
  const sh = (cwd, ...a) => spawnSync('git', a, { cwd, encoding: 'utf8' });
  fs.mkdirSync(starter, { recursive: true });
  fs.writeFileSync(path.join(starter, 'package.json'), JSON.stringify({ name: 'jairus-starter', devDependencies: { '@hey-jairus/config': '1.2.0' } }));
  fs.writeFileSync(path.join(starter, 'README.md'), 'starter readme');
  sh(starter, 'init', '-q'); sh(starter, 'add', '-A');
  sh(starter, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init');

  const ws = path.join(dir, 'workspace');
  fs.mkdirSync(path.join(ws, '.jairus'), { recursive: true });
  fs.writeFileSync(path.join(ws, '.jairus', 'INTENT.md'), 'seed');
  fs.writeFileSync(path.join(ws, '.jairus', 'jairus.json'), '{}');
  fs.writeFileSync(path.join(ws, 'README.md'), 'mine');
  const keep = '.jairus,.mcp.json,README.md';
  const r = bin('copy-starter.mjs', '--starter', starter, '--dest', ws, '--keep', keep);
  assert.equal(r.status, 0, r.stderr);
  const info = JSON.parse(r.stdout);
  assert.deepEqual(info.skipped, ['README.md']);
  assert.equal(fs.readFileSync(path.join(ws, 'README.md'), 'utf8'), 'mine');
  assert.equal(fs.readFileSync(path.join(ws, '.jairus', 'INTENT.md'), 'utf8'), 'seed');
  assert.ok(fs.existsSync(path.join(ws, 'package.json')) && fs.existsSync(path.join(ws, '.git')));

  const busy = path.join(dir, 'busy');
  fs.mkdirSync(busy);
  fs.writeFileSync(path.join(busy, 'something.txt'), 'x');
  assert.equal(bin('copy-starter.mjs', '--starter', starter, '--dest', busy, '--keep', keep).status, 1);
});

import './test-doctor.mjs';
import './test-health.mjs';
import './test-requirements.mjs';
import './test-state.mjs';
import { mkdtempSync as isolatedTmp } from 'node:fs';
import { tmpdir as isolatedRoot } from 'node:os';
// keep every page and project list the tests generate off the real ~/.jairus
process.env.JAIRUS_HOME = isolatedTmp(`${isolatedRoot()}/jairus-home-`);
process.env.CLAUDE_CONFIG_DIR ??= isolatedTmp(`${isolatedRoot()}/jairus-claude-`); // no real Claude Code plugin record

test('CLI: team-settings — DEV writes the permissions without a marketplace entry and records one pre-live item; QA adds the entry', () => {
  const dir = tmp();
  const home = tmp();
  const env = { ...process.env, HOME: home, USERPROFILE: home, JAIRUS_PLUGIN_REPO: '' };
  const run = (...a) => spawnSync(process.execPath, [path.join(root, 'bin', 'team-settings.mjs'), ...a], { encoding: 'utf8', cwd: dir, env });
  fs.mkdirSync(path.join(dir, '.jairus'));
  fs.writeFileSync(path.join(dir, '.jairus', 'prelive.json'), `${JSON.stringify({ schema: 1, items: [] })}\n`);
  const read = () => JSON.parse(fs.readFileSync(path.join(dir, '.claude', 'settings.json'), 'utf8'));
  const prelive = () => JSON.parse(fs.readFileSync(path.join(dir, '.jairus', 'prelive.json'), 'utf8')).items;

  let r = run('--mode', 'dev');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  let s = read();
  assert.equal(s.extraKnownMarketplaces, undefined);
  assert.equal(s._comment, undefined);
  assert.ok(s.permissions.deny.includes('Read(**/.env.local)'));
  assert.equal(prelive().length, 1);
  assert.deepEqual([prelive()[0].kind, prelive()[0].before], ['decision', 'qa']);
  run('--mode', 'dev');
  assert.equal(prelive().length, 1, 'a rerun adds no second item');

  r = run('--mode', 'qa', '--repo', 'C:\\Sandbox\\jairus-plugin');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /local path/);

  // Claude Code's record of a local-folder marketplace resolves through that folder's git origin.
  const checkout = tmp();
  spawnSync('git', ['init', '-q', checkout]);
  spawnSync('git', ['-C', checkout, 'remote', 'add', 'origin', 'https://github.com/example/jairus-plugin.git']);
  fs.mkdirSync(path.join(home, '.claude', 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(home, '.claude', 'plugins', 'known_marketplaces.json'), JSON.stringify({ 'jairus-plugin': { source: { source: 'directory', path: checkout } } }));
  s.permissions.allow.push('Bash(make *)');
  fs.writeFileSync(path.join(dir, '.claude', 'settings.json'), JSON.stringify(s));
  r = run('--mode', 'qa');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  s = read();
  assert.equal(s.extraKnownMarketplaces['jairus-plugin'].source.url, 'https://github.com/example/jairus-plugin.git');
  assert.ok(s.permissions.allow.includes('Bash(make *)'), 'an existing file keeps its other keys');

  // A GitHub marketplace record is used as is, in a fresh product.
  fs.writeFileSync(path.join(home, '.claude', 'plugins', 'known_marketplaces.json'), JSON.stringify({ 'jairus-plugin': { source: { source: 'github', repo: 'example/jairus-plugin' } } }));
  fs.rmSync(path.join(dir, '.claude'), { recursive: true });
  r = run('--mode', 'qa');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(read().extraKnownMarketplaces['jairus-plugin'].source.url, 'https://github.com/example/jairus-plugin.git');
  assert.equal(run('--mode', 'prod').status, 2);
});

test('CLI: env-defer — creates missing env files, DEV Stripe placeholders, one pre-live item per required section, closes them on a re-run', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'p' }));
  const example = (app, text) => { fs.mkdirSync(path.join(dir, 'apps', app), { recursive: true }); fs.writeFileSync(path.join(dir, 'apps', app, '.env.example'), text); };
  example('portal', [
    '# ── Database ─────────────', 'DATABASE_URL=',
    '# ── Billing (Stripe; a sandbox outside production) ─────────────', 'STRIPE_SECRET_KEY=', 'STRIPE_WEBHOOK_SECRET=', 'STRIPE_PRICE_PRO=',
    '# ── Email (Resend; optional locally) ─────────────', 'RESEND_API_KEY=', '',
  ].join('\n'));
  fs.mkdirSync(path.join(dir, '.jairus'));
  fs.mkdirSync(path.join(dir, 'apps', 'cli'));
  fs.writeFileSync(path.join(dir, 'apps', 'cli', '.env.example'), '# ── Target ─────────────\nTARGET_ENV=development\n');
  fs.writeFileSync(path.join(dir, 'apps', 'cli', '.env.local'), 'TARGET_ENV=development\nKEEP=1\n');
  const run = () => spawnSync(process.execPath, [path.join(root, 'bin', 'env-defer.mjs'), dir, '--mode', 'dev'], { encoding: 'utf8' });
  const items = () => JSON.parse(fs.readFileSync(path.join(dir, '.jairus', 'prelive.json'), 'utf8')).items;
  const env = () => fs.readFileSync(path.join(dir, 'apps', 'portal', '.env.local'), 'utf8');

  let r = run();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(fs.readFileSync(path.join(dir, 'apps', 'cli', '.env.local'), 'utf8'), /KEEP=1/, 'an existing env file is never overwritten');
  assert.match(env(), /^STRIPE_SECRET_KEY=sk_test_/m);
  assert.match(env(), /^STRIPE_WEBHOOK_SECRET=whsec_/m);
  assert.match(env(), /^STRIPE_PRICE_PRO=price_/m);
  assert.match(env(), /^RESEND_API_KEY=$/m, 'an optional section is left alone');
  const open = items().filter((i) => i.status === 'open');
  assert.deepEqual(open.map((i) => [i.what.split(':')[0], i.before]), [['portal · Database', 'develop'], ['portal · Billing (Stripe; a sandbox outside production)', 'qa']]);

  // The human places the database URL and the Stripe key; a re-run closes or narrows the items and adds none.
  fs.writeFileSync(path.join(dir, 'apps', 'portal', '.env.local'), env().replace(/^DATABASE_URL=$/m, 'DATABASE_URL=postgres://x').replace(/^STRIPE_SECRET_KEY=.*$/m, 'STRIPE_SECRET_KEY=sk_test_real'));
  r = run();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(items().length, 2);
  assert.equal(items()[0].status, 'done');
  assert.match(items()[1].what, /STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_PRO$/);
  assert.ok(!r.stdout.includes('postgres://x') && !r.stdout.includes('sk_test_real'), 'no value is printed');
});
