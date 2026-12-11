#!/usr/bin/env node
// The product's env files and the pre-live items for what they still lack, from the starter's own examples.
//   node env-defer.mjs <product dir> --mode dev|qa [--prelive <file>]
// 1. Creates each app's missing .env.local from its .env.example; an existing file is never overwritten.
// 2. DEV only: an empty variable in a billing section gets a placeholder of the shape env validation accepts, so the
//    apps start (rules/modes.md: Stripe is optional in DEV); billing calls fail until the sandbox's own values replace them.
// 3. One pre-live item per app and section with required names still empty (or, in billing, still a placeholder):
//    billing in DEV before qa, everything else before develop. A section the starter calls optional gets none, nor in
//    DEV a variable its comment says to leave blank locally.
//    A re-run updates an open item's names and marks it done once nothing is left. Default file .jairus/prelive.json.
// Prints names only; reads values solely to recognise its own placeholders. Exit 0 ok · 1 not a starter copy · 2 misused.
import fs from 'node:fs';
import path from 'node:path';
import { envStatus, readRequirements } from './lib/requirements.mjs';
import { add, load, save } from './lib/prelive.mjs';
import { refresh } from './lib/pages.mjs';

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const dir = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
const mode = opt('--mode');
if (!dir || !['dev', 'qa'].includes(mode)) { console.error('usage: env-defer.mjs <product dir> --mode dev|qa [--prelive <file>]'); process.exit(2); }
const preliveFile = opt('--prelive') ?? path.join(dir, '.jairus', 'prelive.json');

const MARK = 'jairus_dev_placeholder';
const BILLING = /\bbilling\b/i;
const placeholder = (name) => (name === 'STRIPE_WEBHOOK_SECRET' ? `whsec_${MARK}`
  : name.startsWith('STRIPE_PRICE_') ? `price_${MARK}_${name.slice('STRIPE_PRICE_'.length).toLowerCase()}`
    : name === 'STRIPE_SECRET_KEY' ? `sk_test_${MARK}` : null);

let req = readRequirements(dir);
if (!req.name || !req.examples.length) { console.log(`FAIL ${dir} is not a starter copy (no package.json or no .env.example)`); process.exit(1); }

// 1. Env files: created when missing, never overwritten.
for (const ex of req.examples.filter((e) => e.startsWith('apps/'))) {
  const local = path.join(dir, path.dirname(ex), '.env.local');
  if (fs.existsSync(local)) continue;
  fs.copyFileSync(path.join(dir, ex), local);
  fs.chmodSync(local, 0o600);
  console.log(`created ${path.relative(dir, local).replaceAll('\\', '/')}`);
}

const fileOf = (s) => path.join(dir, ...(s.envFiles?.[0] ?? req.envFiles[0]).split('/'));
const readVars = (file) => Object.fromEntries((fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '').split(/\r?\n/)
  .map((l) => /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(l.trim())).filter(Boolean).map((m) => [m[1], m[2].trim()]));
function setVar(file, key, value) {
  const lines = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/) : [];
  if (lines.at(-1) === '') lines.pop();
  const at = lines.findIndex((l) => l.startsWith(`${key}=`));
  if (at >= 0) lines[at] = `${key}=${value}`; else lines.push(`${key}=${value}`);
  fs.writeFileSync(file, `${lines.join('\n')}\n`, { mode: 0o600 });
}

// 2. DEV billing placeholders, only where empty.
if (mode === 'dev') {
  for (const s of req.sections.filter((x) => BILLING.test(x.name) && !x.optional)) {
    const file = fileOf(s);
    const vars = readVars(file);
    for (const v of s.vars) {
      const p = placeholder(v.name);
      if (p && !vars[v.name]) { setVar(file, v.name, p); console.log(`${s.app ?? 'root'}: ${v.name} placeholder (DEV)`); }
    }
  }
  req = readRequirements(dir);
}

// 3. Pre-live items, one per app and section.
const status = envStatus(dir, req);
const doc = load(preliveFile);
let changed = false;
for (const s of req.sections.filter((x) => !x.optional)) {
  const billing = BILLING.test(s.name);
  const vars = readVars(fileOf(s));
  const open = s.vars.filter((v) => !(mode === 'dev' && v.localOptional)).filter((v) => {
    const st = status.variables.find((x) => x.app === (s.app ?? null) && x.name === v.name && x.section === s.name);
    return !st?.setIn.length || (billing && (vars[v.name] ?? '').includes(MARK));
  }).map((v) => v.name);
  const key = `${s.app ?? 'root'} · ${s.name}:`;
  const what = billing && mode === 'dev'
    ? `${key} DEV placeholders in place; the sandbox's own values for ${open.join(', ')}`
    : `${key} ${open.join(', ')}`;
  const before = billing && mode === 'dev' ? 'qa' : 'develop';
  const item = doc.items.find((i) => i.status === 'open' && i.what.startsWith(key));
  if (!open.length) {
    if (item) { item.status = 'done'; changed = true; console.log(`${item.id} done`); }
  } else if (item) {
    if (item.what !== what || item.before !== before) { Object.assign(item, { what, before }); changed = true; console.log(`${item.id} updated: ${what}`); }
  } else {
    const it = add(doc, { what, kind: 'env', before });
    changed = true;
    console.log(`${it.id} added (before ${before}): ${what}`);
  }
}
if (changed) {
  fs.mkdirSync(path.dirname(preliveFile), { recursive: true });
  save(preliveFile, doc);
  refresh(path.dirname(path.resolve(preliveFile)));
}
if (status.optionalEmpty.length) console.log(`optional, left empty (never asked): ${status.optionalEmpty.length} variable(s)`);
console.log(`OK ${doc.items.filter((i) => i.status === 'open').length} open pre-live item(s)`);
