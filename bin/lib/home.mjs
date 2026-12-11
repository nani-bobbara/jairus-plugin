// The Jairus home page: ~/.jairus/index.html, the developer's starting point and one page for everything jairus on
// this machine. It opens with a getting-started checklist that ticks itself from what the machine shows (machine.mjs:
// installed in any way, doctor run inside an AI tool, a first product), each command spelled for the tools in use with
// a Copy button. Then every jairus product (its progress, its next step, a link to its own status page), how the
// lifecycle works (lifecycle.mjs), the AI tools, the commands, this machine, where things live, and how to update or
// remove jairus. `npx jairus init` writes it; every state write in a product regenerates it (pages.mjs) and the open
// page reloads itself when what it shows changes. Local only: names, paths and stages, never a value.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PAGE, collect } from './dashboard.mjs';
import { COPY_SCRIPT, STYLE, copyable, esc, fileUrl, howTo, liveScript, when } from './page.mjs';
import { TOOLS, TOOL_IDS, mcpFiles } from './tools.mjs';
import { phasesFor, placesFor, stageTable } from './lifecycle.mjs';
import { ACCOUNTS, DOCTOR, PROJECTS, ROOT, fwd, homePage, installEvidence, jairusDir, readJson, spell, toolText } from './machine.mjs';

export const HOME_STAMP = 'home-stamp.js';

const same = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);

export function readProjects(dir = jairusDir()) {
  const doc = readJson(path.join(dir, PROJECTS));
  return Array.isArray(doc?.projects) ? doc.projects.filter((p) => typeof p?.path === 'string') : [];
}

/** Add a project folder (the one holding .jairus/) to the list the home page shows. Returns true when it was new. */
export function registerProject(project, { dir = jairusDir(), now = new Date().toISOString() } = {}) {
  const abs = path.resolve(project);
  const list = readProjects(dir);
  if (list.some((p) => same(path.resolve(p.path), abs))) return false;
  fs.mkdirSync(dir, { recursive: true });
  list.push({ path: abs.split(path.sep).join('/'), added_at: now });
  fs.writeFileSync(path.join(dir, PROJECTS), `${JSON.stringify({ projects: list }, null, 2)}\n`);
  return true;
}

/** Remove a project from the list (its own files are not touched). Returns true when it was there. */
export function forgetProject(project, { dir = jairusDir() } = {}) {
  const abs = path.resolve(project);
  const list = readProjects(dir);
  const keep = list.filter((p) => !same(path.resolve(p.path), abs));
  if (keep.length === list.length) return false;
  fs.writeFileSync(path.join(dir, PROJECTS), `${JSON.stringify({ projects: keep }, null, 2)}\n`);
  return true;
}

/**
 * Keep the last full doctor run for the home page (names, levels and fixes only), then refresh the page. Never throws.
 * The top level is the latest run, whichever tool made it; `tools` keeps the latest run of each tool, so a run in one
 * tool never hides another's (an older file without it reads the same).
 */
export function recordDoctor({ mode, via, tool = null, checks, verdict = null, dir = jairusDir(), now = new Date().toISOString() }) {
  try {
    const pick = (l) => checks.filter((c) => c.level === l).map(({ name, detail, fix }) => ({ name, detail, fix }));
    const run = { at: now, mode, via, tool, ready: verdict ? verdict.ready : !checks.some((c) => c.level === 'fail'), next: verdict?.next ?? '', passed: checks.filter((c) => c.level === 'pass').length, warnings: pick('warn'), failures: pick('fail') };
    const before = readJson(path.join(dir, DOCTOR));
    const tools = { ...(before?.tools && typeof before.tools === 'object' ? before.tools : {}) };
    if (tool) tools[tool] = run;
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, DOCTOR);
    fs.writeFileSync(`${file}.tmp`, `${JSON.stringify({ ...run, tools }, null, 2)}\n`);
    fs.renameSync(`${file}.tmp`, file);
    writeHome({ dir });
  } catch { /* the page is a view: a failed write never fails doctor */ }
}

