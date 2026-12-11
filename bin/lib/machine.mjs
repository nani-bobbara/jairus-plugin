// What this machine has for jairus, in one place, for the jairus command, doctor and both pages: where jairus keeps
// its files (~/.jairus), whether jairus is installed and in which AI tools (from any evidence, so someone running it is
// never told it is missing), how each tool spells a command, and whether a product clone has its MCP servers and its
// secret scan. Presence and names only: nothing here reads a value.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOLS, TOOL_IDS, mcpFileFor, mcpFiles, serversOf } from './tools.mjs';
import { fileUrl } from './page.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const HOME_PAGE = 'index.html';
export const DOCTOR = 'doctor.json';
export const PROJECTS = 'projects.json';

/** The folder jairus keeps per machine: ~/.jairus (JAIRUS_HOME names another, for tests). */
export const jairusDir = () => (process.env.JAIRUS_HOME ? path.resolve(process.env.JAIRUS_HOME) : path.join(os.homedir(), '.jairus'));
export const homePage = (dir = jairusDir()) => path.join(dir, HOME_PAGE);
export const homeUrlIfAny = (dir = jairusDir()) => (fs.existsSync(homePage(dir)) ? fileUrl(homePage(dir)) : null);
export const fwd = (p) => p.split(path.sep).join('/');
export const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const readText = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };

/** Claude Code's own record of installed plugins (CLAUDE_CONFIG_DIR moves it): true when jairus is there. */
function claudePluginInstalled() {
  const base = process.env.CLAUDE_CONFIG_DIR ? path.resolve(process.env.CLAUDE_CONFIG_DIR) : path.join(os.homedir(), '.claude');
  const doc = readJson(path.join(base, 'plugins', 'installed_plugins.json'));
  return Object.keys(doc?.plugins ?? {}).some((k) => k.startsWith('jairus@'));
}

/**
 * Whether jairus is installed and in which tools. Any one piece of evidence is enough: the install record of
 * `npx jairus init`, the Claude Code plugin installed by hand (/plugin install), a doctor run inside an AI tool, or a
 * registered product (its state was written by a jairus command).
 */
export function installEvidence({ dir = jairusDir(), claude = claudePluginInstalled } = {}) {
  const record = readJson(path.join(dir, 'install.json'));
  const tools = new Set((record?.tools ?? []).filter((id) => TOOLS[id]));
  const viaClaude = claude();
  if (viaClaude) tools.add('claude');
  const doctor = readJson(path.join(dir, DOCTOR));
  const projects = readJson(path.join(dir, PROJECTS))?.projects ?? [];
  const how = record ? 'the install record' : viaClaude ? 'the Claude Code plugin' : doctor?.via === 'tool' ? 'a doctor run in your AI tool' : projects.length ? 'a jairus product on this machine' : '';
  return { installed: Boolean(how), how, tools: TOOL_IDS.filter((id) => tools.has(id)), record };
}

/** The command `name` as each AI tool that has jairus spells it (every spelling when none is known). */
export function spell(name, tools = []) {
  const claude = tools.length === 0 || tools.includes('claude');
  const others = tools.filter((id) => id !== 'claude').map((id) => TOOLS[id].name);
  const out = [];
  if (claude) out.push({ where: 'Claude Code', say: `/jairus:${name}`, how: 'type' });
  if (others.length || tools.length === 0) out.push({ where: others.length ? others.join(', ') : 'Other tools', say: `jairus-${name}`, how: 'ask' });
  return out;
}

/** A command written the jairus way in stored text (`/jairus:<name>`), shown as the tools in use spell it. */
export function toolText(text, tools = []) {
  return String(text ?? '').replace(/\/jairus[:-]([a-z][a-z-]*)/g, (_, n) => spell(n, tools).map((s) => s.say).join(' or '));
}

/** Sign-up pages of the accounts a product uses (rules/modes.md): Neon in both modes, the rest in QA. */
export const ACCOUNTS = [
  { name: 'Neon', url: 'https://neon.com', modes: ['dev', 'qa'], for: 'the database and its sign-in, created by the environment card' },
  { name: 'GitHub', url: 'https://github.com', modes: ['qa'], for: 'the repository, the project board and CI' },
  { name: 'Vercel', url: 'https://vercel.com', modes: ['qa'], for: 'hosting' },
  { name: 'Stripe', url: 'https://stripe.com', modes: ['qa'], for: 'payments, in test mode' },
];

/** The MCP servers of a mode (templates/mcp.dev.json in DEV, templates/mcp.json in QA), as { name: url }. */
export function serversFor(mode, root = ROOT) {
  return serversOf(readJson(path.join(root, 'templates', mode === 'qa' ? 'mcp.json' : 'mcp.dev.json')) ?? {});
}

/**
 * The mode's MCP servers in each tool's project file. `tools` are the tools known to have jairus; with none known,
 * every tool whose file is already in the product is checked, and none at all is reported as such.
 */
export function mcpStatus(projectDir, mode, tools = []) {
  const servers = serversFor(mode);
  const has = (f) => fs.existsSync(path.join(projectDir, ...f.file.split('/')));
  const ids = tools.length ? tools : TOOL_IDS.filter((id) => mcpFiles(id).some(has));
  return {
    servers: Object.keys(servers),
    known: tools.length > 0,
    tools: ids.map((id) => {
      // every file the tool reads must have the servers (Copilot: two)
      const plans = mcpFiles(id).map((f) => mcpFileFor(f, readText(path.join(projectDir, ...f.file.split('/'))), servers));
      const missing = [...new Set(plans.flatMap((p) => p.added ?? []))];
      const problem = plans.map((p) => p.problem).filter(Boolean).join('; ');
      return { id, name: TOOLS[id].name, file: mcpFiles(id).map((f) => f.file).join(' and '), ok: !problem && plans.every((p) => !p.text), missing, problem, sign_in: TOOLS[id].signIn };
    }),
  };
}

export const SCANNER = 'jairus-secret-scan.mjs';
export const HOOKS = ['pre-commit', 'pre-push'];

/**
 * The secret scan in a clone, where git itself keeps the hooks (`git rev-parse --git-path hooks`: it follows
 * core.hooksPath and worktrees). Returns { repo, dir, problems }: no problem means the scan runs on every commit and push.
 */
export function hooksStatus(repo, root = ROOT) {
  const r = spawnSync('git', ['rev-parse', '--git-path', 'hooks'], { cwd: repo, encoding: 'utf8', windowsHide: true });
  if (r.error || r.status !== 0) return { repo: false, dir: '', problems: ['not a git repository'] };
  const dir = path.resolve(repo, r.stdout.trim());
  const problems = [];
  if (readText(path.join(dir, SCANNER)) !== readText(path.join(root, 'scripts', 'secret-scan.mjs'))) problems.push(`${SCANNER} is missing or out of date`);
  for (const h of HOOKS) if (!(readText(path.join(dir, h)) ?? '').includes(SCANNER)) problems.push(`the ${h} hook does not run the secret scan`);
  return { repo: true, dir, problems };
}
