// The status page of a product: .jairus/dashboard.html, rendered from the .jairus/ state files for anyone on the
// team, technical or not. Read only: it shows what the state files already hold (names and stages, never a value),
// and the build never depends on it. Every state write regenerates it (refresh), and the page reloads itself when
// the state changes, from a plain file with no server: it polls the small dashboard-stamp.js written beside it.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { STAGES, parseIntent } from './jairus.mjs';
import { readRequirements } from './requirements.mjs';
import { status as projectStatus } from './state.mjs';
import { COPY_SCRIPT, STYLE, copyable, esc, howTo, liveScript, when } from './page.mjs';
import { ACCOUNTS, ROOT, homeUrlIfAny, hooksStatus, installEvidence, mcpStatus, spell, toolText } from './machine.mjs';
import { GATED, handoffOf, phasesFor, shipped } from './lifecycle.mjs';

export const PAGE = 'dashboard.html';
export const STAMP = 'dashboard-stamp.js';

export const FOUNDATION_STEPS = [
  ['F0', 'Your machine is ready'],
  ['F1', 'Product idea approved'],
  ['F2', 'Resource plan approved'],
  ['F3', 'Project created from the starter'],
  ['F4', 'Build proven'],
  ['F5', 'Database project'],
  ['F6', 'Environment settings'],
  ['F7', 'Payments'],
  ['F8', 'Hosting'],
  ['F9', 'Automated checks (CI)'],
  ['F10', 'First release'],
  ['F-VERIFY', 'Everything verified'],
];

const STEP_WORDS = { done: 'Done', deferred: 'Later: on the checklist', skipped: 'Not needed in this mode', failed: 'Needs attention', pending: 'Not started' };

export const STAGE_WORDS = {
  Backlog: 'Planned, not started',
  Design: 'Being designed',
  'Design Approved': 'Design approved',
  Develop: 'Being built',
  Review: 'Being reviewed',
  'Review Passed': 'Reviewed and merged',
  Deploy: 'Being released',
  Done: 'Done',
};

const TYPE_WORDS = {
  bootstrap: 'Setup', environment: 'Services', branding: 'Branding', feature: 'Feature', config: 'Settings',
  upgrade: 'Starter upgrade', bug: 'Bug fix', change: 'Change', 'starter-gap': 'Starter request',
};
const RESERVED_TITLES = { bootstrap: 'Project setup', environment: 'Services and environment', branding: 'Branding' };
const BUILD_TYPES = new Set(['branding', 'feature', 'config', 'upgrade', 'bug', 'change']);
const FINISHED = new Set(['Review Passed', 'Deploy', 'Done']);

/**
 * What working on this product needs on this machine, checked against the product folder (the page is per machine:
 * gitignored and rebuilt locally): jairus in an AI tool, the mode's MCP servers in each tool's file, the secret scan in
 * this clone and each app's env file. Names and presence only, never a value.
 */
export function machineSetup(projectDir, mode, ev = installEvidence()) {
  const mcp = mcpStatus(projectDir, mode, ev.tools);
  const bad = mcp.tools.filter((t) => !t.ok);
  const mcpDone = mcp.tools.length > 0 && !bad.length;
  const steps = [
    { id: 'tool', title: 'jairus in your AI tool', done: ev.installed,
      what: ev.installed ? `Found through ${ev.how}${ev.tools.length ? `: ${ev.tools.map((id) => mcp.tools.find((t) => t.id === id)?.name ?? id).join(', ')}` : ''}.` : 'Not found on this machine yet.',
      terminal: ev.installed ? '' : 'npx jairus@latest init' },
    { id: 'mcp', title: `This product's MCP servers: ${mcp.servers.join(', ')}`, done: mcpDone,
      what: mcpDone ? `In ${mcp.tools.map((t) => t.file).join(', ')}. Sign in once per tool; a server added while the tool runs loads after a restart.`
        : !mcp.tools.length ? 'No AI tool has its MCP file in this product yet.'
          : bad.map((t) => (t.problem ? `${t.file} (${t.name}): ${t.problem}` : `${t.file} (${t.name}) lacks ${t.missing.join(', ')}`)).join('; ') + '.',
      terminal: mcpDone || bad.some((t) => t.problem) ? '' : 'npx jairus@latest mcp', sign_in: mcp.tools },
  ];
  const hooks = hooksStatus(projectDir);
  if (hooks.repo) {
    steps.push({ id: 'hooks', title: 'The secret scan in this clone', done: !hooks.problems.length,
      what: hooks.problems.length ? `${hooks.problems.join('; ')}. Git keeps hooks per clone, so each clone installs them once.` : 'Every commit and push is scanned for likely secrets.',
      terminal: hooks.problems.length ? 'npx jairus@latest hooks' : '' });
  }
  const appsDir = path.join(projectDir, 'apps');
  const apps = fs.existsSync(appsDir) ? fs.readdirSync(appsDir).filter((a) => fs.existsSync(path.join(appsDir, a, '.env.example'))) : [];
  if (apps.length) {
    const missing = apps.filter((a) => !fs.existsSync(path.join(appsDir, a, '.env.local')));
    steps.push({ id: 'env', title: 'Each app\'s env file', done: !missing.length, what: missing.length ? `No .env.local in ${missing.map((a) => `apps/${a}`).join(', ')}: copy its .env.example, then fill the names listed under Before going live. Never commit it.` : `${apps.length} app${apps.length > 1 ? 's have' : ' has'} its .env.local (gitignored). What still has to be filled is under Before going live.` });
  }
  return { tools: ev.tools, servers: mcp.servers, steps, todo: steps.filter((x) => !x.done).length, accounts: ACCOUNTS.filter((a) => a.modes.includes(mode === 'qa' ? 'qa' : 'dev')) };
}

