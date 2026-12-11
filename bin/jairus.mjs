#!/usr/bin/env node
// The one command that sets jairus up in any AI coding tool: npx jairus@latest init.
// It finds the tools on this machine and gives each the layer it supports: Claude Code gets the plugin through its own
// plugin system, every other tool gets the commands as Agent Skills (bin/lib/install.mjs). Run inside a jairus project,
// it also writes each tool's MCP config and the git hooks. Everything it writes is recorded, so update and uninstall
// are exact.
//   jairus init [--agent <ids>|all] [-y] [--dir <project>]   set up (asks which tools unless -y or --agent)
//   jairus update                                           bring every recorded tool to this version
//   jairus status                                           what is installed, where
//   jairus uninstall                                        remove everything jairus installed
//   jairus mcp [--agent <ids>] [--mode dev|qa] [--dir <project>] [--check]   only the project's MCP config
//   jairus hooks [--dir <project>] [--check]                only the git hooks (the secret scan)
//   jairus doctor [--mode dev|qa] [--brief]                 check this machine and every tool jairus is in
//   jairus dashboard [--dir <project>]                      open the project's status page
// --home <dir> uses another home folder (tests). Exit 0 ok · 1 failed or refused · 2 misused.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { PLUGIN_ID, install, installClaude, installed, kitPath, uninstall, versionOf } from './lib/install.mjs';
import { TOOLS, TOOL_IDS, parseTools } from './lib/tools.mjs';
import { fileUrl } from './lib/page.mjs';
import { refresh } from './lib/pages.mjs';
import { forgetProject, openPage, registerProject, writeHome } from './lib/home.mjs';
import { DOCTOR, jairusDir } from './lib/machine.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const source = path.resolve(HERE, '..');
const fwd = (p) => p.split(path.sep).join('/');
const COMMANDS = ['init', 'update', 'status', 'uninstall', 'mcp', 'hooks', 'doctor', 'dashboard', 'forget', 'help'];
const VALUED = ['--agent', '--dir', '--home', '--mode'];
const FLAGS = ['-y', '--yes', '--check', '--brief', '--help', '-h'];

const argv = process.argv.slice(2);
const command = argv[0] && !argv[0].startsWith('-') ? argv[0] : 'help';
const args = command === argv[0] ? argv.slice(1) : argv;
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const has = (...n) => n.some((x) => args.includes(x));

function help(code = 0, why = '') {
  const v = versionOf(source);
  (code ? console.error : console.log)(`${why ? `${why}\n\n` : ''}jairus ${v}: set jairus up in your AI coding tools

  npx jairus@latest init                 find your tools and set jairus up in each (asks first)
  npx jairus@latest init -y --agent cursor     no questions, for the tools named
                                         (${TOOL_IDS.join(', ')}, all)
  npx jairus@latest update               bring every tool jairus is in to this version
  npx jairus@latest status | uninstall

  Inside a jairus project (init also does these two):
  npx jairus@latest mcp [--agent <ids>]  write the project's MCP servers for your tools
  npx jairus@latest hooks                install the git hooks that block committed secrets

  npx jairus@latest doctor               check this machine and every tool jairus is in (--brief: only what needs attention)
  npx jairus@latest dashboard            open the status page: the project's, or the Jairus home page
                                         (every project on this machine, your tools, the commands)
  npx jairus@latest forget <folder>      take a moved or deleted project off the home page`);
  process.exit(code);
}

if (!COMMANDS.includes(command) || has('--help', '-h')) help(command === 'help' || has('--help', '-h') ? 0 : 2, command === 'help' || has('--help', '-h') ? '' : `unknown command: ${command}`);
const positional = [];
for (let i = 0; i < args.length; i++) {
  if (VALUED.includes(args[i])) { if (args[i + 1] === undefined || args[i + 1].startsWith('-')) help(2, `${args[i]} needs a value`); i++; } else if (command === 'forget' && !args[i].startsWith('-')) positional.push(args[i]); else if (!FLAGS.includes(args[i])) help(2, `unknown option: ${args[i]}`);
}

const customHome = opt('--home');
const home = path.resolve(customHome ?? os.homedir());
if (customHome) process.env.JAIRUS_HOME = path.join(home, '.jairus'); // the pages and the project list follow --home
const dir = path.resolve(opt('--dir') ?? '.');
const yes = has('-y', '--yes');

