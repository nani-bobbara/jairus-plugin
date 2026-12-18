// What a starter requires, read from the starter itself at run time (rules/starter-contract.md → What the
// plugin reads): runtime and package manager from package.json and .nvmrc, the environment variables from
// each app's apps/<app>/.env.example (or a single root .env.example in an older starter). Nothing about a starter is hardcoded here, and no value of any variable is ever read into a
// result: status is presence by name only.
import fs from 'node:fs';
import path from 'node:path';

const VAR = /^([A-Z][A-Z0-9_]*)=(.*)$/;
const GENERATABLE = /openssl rand|random|generate/i;
/** A section the starter's own header calls optional ("Email (Resend; optional locally)"): never asked, never deferred. */
const OPTIONAL = /\boptional\b/i;
/** A variable its own comment says to leave blank locally ("Leave it blank locally … Required in production"): optional in DEV only. */
const LOCAL_OPTIONAL = /leave (?:it )?blank locally|optional locally/i;

/** Parse .env.example into sections of variables with the starter's own comments and consumer tags. */
export function parseEnvExample(text) {
  const lines = text.split(/\r?\n/);
  const envFiles = [...new Set(lines.slice(0, 8).join('\n').match(/[A-Za-z0-9_./-]*\.env(?:\.local)?\b/g) ?? [])].filter((f) => f.includes('/'));
  const sections = [];
  let section = { name: '(general)', consumers: '', optional: false, vars: [] };
  let comments = [];
  const flush = () => { if (section.vars.length) sections.push(section); };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const header = /^#\s*──\s*(.+?)\s*─{2,}\s*(.*)$/.exec(line);
    if (header) { flush(); section = { name: header[1].trim(), consumers: header[2].trim(), optional: OPTIONAL.test(header[1]), vars: [] }; comments = []; continue; }
    if (line.startsWith('#')) { comments.push(line.replace(/^#\s?/, '')); continue; }
    const v = VAR.exec(line);
    if (v) {
      const last = comments.at(-1) ?? '';
      const tail = /\S\s{2,}(\S.*)$/.exec(last);
      const consumers = tail ? tail[1].trim() : section.consumers;
      const comment = comments.map((c) => c.replace(/\s{2,}\S.*$/, '').trim()).filter(Boolean).join(' ');
      section.vars.push({ name: v[1], comment, consumers, generatable: GENERATABLE.test(comments.join(' ')), optional: section.optional, localOptional: !section.optional && LOCAL_OPTIONAL.test(comments.join(' ')) });
      comments = [];
      continue;
    }
    if (line.trim() === '') comments = [];
  }
  flush();
  return { envFiles, sections };
}

/** Expands `${NAME}`, `${NAME:-default}` (unset or empty) and `${NAME-default}` (unset), as pnpm does in `.npmrc`. */
export function expandNpmrc(value, env = process.env) {
  return value.replace(/\$\{(\w+)(?:(:?-)([^}]*))?\}/g, (_m, name, op, fallback) => {
    const v = env[name];
    if (op === ':-') return v ? v : fallback;
    if (op === '-') return v === undefined ? fallback : v;
    return v ?? '';
  });
}

/** The env examples of a starter: each app's `apps/<app>/.env.example`, whose env file is the `.env.local` beside
 *  it and whose sections default to the app as consumer; a root `.env.example` (an older starter) names its own
 *  env files in its header. */
export function readEnvExamples(dir, fsImpl = fs) {
  const read = (rel) => { try { return fsImpl.readFileSync(path.join(dir, ...rel.split('/')), 'utf8'); } catch { return null; } };
  let apps = [];
  try { apps = fsImpl.readdirSync(path.join(dir, 'apps')).map(String).sort(); } catch { /* no apps folder */ }
  const examples = [];
  const root = read('.env.example');
  if (root !== null) {
    const parsed = parseEnvExample(root);
    examples.push({ path: '.env.example', app: null, envFiles: parsed.envFiles, sections: parsed.sections });
  }
  for (const app of apps) {
    const rel = `apps/${app}/.env.example`;
    const text = read(rel);
    if (text === null) continue;
    const parsed = parseEnvExample(text);
    const sections = parsed.sections.map((sec) => ({ ...sec, consumers: sec.consumers || app, vars: sec.vars.map((v) => ({ ...v, consumers: v.consumers || app })) }));
    examples.push({ path: rel, app, envFiles: [`apps/${app}/.env.local`], sections });
  }
  return examples;
}

/** Read package.json, .nvmrc, .npmrc and the env examples of a starter (or a product copy of it). The core is
 * installed from a registry: `coreRegistry` is the `@hey-jairus:registry` line of `.npmrc`, its environment
 * references expanded from `processEnv`; `corePackage` and `coreVersion` are the first `@hey-jairus/*` dependency of the
 * root package.json (every one shares the version). */
export function readRequirements(dir, fsImpl = fs, processEnv = process.env) {
  const read = (...p) => { try { return fsImpl.readFileSync(path.join(dir, ...p), 'utf8'); } catch { return null; } };
  const pkgText = read('package.json');
  const pkg = pkgText ? JSON.parse(pkgText) : null;
  const registry = /^@hey-jairus:registry\s*=\s*(\S+)/m.exec(read('.npmrc') ?? '');
  const deps = { ...pkg?.dependencies, ...pkg?.devDependencies };
  const core = Object.keys(deps).find((n) => n.startsWith('@hey-jairus/')) ?? null;
  const examples = readEnvExamples(dir, fsImpl);
  return {
    dir,
    name: pkg?.name ?? null,
    nodeEngines: pkg?.engines?.node ?? null,
    nvmrc: read('.nvmrc')?.trim() ?? null,
    packageManager: pkg?.packageManager ?? null,
    coreRegistry: registry ? expandNpmrc(registry[1], processEnv) || null : null,
    corePackage: core,
    coreVersion: core ? deps[core] : null,
    examples: examples.map((e) => e.path),
    envFiles: [...new Set(examples.flatMap((e) => e.envFiles))],
    sections: examples.flatMap((e) => e.sections.map((sec) => ({ ...sec, example: e.path, app: e.app, envFiles: e.envFiles }))),
  };
}

/** The lowest version an engines range such as ">=22.13" allows, as [major, minor]; null when not simple. */
export function minVersion(range) {
  const m = /(\d+)(?:\.(\d+))?/.exec(range ?? '');
  return m ? [Number(m[1]), Number(m[2] ?? 0)] : null;
}

/** Which variables are set, by name only (`missing`: the required ones still empty; `optionalEmpty`: the rest): each counts only in the env files of its own example (an app's variable
 *  in that app's `.env.local`). Env files are read for `KEY=value` lines; values are discarded. A missing variable
 *  from an app's example is named `<app>:<NAME>`. */
export function envStatus(dir, req, fsImpl = fs) {
  const setIn = new Map();
  const files = {};
  for (const rel of req.envFiles) {
    let text = null;
    try { text = fsImpl.readFileSync(path.join(dir, ...rel.split('/')), 'utf8'); } catch { /* absent */ }
    files[rel] = text !== null;
    if (text === null) continue;
    for (const line of text.split(/\r?\n/)) {
      const m = VAR.exec(line.trim());
      if (m && m[2].trim() !== '') setIn.set(m[1], [...(setIn.get(m[1]) ?? []), rel]);
    }
  }
  const variables = req.sections.flatMap((s) => s.vars.map((v) => ({
    section: s.name,
    app: s.app ?? null,
    ...v,
    setIn: (setIn.get(v.name) ?? []).filter((f) => (s.envFiles ?? req.envFiles).includes(f)),
  })));
  const named = (v) => (v.app ? `${v.app}:${v.name}` : v.name);
  const empty = variables.filter((v) => v.setIn.length === 0);
  return { files, variables, missing: empty.filter((v) => !v.optional).map(named), optionalEmpty: empty.filter((v) => v.optional).map(named) };
}