const pluginVersion = () => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8')).version ?? '';
  } catch { return ''; }
};

/** `<UTC time> · <command> · <card or —> · <event> · next: <next>` → an entry; anything else is skipped. */
export function parseJournal(text, limit = 25) {
  const out = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const parts = line.split(' · ');
    if (parts.length < 5 || !/^\d{4}-\d\d-\d\dT/.test(parts[0]) || !parts.at(-1).startsWith('next:')) continue;
    out.push({ at: parts[0], command: parts[1], card: parts[2] === '—' ? '' : parts[2], event: parts.slice(3, -1).join(' · '), next: parts.at(-1).slice(5).trim().replace(/^—$/, '') });
  }
  return out.reverse().slice(0, limit);
}

/** Everything the page shows, from the files in a `.jairus/` folder. Null when there is no project there. */
export function collect(dir, { version = pluginVersion(), now = new Date().toISOString(), homeUrl = homeUrlIfAny() } = {}) {
  const read = (f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch { return null; } };
  const json = (f) => { const t = read(f); if (t === null) return null; try { return JSON.parse(t); } catch { return null; } };
  const j = json('jairus.json');
  let intent = null;
  try { const t = read('INTENT.md'); if (t !== null) intent = parseIntent(t); } catch { intent = null; }
  if (!j && !intent) return null;

  const backlog = json('product-backlog.json');
  const prelive = json('prelive.json');
  const s = j ? projectStatus(j, backlog) : { mode: intent?.mode ?? 'dev', foundation: 'pending', workflow: { phase: 'start', current: 'interview in progress', next: { command: 'init', reason: 'finish the interview that writes the intent' }, blockers: [] }, notes: [] };
  const features = Object.fromEntries((Array.isArray(intent?.features) ? intent.features : []).filter((f) => f?.name).map((f) => [f.name, f]));
  const unblocked = new Set(s.backlog?.unblocked ?? []);

  const cards = [];
  if (backlog?.cards) {
    for (const name of backlog.order ?? Object.keys(backlog.cards)) {
      const c = backlog.cards[name];
      if (!c) continue;
      const f = features[name];
      const waiting = (c.depends_on ?? []).filter((d) => !FINISHED.has(backlog.cards[d]?.stage));
      cards.push({
        name,
        title: f?.display_name || c.title || RESERVED_TITLES[name] || (c.type === 'upgrade' ? `Upgrade the starter to ${c.target_ref ?? ''}`.trim() : name.replace(/^gap-/, '').replace(/-/g, ' ')),
        type: c.type,
        type_label: TYPE_WORDS[c.type] ?? c.type,
        stage: c.stage,
        stage_label: STAGE_WORDS[c.stage] ?? c.stage,
        plugin: c.plugin ?? '',
        plan: f?.plan ?? '',
        description: f?.description ?? (c.type === 'starter-gap' ? 'A gap in the starter itself: it is fixed in the starter, never patched in this product.' : ''),
        out_of_scope: Array.isArray(f?.out_of_scope) ? f.out_of_scope : [],
        depends_on: c.depends_on ?? [],
        waiting_on: c.type === 'starter-gap' ? [] : waiting,
        ready: unblocked.has(name),
        history: c.history ?? [],
      });
    }
  }

  const work = cards.filter((c) => c.type !== 'starter-gap');
  const done = work.filter((c) => c.stage === 'Done').length;
  const built = cards.filter((c) => BUILD_TYPES.has(c.type));
  const builtDone = built.filter((c) => FINISHED.has(c.stage)).length;
  const steps = j?.project?.foundation?.steps ?? {};
  const cardDone = (n) => cards.find((c) => c.name === n)?.stage === 'Done';
  const mode = s.mode ?? 'dev';
  const journey = [
    { id: 'idea', label: 'Product idea', detail: intent?.status === 'bootstrapped' || steps.F1?.step === 'done' ? 'approved' : 'interview', done: intent?.status === 'bootstrapped' || steps.F1?.step === 'done' },
    { id: 'plan', label: 'Plan', detail: backlog?.status === 'approved' ? `${work.length} cards` : 'not planned yet', done: backlog?.status === 'approved' },
    { id: 'setup', label: 'Project setup', detail: cardDone('bootstrap') ? 'built and proven' : 'starter, build proof', done: cardDone('bootstrap') },
    { id: 'services', label: 'Services', detail: cardDone('environment') ? 'connected' : 'database, env settings', done: cardDone('environment') },
    { id: 'build', label: 'Features', detail: built.length ? `${builtDone} of ${built.length} built` : 'none yet', done: built.length > 0 && builtDone === built.length },
    { id: 'release', label: 'Live', detail: mode === 'qa' ? 'staging, production' : 'after publishing', done: mode === 'qa' && work.length > 0 && done === work.length },
  ];
  const current = journey.findIndex((x) => !x.done);
  journey.forEach((x, i) => { x.state = x.done ? 'done' : i === current ? 'current' : 'upcoming'; });

  // The hand-off of every card (rules/transitions.md through lifecycle.mjs) and where the product is in the lifecycle.
  const have = shipped();
  const history = parseJournal(read('journal.md'), Infinity);
  for (const c of cards) c.handoff = handoffOf(c, { mode, have, last: history.find((e) => e.card === c.name) ?? null });
  const ev = installEvidence();
  const phase = !(cardDone('bootstrap') && cardDone('environment')) ? 'start' : built.length && builtDone === built.length ? 'release' : 'build';
  const lifecycle = {
    phases: phasesFor({ current: phase }),
  };

  const model = {
    schema: 1,
    generated_at: now,
    plugin_version: version,
    home_url: homeUrl ?? '',
    product: {
      name: intent?.display_name || j?.project?.name || intent?.project_name || 'Your product',
      one_liner: intent?.one_liner ?? '',
      project_name: j?.project?.name || intent?.project_name || '',
    },
    mode,
    workflow: { phase: s.workflow?.phase ?? '', current: s.workflow?.current ?? '', next: { command: s.workflow?.next?.command ?? '', reason: s.workflow?.next?.reason ?? '' }, blockers: s.workflow?.blockers ?? [], updated_at: s.workflow?.updated_at ?? '' },
    journey,
    progress: { done, total: work.length, percent: work.length ? Math.round((100 * done) / work.length) : 0 },
    foundation: {
      status: j?.project?.foundation?.status ?? 'pending',
      scope: j?.project?.foundation?.scope ?? '',
      steps: FOUNDATION_STEPS.map(([id, label]) => ({ id, label, status: steps[id]?.step ?? 'pending', at: steps[id]?.at ?? '', ref: steps[id]?.ref ?? '' })),
    },
    backlog: backlog ? { status: backlog.status ?? 'approved', unblocked: [...unblocked] } : null,
    cards,
    prelive: (Array.isArray(prelive?.items) ? prelive.items : []).map((i) => ({ id: i.id, what: i.what, kind: i.kind, before: i.before, status: i.status, note: i.note ?? '' })),
    activity: history.slice(0, 25),
    notes: s.notes ?? [],
    tools: ev.tools,
    setup: j ? machineSetup(path.dirname(path.resolve(dir)), mode, ev) : null,
    run: runLocally(path.dirname(path.resolve(dir)), cardDone('environment')),
    lifecycle,
  };
  return model;
}