/**
 * The getting-started steps, each with its state from what this machine shows: the install record, the last doctor
 * run inside an AI tool and the registered projects. `later` steps never become "what happens next".
 */
function startSteps({ ev, doctor, live }) {
  const toolRan = doctor?.via === 'tool';
  const failures = doctor?.failures ?? [];
  return [
    {
      id: 'install', title: 'Install jairus in your AI tools', done: ev.installed,
      what: ev.installed ? `Found through ${ev.how}${ev.tools.length ? `: ${ev.tools.map((id) => TOOLS[id].name).join(', ')}` : ''}. Add another tool any time with npx jairus@latest init.` : 'It finds the AI tools on this machine and gives each the jairus commands.',
      terminal: 'npx jairus@latest init',
    },
    {
      id: 'doctor', title: 'Restart your AI tool, then run doctor in it',
      done: ev.installed && failures.length === 0 && (toolRan || live.length > 0), // a product exists: the commands already ran in a tool
      failed: failures.length > 0,
      at: doctor?.at ?? '',
      what: failures.length ? `${failures.length} thing${failures.length > 1 ? 's' : ''} to fix first, then run it again.`
        : toolRan ? `Your tool runs the jairus commands and this machine is ready (checked for ${doctor.mode.toUpperCase()}).`
          : doctor ? 'The terminal check passed; run it once inside your AI tool to confirm the commands are there.'
            : 'A restart loads the commands. Doctor checks Node, git, the starter and what the starter needs, and says how to fix anything missing.',
      tool: 'doctor', failures,
    },
    {
      id: 'accounts', title: 'Have your accounts ready', later: true,
      what: 'Needed only when the environment card runs, so you can start without them. You sign in from your AI tool when jairus asks; you never paste a key into the chat.',
    },
    {
      id: 'product', title: 'Start your first product', done: live.length > 0,
      what: live.length ? `${live.length} product${live.length > 1 ? 's' : ''} so far: see Your products below.` : 'Open your AI tool in a new, empty folder. Init asks DEV or QA, interviews you one question at a time, and writes the product\'s MCP servers for your tool.',
      tool: 'init',
    },
  ];
}

function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const keys = {};
  for (const l of (m?.[1] ?? '').split(/\r?\n/)) {
    const k = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(l);
    if (k) keys[k[1]] = k[2].trim().replace(/^"(.*)"$/, '$1');
  }
  return keys;
}
const firstSentence = (t) => (/^(.*?\.)(\s|$)/.exec(t)?.[1] ?? t);
const onPath = (cmd) => (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)
  .some((d) => ['', '.exe', '.cmd'].some((ext) => fs.existsSync(path.join(d, cmd + ext))));

