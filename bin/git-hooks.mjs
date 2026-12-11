#!/usr/bin/env node
// Installs the jairus secret scan as the product's git pre-commit and pre-push hooks, so every commit and push is
// scanned whichever AI tool (or terminal) makes it. The scanner is copied next to the hooks (jairus-secret-scan.mjs),
// so the hooks keep working when the plugin moves or updates; re-run to refresh it. A hook jairus did not write is
// never overwritten: the line to add to it is printed instead. The hooks live in .git/, so each clone runs this once
// (the bootstrap card does it; doctor reports when it is missing).
//   node git-hooks.mjs [--dir <repo>] [--check]
// --check changes nothing and exits 1 when a hook is missing or out of date. Exit 0 ok · 1 not installed · 2 misused.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOOKS, SCANNER, hooksStatus } from './lib/machine.mjs';

export const MARK = '# jairus secret scan';
export { HOOKS, SCANNER };
const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
if (args.some((a, i) => a.startsWith('--') && !['--dir', '--check'].includes(a) && args[i - 1] !== '--dir')) { console.error('usage: git-hooks.mjs [--dir <repo>] [--check]'); process.exit(2); }
const dir = path.resolve(opt('--dir') ?? '.');

const r = spawnSync('git', ['rev-parse', '--git-path', 'hooks'], { cwd: dir, encoding: 'utf8', windowsHide: true });
if (r.status !== 0) { console.log(`FAIL ${dir} is not a git repository`); process.exit(1); }
const hooksDir = path.resolve(dir, r.stdout.trim());

const hookText = (name) => `#!/bin/sh\n${MARK}: written by jairus (bin/git-hooks.mjs). It blocks a ${name === 'pre-commit' ? 'commit' : 'push'} that holds a likely secret.\ncommand -v node >/dev/null 2>&1 || exit 0\nexec node "$(dirname "$0")/${SCANNER}" ${name}\n`;
const scanner = fs.readFileSync(path.join(kit, 'scripts', 'secret-scan.mjs'), 'utf8');
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };

if (args.includes('--check')) {
  const { problems } = hooksStatus(dir, kit);
  for (const p of problems) console.log(`FAIL ${p}`);
  if (!problems.length) console.log('OK the secret scan runs on every commit and push');
  process.exit(problems.length ? 1 : 0);
}

fs.mkdirSync(hooksDir, { recursive: true });
fs.writeFileSync(path.join(hooksDir, SCANNER), scanner);
let warned = false;
for (const h of HOOKS) {
  const file = path.join(hooksDir, h);
  const have = read(file);
  if (have !== null && !have.includes(MARK)) {
    if (have.includes(SCANNER)) { console.log(`OK ${h}: your own hook already runs the secret scan`); continue; }
    console.log(`WARN ${h}: a hook jairus did not write is already there; add this line to it: node "$(dirname "$0")/${SCANNER}" ${h} || exit 1`);
    warned = true;
    continue;
  }
  fs.writeFileSync(file, hookText(h));
  fs.chmodSync(file, 0o755);
  console.log(`OK ${h}: runs the secret scan`);
}
console.log(warned ? 'Done, with a hook to update by hand (above).' : `Done: ${path.relative(dir, hooksDir).split(path.sep).join('/') || hooksDir}`);