/** Running the apps locally, read from the starter copy itself (nothing about a starter is hardcoded here): ready once
 *  the environment card is Done (the database and sign-in are set up then); each app's local address from the
 *  `<APP>_URL=http://localhost:…` lines of the committed env examples; the first admin's login names and env file from
 *  the section the starter calls "first admin". Names only: no env file is read. */
function runLocally(productDir, ready) {
  const req = readRequirements(productDir);
  const apps = [];
  for (const ex of req.examples) {
    let text = '';
    try { text = fs.readFileSync(path.join(productDir, ...ex.split('/')), 'utf8'); } catch { continue; }
    for (const m of text.matchAll(/^([A-Z]+)_URL=(http:\/\/localhost:\d+)\/?\s*$/gm)) {
      if (m[1] === 'APP' || apps.some((x) => x.url === m[2])) continue;
      apps.push({ name: m[1][0] + m[1].slice(1).toLowerCase(), url: m[2] });
    }
  }
  const admin = req.sections.find((s) => /first admin/i.test(s.name));
  return { ready, apps, login: admin ? { names: admin.vars.map((v) => v.name), file: admin.envFiles?.[0] ?? '' } : null };
}

/** A hash of exactly what the page shows (not when it was generated): the page reloads only when this changes. */
export const stampOf = (model) => crypto.createHash('sha256').update(render({ ...model, generated_at: '' }, '')).digest('hex').slice(0, 16);