/** What the home page shows, from the install record, the registered projects and this copy of the plugin. */
export function collectHome({ dir = jairusDir(), now = new Date().toISOString(), root = ROOT, claude } = {}) {
  const version = readJson(path.join(root, '.claude-plugin', 'plugin.json'))?.version ?? '';
  const ev = installEvidence({ dir, ...(claude ? { claude } : {}) });
  const record = ev.record;
  const setUp = new Set(ev.tools);

  const projects = readProjects(dir).map((p) => {
    const state = path.join(p.path, '.jairus');
    if (!fs.existsSync(path.join(state, 'jairus.json'))) return { path: p.path, gone: true, added_at: p.added_at };
    let m = null;
    try { m = collect(state, { now, homeUrl: '' }); } catch { m = null; }
    if (!m) return { path: p.path, gone: true, added_at: p.added_at };
    const step = m.journey.find((x) => x.state === 'current');
    const j = readJson(path.join(state, 'jairus.json'));
    return {
      path: p.path,
      name: m.product.name,
      one_liner: m.product.one_liner,
      mode: m.mode,
      percent: m.progress.percent,
      done: m.progress.done,
      total: m.progress.total,
      step: step ? step.label : 'Live',
      next: m.workflow.next,
      blockers: m.workflow.blockers.length,
      open_prelive: m.prelive.filter((x) => x.status === 'open').length,
      setup_todo: m.setup?.todo ?? 0,
      updated_at: m.workflow.updated_at || j?.updated_at || m.activity[0]?.at || '',
      starter_ref: j?.starter?.ref || '',
      page: fs.existsSync(path.join(state, PAGE)) ? fileUrl(path.join(state, PAGE)) : '',
    };
  }).sort((a, b) => Number(Boolean(a.gone)) - Number(Boolean(b.gone)) || String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')));

  const skillsDir = path.join(root, 'skills');
  const commands = fs.existsSync(skillsDir) ? fs.readdirSync(skillsDir).sort().flatMap((n) => {
    const f = path.join(skillsDir, n, 'SKILL.md');
    if (!fs.existsSync(f)) return [];
    const k = frontmatter(fs.readFileSync(f, 'utf8'));
    return [{ name: n, args: k['argument-hint'] ?? '', about: firstSentence(k.description ?? ''), typed_only: k['disable-model-invocation'] === 'true' }];
  }) : [];

  const doctor = readJson(path.join(dir, DOCTOR));
  const tools = TOOL_IDS.map((id) => ({
    id,
    name: TOOLS[id].name,
    set_up: setUp.has(id),
    gets: TOOLS[id].skills ? 'skills' : 'plugin',
    command: id === 'claude' ? '/jairus:<command>' : 'jairus-<command>',
    where: TOOLS[id].skills ? `~/${TOOLS[id].skills}` : 'its plugin cache',
    mcp_file: mcpFiles(id).map((f) => f.file).join(' and '),
    sign_in: TOOLS[id].signIn,
    // this tool's last doctor run, so each tool's state can be picked up where it was left
    doctor: (({ at, ready, failures, next } = {}) => (at ? { at, ready: Boolean(ready), failed: (failures ?? []).length, next: next ?? '' } : null))(doctor?.tools?.[id]),
  }));

  const starterPath = process.env.JAIRUS_STARTER_PATH || '';
  const starter = {
    path: starterPath,
    path_found: Boolean(starterPath && fs.existsSync(path.join(starterPath, 'package.json'))),
    repo: process.env.JAIRUS_STARTER_REPO || '',
  };

  const live = projects.filter((p) => !p.gone);
  const latest = live[0];
  const start = startSteps({ ev, doctor, live });
  const todo = start.find((s) => !s.done && !s.later);
  const next = todo
    ? { title: todo.title, reason: todo.what, step: todo.id, run: todo.terminal ?? '', say: todo.tool ? spell(todo.tool, ev.tools) : [] }
    : { title: latest.next.command ? `${latest.name}: ${String(latest.next.command).replace(/^\/jairus[:-]/, '')}` : latest.name, reason: toolText(latest.next.reason, ev.tools) || 'open its status page to see where it is', project: latest.path, say: latest.next.command ? spell(String(latest.next.command).replace(/^\/jairus[:-]/, ''), ev.tools) : [] };

  return {
    schema: 1,
    generated_at: now,
    version,
    installed: record ? { version: record.version, at: record.installed_at, claude: record.claude ?? null, kit: record.kit ?? '' } : null,
    evidence: { installed: ev.installed, how: ev.how, tools: ev.tools },
    next,
    start,
    accounts: ACCOUNTS,
    lifecycle: phasesFor({ root }),
    stages: stageTable(),
    places: placesFor(`${fwd(dir)}/`),
    projects,
    tools,
    commands,
    starter,
    machine: { node: process.versions.node, git: onPath('git'), platform: `${os.type()} ${os.arch()}` },
  };
}

export const homeStampOf = (model) => crypto.createHash('sha256').update(renderHome({ ...model, generated_at: '' }, '')).digest('hex').slice(0, 16);

/** A tool's last doctor run, for its row: ready or how many to fix, when, and the one next step. */
function doctorCell(d) {
  if (!d) return '<div class="muted">doctor: not run in this tool yet</div>';
  const when = `<time datetime="${esc(d.at)}">${esc(d.at.slice(0, 10))}</time>`;
  return d.ready
    ? `<div class="muted">doctor: ready · ${when}</div>`
    : `<div class="muted">doctor: ${d.failed} to fix · ${when}${d.next ? `<br>next: <code>${esc(d.next)}</code>` : ''}</div>`;
}

function projectCard(p, tools) {
  if (p.gone) {
    return `<article class="panel project gone"><h3>${esc(p.path.split('/').pop())}</h3><p class="muted">Not found at <code>${esc(p.path)}</code>: moved or deleted. Remove it from this list with <code>npx jairus@latest forget "${esc(p.path)}"</code>.</p></article>`;
  }
  const alerts = [];
  if (p.blockers) alerts.push(`<li class="blocker">${p.blockers} blocker${p.blockers > 1 ? 's' : ''}</li>`);
  if (p.setup_todo) alerts.push(`<li class="note">${p.setup_todo} setup step${p.setup_todo > 1 ? 's' : ''} to do on this machine (on its status page)</li>`);
  if (p.open_prelive) alerts.push(`<li class="note">${p.open_prelive} thing${p.open_prelive > 1 ? 's' : ''} to supply before going live</li>`);
  return `<article class="panel project">
  <div class="row"><h3>${esc(p.name)}</h3><span class="pill">${p.mode === 'qa' ? 'QA' : 'DEV'}</span></div>
  ${p.one_liner ? `<p class="muted">${esc(p.one_liner)}</p>` : ''}
  <div class="bar" role="img" aria-label="${p.percent}% done"><span style="width:${p.percent}%"></span></div>
  <div class="row"><span><strong>${p.percent}%</strong> · ${p.done} of ${p.total} cards done</span><span class="muted">Now: ${esc(p.step)}</span></div>
  ${p.next?.command ? howTo(spell(String(p.next.command).replace(/^\/jairus[:-]/, ''), tools)) : ''}
  ${p.next?.reason ? `<p class="muted">${esc(toolText(p.next.reason, tools))}</p>` : ''}
  ${alerts.length ? `<ul class="alerts">${alerts.join('')}</ul>` : ''}
  <div class="row"><span class="muted">${p.updated_at ? `Updated ${when(p.updated_at)}` : ''}</span>${p.page ? `<a href="${esc(p.page)}">Open its status page →</a>` : ''}</div>
  <div class="muted" style="font-size:12.5px"><code>${esc(p.path)}</code>${p.starter_ref ? ` · starter ${esc(p.starter_ref)}` : ''}</div>
</article>`;
}


/** The getting-started checklist: open while a step is left, folded to one line once every required step is done. */
function startPanel(m) {
  const setUp = m.evidence.tools;
  const ico = (s) => (s.done ? '✓' : s.failed ? '!' : s.later ? '·' : String(m.start.indexOf(s) + 1));
  const item = (s) => {
    const cls = s.done ? 'done' : s.failed ? 'failed' : s.id === m.next.step ? 'current' : s.later ? 'later' : 'todo';
    let body = '';
    if (!s.done && s.terminal) body += `<div class="run"><span>In a terminal:</span> ${copyable(s.terminal)}</div>`;
    if (!s.done && s.tool) body += howTo(spell(s.tool, setUp));
    if (s.failures?.length) body += `<ul class="fixes">${s.failures.map((f) => `<li><strong>${esc(f.name)}</strong>: ${esc(f.detail)}${f.fix ? `<div>Fix: <code>${esc(f.fix)}</code></div>` : ''}</li>`).join('')}</ul>`;
    if (s.id === 'accounts') {
      body += `<table class="pre"><thead><tr><th>Account</th><th>Mode</th><th>Used for</th></tr></thead><tbody>${m.accounts.map((a) => `<tr><td><a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.name)}</a></td><td>${a.modes.map((x) => x.toUpperCase()).join(' and ')}</td><td>${esc(a.for)}</td></tr>`).join('')}</tbody></table>`;
    }
    return `<li class="gs ${cls}"><span class="ico" aria-hidden="true">${ico(s)}</span><div><div class="row"><strong>${esc(s.title)}</strong><span class="st">${s.done ? 'done' : s.failed ? 'needs a fix' : s.later ? 'before the environment card' : s.id === m.next.step ? 'next' : ''}</span></div><p class="muted">${esc(s.what)}${s.at ? ` Last run ${when(s.at)}.` : ''}</p>${body}</div></li>`;
  };
  const required = m.start.filter((s) => !s.later);
  const allDone = required.every((s) => s.done);
  const list = `<ol class="getting">${m.start.map(item).join('')}</ol>`;
  // Open while a step is left (a step that breaks later, a doctor failure, opens it again); once done it folds to
  // one line and stays as the record of how this machine was set up. Each product's own setup is on its status page.
  if (allDone) return `<details class="panel start" style="margin-bottom:16px"><summary class="board-head" style="cursor:pointer"><h2 id="start-title">✓ This machine is set up</h2><p>Open for the steps and the accounts each mode needs</p></summary>${list}</details>`;
  return `<section class="panel start" aria-labelledby="start-title" style="margin-bottom:16px"><div class="board-head"><h2 id="start-title">Get started</h2><p>${required.filter((s) => s.done).length} of ${required.length} done · each step ticks itself when it is done</p></div>${list}</section>`;
}



