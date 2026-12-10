// The checks doctor adds on top of readiness (doctor.mjs): jairus across the AI tools on this machine. Which copies are
// installed and whether they match the plugin that is running, which tool runs this, the project here and its MCP
// config, the machine's list of projects, and the MCP servers the running tool reached. One state for every tool: the
// install record, the project list and the doctor results in ~/.jairus, and each product's own .jairus/.
// Each check is { level: 'pass' | 'info' | 'warn' | 'fail', section, name, detail, fix }; names and paths only, never a value.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MARKER, MARKETPLACE } from './install.mjs';
import { PROJECTS, fwd, jairusDir, mcpStatus, readJson } from './machine.mjs';
import { TOOLS, TOOL_IDS, whichTool } from './tools.mjs';

export const SECTIONS = {
  machine: 'This machine',
  jairus: 'Jairus in your AI tools',
  tool: 'This tool',
  starter: 'The starter',
  project: 'This project',
  registry: 'Your projects',
  mcp: 'MCP servers',
};
export const UPDATE = 'npx jairus@latest update (then restart your tools)';

const check = (section) => (level, name, detail, fix = '') => ({ level, section, name, detail, fix });
const versionAt = (dir) => readJson(path.join(dir, '.claude-plugin', 'plugin.json'))?.version ?? null;
/** The path as the file system names it (case and links resolved), so two spellings of one folder compare equal. */
export const realPath = (p) => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };
const claudeBase = (env) => (env.CLAUDE_CONFIG_DIR ? path.resolve(env.CLAUDE_CONFIG_DIR) : path.join(os.homedir(), '.claude'));

/** The mode doctor checks for: the one given, else the project's, else DEV (outside a project nothing is asked). */
export function modeFor(given, from) {
  if (given) return { mode: given, why: 'given' };
  const m = readJson(path.join(from, '.jairus', 'jairus.json'))?.mode;
  return ['dev', 'qa'].includes(m) ? { mode: m, why: "this project's mode" } : { mode: 'dev', why: 'no project here' };
}

/** A product folder: .jairus/jairus.json beside a package.json. */
export const isProject = (dir) => fs.existsSync(path.join(dir, '.jairus', 'jairus.json')) && fs.existsSync(path.join(dir, 'package.json'));

/**
 * The copies of jairus on this machine against the plugin that is running (`version`): the install record, the shared
 * copy the skill-based tools use, each tool's skills, and Claude Code's own plugin and where it comes from.
 */