// ---------- HTML ----------
const plainCommand = (cmd) => String(cmd ?? '').replace(/^\/jairus[:-]/, '');

function stageTrack(stage) {
  const at = STAGES.indexOf(stage);
  return `<ol class="track" aria-label="Stage ${at + 1} of ${STAGES.length}: ${esc(stage)}">${STAGES.map((st, i) => `<li class="${i < at ? 'past' : i === at ? 'now' : ''}" title="${esc(st)}${GATED[st] ? ` (${GATED[st]}: needs your approval)` : ''}"></li>`).join('')}</ol>`;
}

/** One card as one row: what it is, where it is on its stages, and who has it next. Details fold away. */
function cardRow(c, tools) {
  const status = c.type === 'starter-gap' ? '<span class="flag gap">Fixed in the starter (core)</span>'
    : c.stage === 'Backlog' ? (c.ready ? '<span class="flag ready">Ready to start</span>' : `<span class="flag wait">Waiting on ${esc(c.waiting_on.join(', '))}</span>`)
      : `<span class="flag stage">${esc(c.stage_label)}</span>`;
  const h = c.handoff;
  const say = h?.command ? spell(h.command, tools).map((x) => x.say).join(' or ') : '';
  const text = h ? (say ? h.text.replace(new RegExp(`\\b${h.command}\\b`), say) : h.text) : '';
  const hand = h && !['done', 'waiting', 'starter'].includes(h.who)
    ? `<div class="handoff who-${esc(h.who)}${h.available === false ? ' planned' : ''}"><span>${h.who === 'command' ? 'In a command' : 'You'}</span>${esc(text)}</div>` : '';
  const chips = [`<span class="chip type-${esc(c.type)}">${esc(c.type_label)}</span>`];
  if (c.plugin) chips.push(`<span class="chip quiet" title="The plugin this feature lives in">${esc(c.plugin)}</span>`);
  if (c.plan && c.plan !== 'all') chips.push(`<span class="chip quiet" title="Plan tier">${esc(c.plan)}</span>`);
  const detail = [];
  if (c.description) detail.push(`<p>${esc(c.description)}</p>`);
  if (c.out_of_scope.length) detail.push(`<p class="muted"><strong>Not included:</strong> ${esc(c.out_of_scope.join('; '))}</p>`);
  if (c.depends_on.length) detail.push(`<p class="muted"><strong>Needs first:</strong> ${esc(c.depends_on.join(', '))}</p>`);
  if (c.history.length) detail.push(`<ul class="history">${c.history.map((x) => `<li><span>${esc(x.stage)}</span> ${when(x.at)}</li>`).join('')}</ul>`);
  return `<li class="crow ${c.stage === 'Done' ? 'is-done' : ''}" id="card-${esc(c.name)}">
  <div class="c-what"><strong>${esc(c.title)}</strong><div class="chips">${chips.join('')}</div></div>
  <div class="c-stage">${stageTrack(c.stage)}</div>
  <div class="c-next">${status}${hand}</div>
  ${detail.length ? `<details class="c-more"><summary>Details</summary>${detail.join('')}</details>` : ''}
</li>`;
}

const STEP_ICON = { done: '✓', deferred: '⏳', skipped: '–', failed: '!', pending: '·' };