export function renderHome(model, stamp = homeStampOf(model)) {
  const m = model;
  const live = m.projects.filter((p) => !p.gone);
  const yes = (ok, text) => `<span class="tag ${ok ? 'done' : 'open'}">${esc(text)}</span>`;
  return `<!DOCTYPE html>
<html lang="en" data-stamp="${esc(stamp)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="jairus ${esc(m.version)}">
<title>Jairus home</title>
<style>
${STYLE}
</style>
</head>
<body>
<main>
<div class="top">
  <div class="brand"><div class="mark" aria-hidden="true">J</div>
    <div><h1>Jairus</h1><p>Your products, your AI tools and the commands, in one place</p></div></div>
  <div class="meta">
    <span class="pill">v${esc(m.version)}</span>
    <span class="pill">Updated ${when(m.generated_at)}</span>
    <button class="pill live" type="button" aria-pressed="true" title="Refresh this page by itself when something changes"><span class="led"></span><span class="live-text">Live</span></button>
  </div>
</div>

<div class="hero">
  <section class="panel next" aria-labelledby="next-title">
    <div class="eyebrow">What happens next</div>
    <h2 id="next-title">${esc(m.next.title)}</h2>
    <p>${esc(m.next.reason)}</p>
    ${m.next.say?.length ? howTo(m.next.say) : m.next.run ? `<div class="run">${m.next.run.startsWith('npx') ? 'In a terminal, run' : 'In your AI tool, run'} ${copyable(m.next.run)}</div>` : ''}
  </section>
  <section class="panel progress" aria-label="Overview">
    <p><strong>${live.length} product${live.length === 1 ? '' : 's'}</strong>${m.evidence.tools.length} AI tool${m.evidence.tools.length === 1 ? '' : 's'} with jairus<br>${m.commands.length} commands in this build</p>
  </section>
</div>

${startPanel(m)}

<section aria-labelledby="projects-title">
  <div class="board-head"><h2 id="projects-title">Your products</h2><p>Every folder where jairus has run. Each opens its own live status page.</p></div>
  ${m.projects.length ? `<div class="projects">${m.projects.map((p) => projectCard(p, m.evidence.tools)).join('')}</div>`
    : '<div class="panel muted" style="margin-bottom:16px">No product yet: the last step of Get started creates one. It appears here as soon as init starts.</div>'}
</section>

<section class="panel" aria-labelledby="life-title" style="margin-bottom:16px">
  <div class="board-head"><h2 id="life-title">How jairus works</h2><p>Every product goes through three phases. You run each command; agents work only inside a command, and the command stops at every 🚦 gate until you say yes</p></div>
  <div class="phases">${m.lifecycle.map((p) => `<div class="phase"><strong>${esc(p.label)}</strong><p class="muted">${esc(p.about)}</p><ol>${p.steps.map((st) => `<li class="${st.available ? '' : 'planned'}"><code>${esc(st.command)}</code> ${esc(st.makes)}${st.gates?.length ? ` <span class="gates">${st.gates.map((g) => `🚦${esc(g)}`).join(' ')}</span>` : ''}${st.available ? '' : ' <span class="tag acknowledged">planned</span>'}</li>`).join('')}</ol></div>`).join('')}</div>
  <details style="margin-top:12px"><summary>Every stage a card passes: what happens and how it is handed on</summary>
  <table class="pre" style="margin-top:8px"><thead><tr><th>Stage</th><th>What happens</th><th>Hand-off</th></tr></thead><tbody>${m.stages.map((st) => `<tr><td><strong>${esc(st.stage)}</strong>${st.gate_in ? `<div class="muted">reached at ${esc(st.gate_in)}</div>` : ''}</td><td>${esc(st.does)}${st.inside ? `<div class="muted">inside <code>${esc(st.inside)}</code></div>` : ''}</td><td>${st.to ? `→ ${esc(st.to)}${st.command ? ` when you run <code>${esc(st.command)}</code>` : ''}${st.gate ? ` · 🚦 Gate ${esc(st.gate)}` : ''}` : ''}</td></tr>`).join('')}</tbody></table></details>
  <p class="muted" style="font-size:13px;margin:10px 0 0">Each product's status page shows where it is in these phases, what waits on you and which cards are in a command.</p>
</section>

<div class="cols">
  <section class="panel" aria-labelledby="tools-title">
    <h2 id="tools-title">Your AI tools</h2>
    <table class="pre"><thead><tr><th>Tool</th><th>Commands</th><th>Status</th></tr></thead><tbody>
    ${m.tools.map((t) => `<tr><td>${esc(t.name)}<div class="muted">MCP: <code>${esc(t.mcp_file)}</code> · sign in: ${esc(t.sign_in)}</div></td><td><code>${esc(t.command)}</code><div class="muted">${esc(t.gets)} · ${esc(t.where)}</div></td><td>${t.set_up ? yes(true, 'set up') : `<span class="tag acknowledged">not set up</span><div class="muted"><code>npx jairus@latest init --agent ${esc(t.id)}</code></div>`}${doctorCell(t.doctor)}</td></tr>`).join('')}
    </tbody></table>
  </section>
  <section class="panel" aria-labelledby="cmd-title">
    <h2 id="cmd-title">The commands</h2>
    <ul class="checks">${m.commands.map((c) => `<li><span class="ico" aria-hidden="true">›</span><span><strong>${esc(c.name)}</strong>${c.args ? ` <code class="muted">${esc(c.args)}</code>` : ''}<div class="muted" style="font-size:13px">${esc(c.about)}</div></span><span class="st">${c.typed_only ? 'you type it' : ''}</span></li>`).join('')}</ul>
    <p class="muted" style="font-size:13px;margin:10px 0 0">Where you are and what is next: ${spell('help', m.evidence.tools).map((x) => `<code>${esc(x.say)}</code> (${esc(x.where)})`).join(', ')}. "You type it" commands never start on their own.</p>
  </section>
</div>

<div class="cols">
  <section class="panel" aria-labelledby="machine-title">
    <h2 id="machine-title">This machine</h2>
    <ul class="checks">
      <li class="s-${Number(m.machine.node.split('.')[0]) >= 20 ? 'done' : 'failed'}"><span class="ico">${Number(m.machine.node.split('.')[0]) >= 20 ? '✓' : '!'}</span><span>Node.js ${esc(m.machine.node)}</span><span class="st">20 or newer</span></li>
      <li class="s-${m.machine.git ? 'done' : 'failed'}"><span class="ico">${m.machine.git ? '✓' : '!'}</span><span>git</span><span class="st">${m.machine.git ? 'found' : 'not found'}</span></li>
      <li class="s-${m.starter.path_found || m.starter.repo ? 'done' : 'pending'}"><span class="ico">${m.starter.path_found || m.starter.repo ? '✓' : '·'}</span><span>The starter${m.starter.path_found ? `: <code>${esc(m.starter.path)}</code>` : m.starter.repo ? `: <code>${esc(m.starter.repo)}</code>` : ''}</span><span class="st">${m.starter.path_found ? 'local (DEV)' : m.starter.repo ? 'GitHub (QA)' : 'a sibling jairus-starter folder, or JAIRUS_STARTER_PATH'}</span></li>
    </ul>
    <p class="muted" style="font-size:13px;margin:10px 0 0">The full check, with how to fix each item: <code>npx jairus@latest doctor</code>.</p>
  </section>
  <section class="panel" aria-labelledby="keep-title">
    <h2 id="keep-title">Keep jairus up to date</h2>
    <ul class="checks">
      <li><span class="ico">↻</span><span><code>npx jairus@latest update</code><div class="muted" style="font-size:13px">every tool, to the latest version; restart them afterwards</div></span><span></span></li>
      <li><span class="ico">?</span><span><code>npx jairus@latest status</code><div class="muted" style="font-size:13px">what is installed, where</div></span><span></span></li>
      <li><span class="ico">×</span><span><code>npx jairus@latest uninstall</code><div class="muted" style="font-size:13px">removes exactly what jairus wrote; your projects stay as they are</div></span><span></span></li>
    </ul>
    ${m.installed ? `<p class="muted" style="font-size:13px;margin:10px 0 0">Installed v${esc(m.installed.version)} ${when(m.installed.at)}${m.installed.claude ? ` · Claude Code plugin from <code>${esc(m.installed.claude.marketplace)}</code>` : ''}</p>` : ''}
  </section>
</div>

<section class="panel" aria-labelledby="places-title" style="margin-bottom:16px">
  <h2 id="places-title">Where things live</h2>
  <table class="pre"><thead><tr><th>Where</th><th>What</th><th>Kept</th></tr></thead><tbody>${m.places.map((p) => `<tr><td><code>${esc(p.where)}</code></td><td>${esc(p.what)}</td><td>${esc(p.kept)}</td></tr>`).join('')}</tbody></table>
</section>

<footer><span>Generated by Jairus v${esc(m.version)} on this machine. Local only: names, paths and stages, never a secret.</span><span>${esc(m.machine.platform)}</span></footer>
</main>
${liveScript(HOME_STAMP, 'jairus-home-scroll')}
${COPY_SCRIPT}
</body>
</html>
`;
}

