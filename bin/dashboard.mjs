#!/usr/bin/env node
// The status pages, for anyone on the team. In a project: renders .jairus/dashboard.html from the .jairus/ state
// files. Anywhere else (or with --home): the Jairus home page, ~/.jairus/index.html, with every project on this
// machine, the AI tools jairus is set up in and the commands.
//   node dashboard.mjs [<.jairus dir>] [--home] [--open] [--json]
// The state tools (state, backlog, make-backlog, prelive) regenerate both after every write, and an open page reloads
// itself when what it shows changes, so it stays current with no server. --open shows it in the default browser;
// --json prints what the page shows instead of writing it. Read only: names and stages, never a value.
// Exit 0 ok · 2 misused.
import fs from 'node:fs';
import path from 'node:path';
import { collect, writeDashboard } from './lib/dashboard.mjs';
import { refresh } from './lib/pages.mjs';
import { collectHome, openPage, writeHome } from './lib/home.mjs';

const args = process.argv.slice(2);
if (args.some((a) => a.startsWith('--') && !['--open', '--json', '--home'].includes(a))) { console.error('usage: dashboard.mjs [<.jairus dir>] [--home] [--open] [--json]'); process.exit(2); }
const dir = path.resolve(args.find((a) => !a.startsWith('--')) ?? '.jairus');
const inProject = !args.includes('--home') && ['jairus.json', 'INTENT.md'].some((f) => fs.existsSync(path.join(dir, f)));

if (args.includes('--json')) {
  console.log(JSON.stringify(inProject ? collect(dir) : collectHome(), null, 2));
  process.exit(0);
}

const page = inProject ? (refresh(dir) ?? writeDashboard(dir)) : writeHome(); // refresh needs jairus.json; during the interview there is only INTENT.md
const shown = (page ?? '').split(path.sep).join('/');
console.log(inProject ? `OK ${shown}` : `OK the Jairus home page: ${shown}${args.includes('--home') ? '' : ' (no jairus project here)'}`);
if (args.includes('--open') && !(await openPage(page))) console.log(`open it in a browser: ${shown}`);