/** Everything that waits on the human, once: blockers, things to supply now, machine setup, cards in their hands. */
function waitingOnYou(m) {
  const t = m.tools ?? [];
  const items = [];
  for (const b of m.workflow.blockers) items.push(`<li class="blocker"><strong>Blocked:</strong> ${esc(toolText(b, t))}</li>`);
  const due = BEFORE_ORDER.find((b) => m.prelive.some((p) => p.status === 'open' && p.before === b));
  // A blocker that already names every value of an item says it once.
  const named = (p) => (p.what.split(':').pop() ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const saidByBlocker = (p) => named(p).length > 0 && named(p).every((n) => m.workflow.blockers.some((b) => b.includes(n)));
  for (const p of m.prelive.filter((x) => x.status === 'open' && x.before === due && due === 'develop' && !saidByBlocker(x))) {
    items.push(`<li class="supply"><strong>Put in the env file yourself:</strong> ${esc(p.what)}</li>`);
  }
  const later = m.prelive.filter((p) => p.status === 'open' && !(p.before === due && due === 'develop')).length;
  if (later) items.push(`<li><a href="#pre-title">${later} more to supply later</a>, before ${esc(m.prelive.find((p) => p.status === 'open' && !(p.before === due && due === 'develop'))?.before ?? 'going live')}</li>`);
  if (m.setup?.todo) items.push(`<li><a href="#machine-title">${m.setup.todo} setup step${m.setup.todo > 1 ? 's' : ''} on this machine</a></li>`);
  for (const n of m.notes) items.push(`<li class="note">${esc(toolText(n, t))}</li>`);
  const nextName = plainCommand(m.workflow.next.command);
  for (const c of m.cards.filter((x) => x.handoff?.who === 'you' && x.handoff.available && x.stage !== 'Backlog' && x.handoff.command !== nextName)) {
    items.push(`<li><strong>${esc(c.title)}</strong>: ${esc(c.handoff.text)}</li>`);
  }
  for (const c of m.cards.filter((x) => x.handoff?.who === 'command')) items.push(`<li><strong>In a command:</strong> ${esc(c.title)} — ${esc(c.handoff.text)}</li>`);
  return items;
}
const BEFORE_ORDER = ['develop', 'qa', 'deploy'];

const sayOf = (cmd, t) => spell(cmd, t).map((s) => copyable(s.say)).join(' <span class="muted">or</span> ');

/** A handful of fixed instructions for whoever lost track, in any session and any tool. */
function guidePanel(m) {
  const t = m.tools ?? [];
  const next = plainCommand(m.workflow.next.command);
  return `<section class="panel guide" aria-labelledby="guide-title"><h2 id="guide-title">Lost? Get back on track</h2>
  <ol>
    <li><strong>Where am I, what is next?</strong> Ask your AI tool, in this folder: ${sayOf('help', t)}</li>
    <li><strong>Carry on.</strong> Run the step at the top${next ? ` (${sayOf(next, t)})` : ''}. Every command resumes where it stopped, so running it again is safe.</li>
    <li><strong>Something broken on this machine</strong> (a tool, a sign-in, the registry)? ${sayOf('doctor', t)} lists each problem with its fix.</li>
    <li><strong>Never paste a secret</strong> (a key, a password, a connection string) into the chat. Put it in the env file the step names; this page shows names only.</li>
    <li><strong>New session or another tool?</strong> Open this folder and ask for help: the state lives in <code>.jairus/</code>, versioned with the product, so nothing is lost.</li>
    <li><strong>Page out of date</strong> after a hand edit? ${sayOf('dashboard', t)} rebuilds it.</li>
  </ol></section>`;
}

/** How to run the apps locally, or why not yet. */
function runPanel(m) {
  const r = m.run;
  if (!r) return '';
  const appLine = (a) => `<li><strong>${esc(a.name)}</strong> <a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.url)}</a>${/portal/i.test(a.name) ? ': create a member account at <code>/sign-up</code>' : ''}${/admin/i.test(a.name) && r.login ? `: sign in with ${r.login.names.map((n) => `<code>${esc(n)}</code>`).join(' and ')}; open <code>${esc(r.login.file)}</code> yourself to read them` : ''}.</li>`;
  const body = r.ready
    ? `<ol>
    <li>In a terminal, in the product folder: ${copyable('pnpm dev')}</li>
    ${r.apps.map(appLine).join('')}
    <li>Emails (verify, reset, invitations) are not sent locally: they appear in the <code>pnpm dev</code> terminal.</li>
    <li>After <code>pnpm install</code> or a core update, restart <code>pnpm dev</code>.</li>
  </ol>`
    : `<p><strong>Not yet.</strong> The apps start, but nobody can sign in until the <a href="#card-environment">Services and environment</a> card is Done: it sets up the database and sign-in and creates your admin account. Finish the step at the top first.</p>`;
  return `<section class="panel run-apps" aria-labelledby="run-title"><h2 id="run-title">Run the apps ${r.ready ? '<span class="tag done">ready</span>' : '<span class="tag open">not yet</span>'}</h2>${body}</section>`;
}

/** "Your machine for this product": the onboarding that stays with the product, for you and for a teammate. */
function machinePanel(m) {
  const su = m.setup;
  const item = (x, i) => {
    let body = '';
    if (x.terminal) body += `<div class="run"><span>In a terminal, in this folder:</span> ${copyable(x.terminal)}</div>`;
    if (x.id === 'mcp' && x.sign_in.length) body += `<ul class="signin">${x.sign_in.map((tool) => `<li><strong>${esc(tool.name)}</strong>: ${esc(tool.sign_in)}</li>`).join('')}</ul>`;
    return `<li class="gs ${x.done ? 'done' : 'todo'}"><span class="ico" aria-hidden="true">${x.done ? '✓' : i + 1}</span><div><div class="row"><strong>${esc(x.title)}</strong><span class="st">${x.done ? 'done' : 'to do'}</span></div><p class="muted">${esc(x.what)}</p>${body}</div></li>`;
  };
  const accounts = `<li class="gs later"><span class="ico" aria-hidden="true">·</span><div><div class="row"><strong>Accounts for ${m.mode === 'qa' ? 'QA' : 'DEV'}</strong><span class="st">you sign in from your tool</span></div><p class="muted">${su.accounts.map((a) => `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.name)}</a> (${esc(a.for)})`).join(' · ')}. No key is ever pasted into the chat.</p></div></li>`;
  const inner = `<ol class="getting">${su.steps.map(item).join('')}${accounts}</ol>
  <details style="margin-top:10px"><summary>A teammate joining this product</summary>
    <ol class="join"><li>Clone the repository.</li><li>In the clone: ${copyable('npx jairus@latest init')}<div class="muted">it sets jairus up in their AI tools, writes this product's MCP servers for those tools and installs the secret scan</div></li><li>Restart the AI tool, sign in to the servers, then ask where things are:${howTo(spell('help', su.tools))}</li></ol>
  </details>`;
  const head = `<h2 id="machine-title">Your machine for this product ${su.todo ? `<span class="tag open">${su.todo} to do</span>` : '<span class="tag done">ready</span>'}</h2>`;
  // Same place on the page either way: open while something is left, folded once this clone is ready.
  return su.todo
    ? `<section class="panel start" aria-labelledby="machine-title" style="margin-bottom:16px"><div class="board-head">${head}<p>Checked against this folder each time the page is rebuilt</p></div>${inner}</section>`
    : `<details class="panel start" style="margin-bottom:16px"><summary>${head}</summary>${inner}</details>`;
}