/** Write the home page and its stamp into `dir` (~/.jairus). Returns the page's path. */
export function writeHome({ dir = jairusDir(), ...opts } = {}) {
  const model = collectHome({ dir, ...opts });
  const stamp = homeStampOf(model);
  fs.mkdirSync(dir, { recursive: true });
  const page = homePage(dir);
  fs.writeFileSync(`${page}.tmp`, renderHome(model, stamp));
  fs.renameSync(`${page}.tmp`, page);
  fs.writeFileSync(path.join(dir, HOME_STAMP), `window.__jairusStamp = ${JSON.stringify(stamp)};\n`);
  return page;
}

/** Register `project` (when given) and regenerate the home page. Never throws: the page is a view. Used by pages.mjs. */
export function refreshHome({ dir = jairusDir(), project } = {}) {
  try {
    if (project) registerProject(project, { dir });
    return writeHome({ dir });
  } catch { return null; }
}

/** Open a local page in the default browser; false when it could not be started. */
export async function openPage(file) {
  const { spawn } = await import('node:child_process');
  const [cmd, args] = process.platform === 'win32' ? ['explorer.exe', [file]] : process.platform === 'darwin' ? ['open', [file]] : ['xdg-open', [file]];
  try {
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    child.unref();
    return true;
  } catch { return false; }
}