/** Run the `claude` CLI (JAIRUS_CLAUDE names a stand-in, for tests). status null: the CLI is not installed. */
function runClaude(a) {
  const stand = process.env.JAIRUS_CLAUDE;
  const [cmd, pre] = stand ? [process.execPath, [stand]] : ['claude', []];
  const win = !stand && process.platform === 'win32';
  const quoted = win ? [...pre, ...a].map((x) => (/[\s"&|<>^]/.test(x) ? `"${x.replace(/"/g, '\\"')}"` : x)) : [...pre, ...a];
  const r = spawnSync(cmd, quoted, { encoding: 'utf8', windowsHide: true, shell: win, timeout: 180000 });
  const missing = r.error?.code === 'ENOENT' || (win && r.status !== 0 && /not recognized|not found/i.test(r.stderr ?? ''));
  return { status: missing ? null : r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

const onPath = (cmd) => (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)
  .some((d) => ['', '.exe', '.cmd', '.bat'].some((ext) => fs.existsSync(path.join(d, cmd + ext))));

/** The tools found on this machine: a config folder in the home directory, a command on the PATH, or the tool running this. */
function detect() {
  return TOOL_IDS.filter((id) => {
    const t = TOOLS[id];
    if (t.detect.some((d) => fs.existsSync(path.join(home, d)))) return true;
    if (customHome) return false; // a stand-in home: the folders are the whole truth
    return t.cli.some(onPath) || (id === 'claude' && process.env.CLAUDECODE === '1');
  });
}

async function choose(found) {
  if (opt('--agent')) { try { return parseTools(opt('--agent')); } catch (e) { help(2, e.message); } }
  if (yes || !process.stdin.isTTY) return found;
  console.log('Which AI tools should jairus be set up in?');
  TOOL_IDS.forEach((id, i) => console.log(`  ${i + 1}. ${TOOLS[id].name}${found.includes(id) ? '   (found)' : ''}`));
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const hint = found.length ? `Enter for the ones found, or numbers like 1,3` : 'numbers like 1,3';
  const answer = (await rl.question(`${hint}, or n to stop: `)).trim().toLowerCase();
  rl.close();
  if (answer === 'n' || answer === 'no') process.exit(0);
  if (!answer || answer === 'y' || answer === 'yes') return found;
  const picked = answer.split(/[\s,]+/).map(Number).filter((n) => n >= 1 && n <= TOOL_IDS.length).map((n) => TOOL_IDS[n - 1]);
  return [...new Set(picked)];
}

/** Install for `tools`; prints one line per tool. Returns false when something failed. */
function setUp(tools) {
  let ok = true;
  const skillTools = tools.filter((id) => TOOLS[id].skills);
  if (tools.includes('claude')) {
    try {
      const r = installClaude({ source, home, run: runClaude });
      if (r.cli) console.log(`  ✓ Claude Code      plugin ${PLUGIN_ID} ${r.version} ${r.action} (commands: /jairus:<command>)${r.added ? '' : `, from your marketplace ${r.marketplace}`}`);
      else console.log(`  ! Claude Code      the claude command was not found; in Claude Code, run:\n                       ${r.commands.join('\n                       ')}`);
    } catch (e) { console.log(`  ✗ Claude Code      ${e.message}`); ok = false; }
  }
  if (skillTools.length) {
    try {
      const r = install({ source, home, tools: skillTools, log: (m) => console.log(`    ${m}`) });
      for (const id of skillTools) console.log(`  ✓ ${TOOLS[id].name.padEnd(16)} ${r.skills.length} skills (jairus-<command>) in ${fwd(path.join(home, ...TOOLS[id].skills.split('/')))}`);
    } catch (e) { console.log(`  ✗ ${skillTools.map((id) => TOOLS[id].name).join(', ')}: ${e.message}`); ok = false; }
  }
  return ok;
}

const nodeScript = (name, a) => spawnSync(process.execPath, [path.join(HERE, name), ...a], { stdio: 'inherit' }).status ?? 1;
const projectMode = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, '.jairus', 'jairus.json'), 'utf8')).mode; } catch { return null; } };

/** The project part: each tool's MCP config and the git hooks, when `dir` is a jairus project. */
function setUpProject(tools, check = false) {
  const mode = opt('--mode') ?? projectMode();
  if (!mode) return null;
  console.log(`\nThis project (${fwd(dir)}, ${mode} mode):`);
  const a = nodeScript('mcp-config.mjs', ['--mode', mode, '--tool', tools.join(','), '--dir', dir, ...(check ? ['--check'] : [])]);
  const b = fs.existsSync(path.join(dir, '.git')) ? nodeScript('git-hooks.mjs', ['--dir', dir, ...(check ? ['--check'] : [])]) : 0;
  if (!check) refresh(path.join(dir, '.jairus')); // its status page shows what this machine still needs
  return a === 0 && b === 0;
}

function next(tools) {
  const lines = tools.map((id) => (id === 'claude'
    ? `  Claude Code: restart it (or run /reload-plugins), then type /jairus:init`
    : `  ${TOOLS[id].name}: restart it, then ask it to "run jairus-init"`));
  console.log(`\nNext, in an empty folder for a new product (or in your jairus project):\n${lines.join('\n')}
  Any time: help (where you are, what is next) · dashboard (the status page) · doctor (readiness),
  named /jairus:<name> in Claude Code and jairus-<name> elsewhere.`);
}

async function main() {
  if (command === 'help') help(0);

  if (command === 'status') {
    const r = installed(home);
    if (!r) { console.log('jairus is not set up in any tool on this machine yet: npx jairus@latest init'); return 0; }
    console.log(`jairus ${r.version} · set up ${r.installed_at}`);
    if (r.claude) console.log(`  Claude Code: plugin ${PLUGIN_ID} ${r.claude.version} from ${r.claude.marketplace}`);
    for (const id of (r.tools ?? []).filter((t) => t !== 'claude')) console.log(`  ${TOOLS[id]?.name ?? id}: skills in ${fwd(path.join(home, ...(TOOLS[id]?.skills ?? '').split('/')))}`);
    if (r.kit && fs.existsSync(r.kit)) console.log(`  kit: ${r.kit} (${(r.skills ?? []).join(', ')})`);
    console.log(`  home page: ${fileUrl(writeHome())}`);
    return 0;
  }

  if (command === 'uninstall') {
    const r = uninstall({ home, run: runClaude, log: (m) => console.log(`  ${m}`) });
    console.log(r ? `Removed jairus ${r.version} from ${(r.tools ?? []).map((id) => TOOLS[id]?.name ?? id).join(', ')}. Restart those tools.` : 'Nothing to remove.');
    return 0;
  }

  if (command === 'update') {
    const r = installed(home);
    if (!r?.tools?.length) { console.log('jairus is not set up here yet: npx jairus@latest init'); return 1; }
    console.log(`Updating jairus ${r.version} → ${versionOf(source)}`);
    const ok = setUp(r.tools);
    // the last doctor run checked the old version: the home page asks for a new one after the restart
    fs.rmSync(path.join(jairusDir(), DOCTOR), { force: true });
    writeHome();
    console.log(ok ? '\nDone. Restart your tools to load the new version, then run doctor in one.' : '\nSome tools were not updated (above).');
    return ok ? 0 : 1;
  }

  if (command === 'mcp' || command === 'hooks') {
    if (command === 'hooks') {
      const code = nodeScript('git-hooks.mjs', ['--dir', dir, ...(has('--check') ? ['--check'] : [])]);
      if (!has('--check')) refresh(path.join(dir, '.jairus'));
      return code;
    }
    let tools;
    try { tools = opt('--agent') ? parseTools(opt('--agent')) : (installed(home)?.tools ?? detect()); } catch (e) { help(2, e.message); }
    if (!tools.length) help(2, 'name your tools with --agent');
    const r = setUpProject(tools, has('--check'));
    if (r === null) { console.log(`No jairus project in ${fwd(dir)} (no .jairus/jairus.json): pass --mode dev|qa, or run it in the project.`); return 1; }
    return r ? 0 : 1;
  }

  // the mode is the one given, else the project's, else DEV: doctor.mjs decides
  if (command === 'doctor') return nodeScript('doctor.mjs', [...(opt('--mode') ? ['--mode', opt('--mode')] : []), '--from', dir, ...(has('--brief') ? ['--brief'] : [])]);
  if (command === 'dashboard') return nodeScript('dashboard.mjs', [path.join(dir, '.jairus'), '--open']);

  if (command === 'forget') {
    if (positional.length !== 1) help(2, 'name the project folder to forget');
    const gone = forgetProject(positional[0]);
    writeHome();
    console.log(gone ? `Took ${fwd(path.resolve(positional[0]))} off the home page (its files are untouched).` : `${fwd(path.resolve(positional[0]))} is not on the home page.`);
    return 0;
  }

  // init
  console.log(`jairus ${versionOf(source)}: setting up your AI coding tools\n`);
  if (Number(process.versions.node.split('.')[0]) < 20) { console.log(`✗ Node ${process.versions.node} is too old: jairus needs Node 20 or newer.`); return 1; }
  const found = detect();
  const tools = await choose(found);
  if (!tools.length) {
    console.log(found.length ? 'Nothing chosen.' : `No AI coding tool found. Name yours: npx jairus@latest init --agent <${TOOL_IDS.join('|')}>`);
    return 1;
  }
  console.log(`Setting up: ${tools.map((id) => TOOLS[id].name).join(', ')}`);
  let ok = setUp(tools);
  const project = setUpProject(tools);
  if (project === false) ok = false;
  if (!onPath('git') && !customHome) console.log('\n! git was not found: jairus needs it for every project (https://git-scm.com).');
  if (fs.existsSync(kitPath(home)) || tools.includes('claude')) next(tools);
  if (project !== null) registerProject(dir);
  // what still needs attention on this machine, with its fixes (the full report: npx jairus@latest doctor)
  console.log('\nChecking this machine:');
  nodeScript('doctor.mjs', ['--brief', '--from', dir]);
  const page = writeHome();
  console.log(`
Your Jairus home page, where you start (what to do next, every product, how jairus works; it updates itself):
  ${fileUrl(page)}`);
  if (process.stdout.isTTY && !yes && !opt('--agent')) await openPage(page);
  return ok ? 0 : 1;
}

main().then((code) => process.exit(code ?? 0), (e) => { console.error(`✗ ${e.message}`); process.exit(1); });