export function render(model, stamp = stampOf(model)) {
  const m = model;
  const t = m.tools ?? [];
  const next = m.workflow.next;
  const openPre = m.prelive.filter((p) => p.status === 'open');
  const closedPre = m.prelive.filter((p) => p.status !== 'open');
  const modeLabel = m.mode === 'qa' ? 'Team and cloud (QA)' : 'Local development (DEV)';
  const journey = m.journey.map((x, i) => `<li class="step ${x.state}"><span class="dot">${x.state === 'done' ? '✓' : i + 1}</span><span class="label">${esc(x.label)}</span><span class="detail">${esc(x.detail)}</span></li>`).join('');
  const phase = m.lifecycle?.phases.find((p) => p.state === 'current');
  const waiting = waitingOnYou(m);
  const preRow = (p) => `<tr><td>${esc(p.what)}${p.note ? `<div class="muted">${esc(p.note)}</div>` : ''}</td><td>${esc(p.before)}</td><td><span class="tag ${esc(p.status)}">${esc(p.status)}</span></td></tr>`;
  const preTable = (rows) => `<table class="pre"><thead><tr><th>What (by name; never a value)</th><th>Needed before</th><th>Status</th></tr></thead><tbody>${rows.map(preRow).join('')}</tbody></table>`;
  const recent = m.activity.slice(0, 5);
  const older = m.activity.slice(5);
  const actItem = (a) => `<li><span class="when">${when(a.at)}</span><span class="what"><strong>${esc(plainCommand(a.command))}</strong>${a.card ? ` · ${esc(a.card)}` : ''} — ${esc(a.event)}${a.next ? `<div class="then">Next: ${esc(toolText(a.next, t))}</div>` : ''}</span></li>`;

  return `<!DOCTYPE html>
<html lang="en" data-stamp="${esc(stamp)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="jairus ${esc(m.plugin_version)}">
<title>${esc(m.product.name)} · Jairus status</title>
<style>
${STYLE}
${DASH_STYLE}
</style>
</head>
<body>
<main>
<div class="top">
  <div class="brand"><div class="mark" aria-hidden="true">${esc((m.product.name.trim()[0] ?? 'J').toUpperCase())}</div>
    <div><h1>${esc(m.product.name)}</h1>${m.product.one_liner ? `<p>${esc(m.product.one_liner)}</p>` : ''}</div></div>
  <div class="meta">
    <span class="pill" title="How this product is built">${esc(modeLabel)}</span>
    ${phase ? `<span class="pill" title="Start, Build, Release: see How jairus works on the home page">Phase: ${esc(phase.label)}</span>` : ''}
    ${m.home_url ? `<a class="pill" href="${esc(m.home_url)}" title="Every jairus product on this machine, how jairus works and your AI tools">All products</a>` : ''}
    <span class="pill">Updated ${when(m.generated_at)}</span>
    <button class="pill live" type="button" aria-pressed="true" title="Refresh this page by itself when the product changes"><span class="led"></span><span class="live-text">Live</span></button>
  </div>
</div>

<section class="panel next do-next" aria-labelledby="next-title">
  <div class="eyebrow">What to do now</div>
  <h2 id="next-title">${next.command ? esc(plainCommand(next.command)) : 'Nothing recorded yet'}</h2>
  ${next.reason ? `<p class="why">${esc(toolText(next.reason, t))}</p>` : ''}
  ${next.command ? howTo(spell(plainCommand(next.command), t)) : ''}
  ${waiting.length ? `<h3 class="sub">Waiting on you first <span class="tag open">${waiting.length}</span></h3><ul class="alerts">${waiting.join('')}</ul>` : '<p class="muted ok-line">Nothing else waits on you. Every approval is yours: the command stops at each 🚦 gate for your yes.</p>'}
</section>

<div class="panel journey-wrap"><ol class="journey" aria-label="Where the product is">${journey}</ol>
  <p class="count-line"><strong>${m.progress.done} of ${m.progress.total}</strong> cards done${m.workflow.current ? ` · last step: ${esc(m.workflow.current)}` : ''}</p></div>

<div class="cols">
${guidePanel(m)}
${runPanel(m)}
</div>

<section class="panel" aria-labelledby="board-title">
  <div class="board-head"><h2 id="board-title">The board</h2><p>One row per card, in build order. The bar is its ${STAGES.length} stages; the right side says who has it next.</p></div>
  ${m.cards.length ? `<ul class="rows">${m.cards.map((c) => cardRow(c, t)).join('')}</ul>` : '<p class="muted">The board is planned after the product idea is approved.</p>'}
</section>

<details class="panel fold" ${openPre.length ? 'open' : ''}><summary><h2 id="pre-title">Before going live ${openPre.length ? `<span class="tag open">${openPre.length} open</span>` : '<span class="tag done">nothing open</span>'}</h2></summary>
  ${openPre.length ? preTable(openPre) : '<p class="muted">Nothing to supply. Settings and accounts you still need to provide appear here (by name; values never do).</p>'}
  ${closedPre.length ? `<details class="inner"><summary>${closedPre.length} done or set aside</summary>${preTable(closedPre)}</details>` : ''}
</details>

<details class="panel fold"><summary><h2 id="setup-title">Setup steps <span class="tag ${m.foundation.steps.some((s) => s.status === 'failed') ? 'failed' : 'done'}">${m.foundation.steps.filter((s) => s.status === 'done').length} of ${m.foundation.steps.length} done${m.foundation.steps.some((s) => s.status === 'failed') ? ` · ${m.foundation.steps.filter((s) => s.status === 'failed').map((s) => s.id).join(', ')} needs attention` : ''}</span></h2></summary>
  <ul class="checks">${m.foundation.steps.map((st) => `<li class="s-${esc(st.status)}"><span class="ico" aria-hidden="true">${STEP_ICON[st.status] ?? '·'}</span><span><span class="id">${esc(st.id)}</span>${esc(st.label)}</span><span class="st" title="${esc(st.ref)}">${esc(STEP_WORDS[st.status] ?? st.status)}</span></li>`).join('')}</ul>
</details>

${m.setup ? machinePanel(m) : ''}

<details class="panel fold"><summary><h2 id="activity-title">Recent activity</h2></summary>
  ${recent.length ? `<ul class="timeline">${recent.map(actItem).join('')}</ul>${older.length ? `<details class="inner"><summary>${older.length} earlier</summary><ul class="timeline">${older.map(actItem).join('')}</ul></details>` : ''}` : '<p class="muted">No activity yet.</p>'}
</details>

<footer><span>Generated by Jairus${m.plugin_version ? ` v${esc(m.plugin_version)}` : ''} from the product's <code>.jairus/</code> folder, on this machine. Read only, and it never holds a secret.</span><span>${esc(m.product.project_name)}</span></footer>
</main>
${liveScript(STAMP, 'jairus-dashboard-scroll')}
${COPY_SCRIPT}
</body>
</html>
`;
}

