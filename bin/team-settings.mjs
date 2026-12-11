#!/usr/bin/env node
// The product's Claude Code team settings (.claude/settings.json), from templates/settings.json.
//   node team-settings.mjs --mode dev|qa [--repo <git url>] [--dest <file>] [--prelive <file>]
// dev: writes the file when missing, without the marketplace entry (a local copy has no teammates), and records one
//      pre-live item (before qa) in --prelive (default .jairus/prelive.json) when that file exists. Asks nothing.
// qa : writes the file when missing, or adds the marketplace entry to an existing one; every other key is kept. The
//      URL: --repo, else env JAIRUS_PLUGIN_REPO, else Claude Code's own record of the jairus marketplace (a GitHub or
//      git source as is; a local folder through its git origin), else this plugin checkout's git origin.
// A local path is refused: teammates cannot reach it. Exit 0 ok · 1 no URL found (ask the human, re-run with --repo)
// or a refused URL · 2 misused.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { add, load, save } from './lib/prelive.mjs';
import { refresh } from './lib/pages.mjs';

const MARKETPLACE = 'jairus-plugin';
const PRELIVE_WHAT = 'Team settings: the jairus plugin marketplace URL in .claude/settings.json (run bin/team-settings.mjs --mode qa once the product has a shared repo)';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const mode = opt('--mode');
const dest = opt('--dest') ?? path.join('.claude', 'settings.json');
const preliveFile = opt('--prelive') ?? path.join('.jairus', 'prelive.json');
if (!['dev', 'qa'].includes(mode)) { console.error('usage: team-settings.mjs --mode dev|qa [--repo <git url>] [--dest <file>] [--prelive <file>]'); process.exit(2); }

const gitOrigin = (dir) => {
  const r = spawnSync('git', ['-C', dir, 'remote', 'get-url', 'origin'], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() || undefined : undefined;
};
const shareable = (url) => /^(https:\/\/|ssh:\/\/|git@)/.test(url ?? '');

function resolveRepo() {
  if (opt('--repo')) return { url: opt('--repo'), from: '--repo' };
  if (process.env.JAIRUS_PLUGIN_REPO) return { url: process.env.JAIRUS_PLUGIN_REPO, from: 'JAIRUS_PLUGIN_REPO' };
  try {
    const known = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.claude', 'plugins', 'known_marketplaces.json'), 'utf8'));
    const src = known[MARKETPLACE]?.source;
    const url = src?.source === 'github' ? `https://github.com/${src.repo}.git`
      : src?.source === 'git' || src?.source === 'url' ? src.url
        : src?.source === 'directory' ? gitOrigin(src.path) : undefined;
    if (url) return { url, from: `the installed ${MARKETPLACE} marketplace` };
  } catch { /* no Claude Code record */ }
  const own = gitOrigin(root);
  return own ? { url: own, from: 'this plugin checkout' } : undefined;
}

const template = JSON.parse(fs.readFileSync(path.join(root, 'templates', 'settings.json'), 'utf8'));
delete template._comment;
const exists = fs.existsSync(dest);
const settings = exists ? JSON.parse(fs.readFileSync(dest, 'utf8')) : template;
const write = () => { fs.mkdirSync(path.dirname(path.resolve(dest)), { recursive: true }); fs.writeFileSync(dest, `${JSON.stringify(settings, null, 2)}\n`); };

if (mode === 'dev') {
  if (!exists) { delete settings.extraKnownMarketplaces; write(); }
  console.log(`OK ${dest} ${exists ? 'kept' : 'written'} (dev: no marketplace entry)`);
  if (fs.existsSync(preliveFile)) {
    const doc = load(preliveFile);
    if (!doc.items.some((i) => i.what === PRELIVE_WHAT)) {
      const item = add(doc, { what: PRELIVE_WHAT, kind: 'decision', before: 'qa' });
      save(preliveFile, doc);
      refresh(path.dirname(path.resolve(preliveFile)));
      console.log(`pre-live ${item.id} added`);
    }
  }
  process.exit(0);
}

const current = settings.extraKnownMarketplaces?.[MARKETPLACE]?.source?.url;
if (exists && shareable(current)) { console.log(`OK ${dest} kept (marketplace ${current})`); process.exit(0); }
const repo = resolveRepo();
if (!repo) { console.log('FAIL no jairus plugin repository URL found: ask the human for the git URL, then re-run with --repo <url>'); process.exit(1); }
if (!shareable(repo.url)) { console.log(`FAIL ${repo.from} gives a local path, not a git URL teammates can reach: ask the human, then re-run with --repo <url>`); process.exit(1); }
settings.extraKnownMarketplaces = { ...(settings.extraKnownMarketplaces ?? {}), [MARKETPLACE]: { source: { source: 'git', url: repo.url } } };
settings.enabledPlugins = { ...(settings.enabledPlugins ?? {}), [`jairus@${MARKETPLACE}`]: true };
write();
console.log(`OK ${dest} ${exists ? 'updated' : 'written'} (marketplace ${repo.url}, from ${repo.from})`);