export function installChecks({ version, home = jairusDir(), env = process.env }) {
  const c = check('jairus');
  const out = [];
  const record = readJson(path.join(home, 'install.json'));
  const claude = readJson(path.join(claudeBase(env), 'plugins', 'installed_plugins.json'));
  const claudeEntry = Object.entries(claude?.plugins ?? {}).find(([k]) => k.startsWith('jairus@'))?.[1];
  const claudeVersion = (Array.isArray(claudeEntry) ? claudeEntry[0] : claudeEntry)?.version ?? null;
  if (!record && !claudeVersion) {
    out.push(c('info', 'install', 'no install record: jairus runs from a clone or was added by hand', `npx jairus@latest init sets it up in every tool on this machine`));
    return out;
  }
  if (record && record.version !== version) out.push(c('warn', 'install record', `says ${record.version}; the plugin running is ${version}`, UPDATE));
  else if (record) out.push(c('pass', 'install record', `${record.version}, for ${(record.tools ?? []).map((id) => TOOLS[id]?.name ?? id).join(', ') || 'no tool'}`));

  // The shared copy the skill-based tools point at, and each tool's skills (written with the version they came from).
  const skillTools = (record?.tools ?? []).filter((id) => TOOLS[id]?.skills);
  if (skillTools.length) {
    const kitVersion = record.kit ? versionAt(record.kit) : null;
    out.push(!kitVersion ? c('fail', 'shared copy', `${record.kit || '~/.jairus/plugin'} is missing or damaged`, UPDATE)
      : kitVersion !== version ? c('warn', 'shared copy', `${record.kit} holds ${kitVersion}; the plugin running is ${version}`, UPDATE)
        : c('pass', 'shared copy', `${record.kit} (${kitVersion})`));
    const byFolder = new Map();
    for (const id of skillTools) byFolder.set(TOOLS[id].skills, [...(byFolder.get(TOOLS[id].skills) ?? []), id]);
    for (const [rel, ids] of byFolder) {
      const dirs = (record.skill_dirs ?? []).filter((d) => fwd(d).includes(`/${rel}/`));
      const bad = dirs.filter((d) => {
        const text = (() => { try { return fs.readFileSync(path.join(d, 'SKILL.md'), 'utf8'); } catch { return ''; } })();
        return !text.includes(MARKER) || !text.includes(`(jairus ${version})`);
      });
      const names = ids.map((id) => TOOLS[id].name).join(' and ');
      if (!dirs.length) out.push(c('fail', `${names} commands`, `none recorded in ~/${rel}`, UPDATE));
      else if (bad.length) out.push(c('warn', `${names} commands`, `${bad.length} of ${dirs.length} in ~/${rel} are missing or not ${version}`, UPDATE));
      else out.push(c('pass', `${names} commands`, `${dirs.length} in ~/${rel}`));
      if (ids.length > 1) out.push(c('info', 'shared skills folder', `${names} read the same ~/${rel}: one set of jairus commands serves both`));
    }
    // A tool that reads several skills folders lists the jairus commands once per folder that holds them.
    const written = new Set(skillTools.map((id) => TOOLS[id].skills));
    for (const id of skillTools) {
      const seen = TOOLS[id].reads.filter((rel) => written.has(rel));
      if (seen.length > 1) out.push(c('info', `${TOOLS[id].name} lists twice`, `it reads ${seen.map((r) => `~/${r}`).join(' and ')}, so each jairus command may appear ${seen.length} times: the copies are identical, use either`));
    }
  }

  // Claude Code copies a plugin into its own cache when it installs or updates it, so its copy can lag its source.
  if (claudeVersion || (record?.tools ?? []).includes('claude')) {
    const source = readJson(path.join(claudeBase(env), 'plugins', 'known_marketplaces.json'))?.[MARKETPLACE]?.source;
    const sourceDir = source?.source === 'directory' && source.path ? source.path : null;
    const sourceVersion = sourceDir ? versionAt(sourceDir) : null;
    const want = sourceVersion ?? version;
    if (!claudeVersion) out.push(c('fail', 'Claude Code plugin', 'jairus is recorded for Claude Code but its plugin is not installed', UPDATE));
    else if (claudeVersion !== want) out.push(c('warn', 'Claude Code plugin', `Claude Code runs ${claudeVersion}; its source has ${want}`, `claude plugin marketplace update ${MARKETPLACE} && claude plugin update jairus@${MARKETPLACE}, then restart Claude Code`));
    else out.push(c('pass', 'Claude Code plugin', claudeVersion));
    const ours = record?.claude?.dir ? realPath(record.claude.dir) : null;
    if (sourceDir && realPath(sourceDir) !== ours) out.push(c('info', 'Claude Code source', `a developer checkout: ${fwd(sourceDir)} (updates come from it, not from npm)`));
  }
  return out;
}

/** Which tool runs this, and whether jairus is set up in it. Throws on an unknown --tool (the caller prints the ids). */
export function toolChecks({ given, env = process.env, home = jairusDir() }) {
  const c = check('tool');
  const { id, via } = whichTool(given, env);
  if (!id) return { id: null, checks: [c('info', 'tool', 'not identified, so its own setup is not checked', `run doctor from your AI tool (it passes --tool <${TOOL_IDS.join('|')}>)`)] };
  const record = readJson(path.join(home, 'install.json'));
  const claudeHas = id === 'claude' && Boolean(Object.keys(readJson(path.join(claudeBase(env), 'plugins', 'installed_plugins.json'))?.plugins ?? {}).some((k) => k.startsWith('jairus@')));
  const set = claudeHas || (record?.tools ?? []).includes(id);
  const spelled = id === 'claude' ? '/jairus:<command>' : 'jairus-<command>';
  return {
    id,
    checks: [set
      ? c('pass', 'tool', `${TOOLS[id].name} (from ${via}); its commands are ${spelled}`)
      : c('warn', 'tool', `${TOOLS[id].name} (from ${via}) runs jairus from a copy the installer did not record`, `npx jairus@latest init --agent ${id}`)],
  };
}