const DASH_STYLE = `.tag.failed{background:var(--bad-soft);color:var(--bad)}
.do-next{margin-bottom:16px}.do-next h2{font-size:28px}.do-next .why{font-size:15px;margin:6px 0 12px}
.do-next h3.sub{font-size:14px;margin:18px 0 8px;color:var(--ink)}.alerts li.supply{background:var(--warn-soft);border-left:3px solid var(--warn)}
.ok-line{margin-top:14px}.journey-wrap{margin-bottom:16px}.journey-wrap .journey{border:0;box-shadow:none;padding:0;margin:0}
.count-line{margin:10px 0 0;color:var(--muted);font-size:13px;text-align:right}
.guide ol,.run-apps ol{margin:6px 0 0;padding-left:20px;display:grid;gap:9px;font-size:14px}.guide code.cp,.run-apps code.cp{font-size:12.5px}
.rows{list-style:none;margin:0;padding:0}.crow{display:grid;grid-template-columns:minmax(200px,1.3fr) minmax(140px,1fr) minmax(220px,1.4fr);gap:6px 18px;align-items:center;padding:12px 4px;border-top:1px solid var(--line)}
.crow:first-child{border-top:0}.crow.is-done .c-what strong{color:var(--muted)}.crow .chips{margin-top:4px}.crow .track{margin:0}.crow .handoff{margin-top:6px}
.crow .c-more{grid-column:1/-1;font-size:13px}.crow .c-more summary{color:var(--muted);cursor:pointer}
details.fold{margin-bottom:16px}details.fold>summary{cursor:pointer;list-style:none}details.fold>summary::-webkit-details-marker{display:none}
details.fold>summary h2{display:inline-flex;align-items:center;gap:8px;margin:0}details.fold>summary::before{content:'▸';margin-right:8px;color:var(--muted)}details.fold[open]>summary::before{content:'▾'}
details.fold[open]>summary{margin-bottom:12px}details.inner{margin-top:12px}details.inner>summary{cursor:pointer;color:var(--muted);font-size:13px}
@media (max-width:860px){.crow{grid-template-columns:1fr}.count-line{text-align:left}}`;

/** Write the page, its stamp and a .gitignore for both into `dir`. Returns the page's path, or null without a project. */
export function writeDashboard(dir, opts = {}) {
  const model = collect(dir, opts);
  if (!model) return null;
  const stamp = stampOf(model);
  const page = path.join(dir, PAGE);
  const tmp = `${page}.tmp`;
  fs.writeFileSync(tmp, render(model, stamp));
  fs.renameSync(tmp, page);
  fs.writeFileSync(path.join(dir, STAMP), `window.__jairusStamp = ${JSON.stringify(stamp)};\n`);
  const ignore = path.join(dir, '.gitignore');
  const have = fs.existsSync(ignore) ? fs.readFileSync(ignore, 'utf8') : '';
  const missing = [PAGE, STAMP].filter((n) => !have.split(/\r?\n/).includes(n));
  if (missing.length) fs.writeFileSync(ignore, `${have}${have && !have.endsWith('\n') ? '\n' : ''}${have ? '' : '# generated by jairus: the status page, rebuilt from the files here\n'}${missing.join('\n')}\n`);
  return page;
}