/** The project here: its state file and the MCP config of the tool running (or, with none known, of every tool's file present). */
export function projectChecks({ from, mode, tool, home = jairusDir() }) {
  const c = check('project');
  if (!isProject(from)) return [c('info', 'project', 'none here: /jairus:init writes the product folder, its state and its MCP config')];
  const out = [];
  const state = readJson(path.join(from, '.jairus', 'jairus.json'));
  out.push(state && ['dev', 'qa'].includes(state.mode)
    ? c('pass', 'project state', `.jairus/jairus.json, ${state.mode} mode`)
    : c('fail', 'project state', '.jairus/jairus.json is not valid JSON with a mode', 'git checkout -- .jairus/jairus.json (it is versioned), then /jairus:help'));
  const listed = (readJson(path.join(home, PROJECTS))?.projects ?? []).some((p) => typeof p?.path === 'string' && realPath(p.path) === realPath(from));
  out.push(listed ? c('pass', 'home page', 'this project is on the Jairus home page')
    : c('warn', 'home page', 'this project is not on the Jairus home page', 'npx jairus@latest dashboard (in this folder)'));
  const st = mcpStatus(from, mode, tool ? [tool] : []);
  if (!st.tools.length) out.push(c('warn', 'MCP config', `no MCP config for any tool here (${mode} needs ${st.servers.join(', ')})`, 'npx jairus@latest mcp --agent <your tool>'));
  for (const t of st.tools) {
    if (t.problem) out.push(c('warn', `MCP config (${t.name})`, t.problem, `edit ${t.file} by hand`));
    else if (t.missing.length) out.push(c(tool ? 'fail' : 'warn', `MCP config (${t.name})`, `${t.file} lacks ${t.missing.join(', ')}`, `npx jairus@latest mcp --agent ${t.id}, then restart ${t.name}`));
    else out.push(c('pass', `MCP config (${t.name})`, `${t.file}: ${st.servers.join(', ')}`));
  }
  return out;
}

/** The machine's list of projects (~/.jairus/projects.json): folders that are gone, and one folder listed twice. */
export function registryChecks({ home = jairusDir() } = {}) {
  const c = check('registry');
  const list = (readJson(path.join(home, PROJECTS))?.projects ?? []).filter((p) => typeof p?.path === 'string');
  const out = [];
  const seen = new Map();
  for (const p of list) {
    if (!fs.existsSync(path.join(p.path, '.jairus', 'jairus.json'))) { out.push(c('warn', 'project gone', `${p.path} has no .jairus/jairus.json any more`, `npx jairus@latest forget "${p.path}"`)); continue; }
    const key = realPath(p.path);
    if (seen.has(key)) out.push(c('warn', 'project listed twice', `${p.path} and ${seen.get(key)} are one folder`, `npx jairus@latest forget "${p.path}"`));
    else seen.set(key, p.path);
  }
  if (!out.length) out.push(c('pass', 'projects', `${seen.size} on the home page`));
  return out;
}

/** Parse `--mcp neon=pass,github=fail` (or `none`): what the running tool reached, one read per server. */
export function parseMcp(spec) {
  if (!spec || spec === 'none') return [];
  return String(spec).split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
    const m = /^([a-z][a-z0-9-]*)=(pass|fail)$/.exec(s);
    if (!m) throw new Error(`--mcp takes name=pass|fail pairs, got ${s}`);
    return { server: m[1], ok: m[2] === 'pass' };
  });
}

export function mcpChecks(results, tool) {
  const c = check('mcp');
  const signIn = tool ? TOOLS[tool].signIn : 'sign in to it from your AI tool';
  return results.map((r) => (r.ok ? c('pass', r.server, 'reached') : c('fail', r.server, 'not reached', `${signIn}; a server added since the session started needs a restart first`)));
}

/** The MCP servers the running tool should try, one read each (`doctor --probe`): none outside a project. */
export function probeList({ from, mode, tool }) {
  if (!isProject(from)) return { servers: [], why: '/jairus:init writes the MCP config; nothing to reach before it' };
  const st = mcpStatus(from, mode, tool ? [tool] : []);
  const declared = new Set(st.tools.flatMap((t) => st.servers.filter((s) => !t.missing.includes(s))));
  return { servers: st.servers.filter((s) => declared.has(s)), why: declared.size ? '' : 'no MCP config declares them yet' };
}

/** The verdict and the one next step, from the checks alone: the skill prints it, never its own. */
export function verdict(checks, { inProject }) {
  const failed = checks.filter((x) => x.level === 'fail');
  const warned = checks.filter((x) => x.level === 'warn');
  const ready = failed.length === 0;
  const next = !ready ? `fix ${failed[0].name}: ${failed[0].fix || 'see above'}` : inProject ? '/jairus:help' : '/jairus:init (in an empty folder for a new product)';
  return { ready, failed: failed.length, warnings: warned.length, next };
}
