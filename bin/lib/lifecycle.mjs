// The agentic development lifecycle as the pages show it: the three phases and their commands, and for each card stage
// who has the card, what happens there and how it is handed on. It is a view of the rules, not a second copy of them:
// the stage moves and their gates are `rules/transitions.md`, the stage contracts `rules/pipeline.md`, the gates
// `rules/gates.md`. A command is offered only when it is in this build (`skills/`); the rest are shown as planned. Commands are bare names here; the pages spell them per tool (machine.mjs → spell).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './machine.mjs';

/** The phases and their commands, in the order a product meets them. `makes` is what the step leaves behind. */
export const PHASES = [
  {
    id: 'start', label: 'Start', about: 'from an idea to a project that builds and reaches its services',
    steps: [
      { command: 'doctor', makes: 'a readiness report with a fix for each gap' },
      { command: 'init', makes: '.jairus/INTENT.md, the project state and its MCP servers', gates: ['F1'] },
      { command: 'board', makes: 'the backlog: one card per feature, in dependency order', gates: ['2'] },
      { command: 'ship', makes: 'the bootstrap card (the starter in place, the build proven) and the environment card (database, env files)', gates: ['F2', 'F10', 'F-VERIFY'] },
    ],
  },
  {
    id: 'build', label: 'Build', about: 'each feature card designed, built and reviewed inside its own plugin',
    steps: [
      { command: 'extend', makes: 'the empty plugin a feature lives in' },
      { command: 'design', makes: 'the approved design of one card', gates: ['3'] },
      { command: 'develop', makes: 'the feature, every acceptance criterion traced to code and a test', gates: ['4', '5'] },
      { command: 'review', makes: 'a scored review (pass at 8/10) and the merge', gates: ['6'] },
    ],
  },
  {
    id: 'release', label: 'Release', about: 'published, then staging and production',
    steps: [{ command: 'deploy', makes: 'DEV: the first publish (Gate P); QA: staging, then production', gates: ['P', '7', '8'] }],
  },
];

/** The stage a gate approval moves a card into (rules/transitions.md). */
export const GATED = { 'Design Approved': 'Gate 3', 'Review Passed': 'Gate 6', Done: 'Gate 8' };

/**
 * Per stage: what it means and the hand-off out of it. `command` moves the card on; `inside` names the command a card
 * in that stage is being worked in (its agents return to the command, which presents `gate` and waits for a yes).
 */
export const HANDOFF = {
  Backlog: { does: 'planned; it starts once what it depends on is done', command: 'design', to: 'Design' },
  Design: { inside: 'design', does: 'the design is written and reviewed', gate: '3', to: 'Design Approved' },
  'Design Approved': { does: 'the design is approved; ready to build', command: 'develop', to: 'Develop' },
  Develop: { inside: 'develop', does: 'built inside its plugin; Gate 4 for a schema change, Gate 5 for live payments', to: 'Review' },
  Review: { does: 'built; the reviewer scores the diff and the developer fixes until it passes', command: 'review', gate: '6', to: 'Review Passed' },
  'Review Passed': { does: 'merged; the cards that depend on it unlock', command: 'deploy', to: 'Deploy' },
  Deploy: { inside: 'deploy', does: 'staging (Gate 7), then production (Gate 8)', gate: '8', to: 'Done' },
  Done: { does: 'live' },
};

/** The command-skills in this build. */
export function shipped(root = ROOT) {
  const dir = path.join(root, 'skills');
  return new Set(fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => fs.existsSync(path.join(dir, n, 'SKILL.md'))) : []);
}

/** The phases with each step marked available or planned, and the phase a product is in (none on the home page). */
export function phasesFor({ current = null, root = ROOT } = {}) {
  const have = shipped(root);
  const at = PHASES.findIndex((p) => p.id === current);
  return PHASES.map((p, i) => ({
    ...p,
    state: at < 0 ? '' : i < at ? 'done' : i === at ? 'current' : 'upcoming',
    steps: p.steps.map((s) => ({ ...s, available: have.has(s.command) })),
  }));
}

const STOPPED = /\b(declined|stopp?ed|stop|blocked|failed|changes needed)\b/i;

/**
 * The hand-off of one card, from its stage and the last journal event that names it: who has it (`you`, `command`,
 * `waiting`, `done`, `starter`), the single next move as a bare command name, and whether that command is in this
 * build. A card is "in a command" only while its last event is not a stop or a decline; nothing runs between sessions,
 * so a card left in a working stage is the human's to resume.
 */
export function handoffOf(card, { mode = 'dev', have = shipped(), last = null } = {}) {
  if (card.type === 'starter-gap') return { who: 'starter', text: 'fixed in the starter, never patched in this product' };
  const h = HANDOFF[card.stage] ?? { does: '' };
  if (card.stage === 'Done') return { who: 'done', text: 'done' };
  if (card.stage === 'Backlog' && !card.ready) return { who: 'waiting', text: `waits on ${card.waiting_on.join(', ') || 'its dependencies'}` };
  const planned = (cmd) => ({ who: 'you', command: cmd, available: false, text: `next: ${cmd}, planned, not in this build yet` });

  if (h.inside) {
    if (!have.has(h.inside)) return planned(h.inside);
    const stopped = last && STOPPED.test(last.event);
    return stopped
      ? { who: 'you', command: h.inside, available: true, text: `stopped (${last.event}): run ${h.inside} again`, stopped: true }
      : { who: 'command', command: h.inside, available: true, text: `in ${h.inside}: ${h.does}${h.gate ? `; it stops at Gate ${h.gate} for your yes` : ''}` };
  }
  const command = card.stage === 'Backlog' && ['bootstrap', 'environment'].includes(card.type) ? 'ship' : h.command;
  if (!command) return { who: 'you', text: h.does };
  if (!have.has(command)) return planned(command);
  if (card.stage === 'Review Passed') {
    return { who: 'you', command, available: true, text: mode === 'qa' ? 'released with the next deploy (Gates 7 and 8)' : 'merged locally; deploy publishes the project when you choose (Gate P)' };
  }
  return { who: 'you', command, available: true, text: `run ${command}${h.gate ? `, then approve Gate ${h.gate}` : ''}` };
}

/** Every stage: what happens, the command or gate that hands it on, and the stage a gate approval brings it into. */
export const stageTable = () => Object.entries(HANDOFF).map(([stage, h]) => ({ stage, ...h, gate_in: GATED[stage] ?? '' }));

/** Where everything lives (`home` is this machine's jairus folder, as it really is). */
export const placesFor = (home) => [
  { where: home, what: 'this machine: the home page, the list of products, the install record, the last doctor run and the plugin copy for tools without a plugin system', kept: 'this machine only' },
  { where: '<product>/.jairus/', what: 'the product: INTENT.md, jairus.json, product-backlog.json, prelive.json, journal.md, the feature designs', kept: 'committed with the product' },
  { where: '<product>/.jairus/dashboard.html', what: "the product's status page, rebuilt from the files above on each machine", kept: 'generated, gitignored' },
  { where: "<product>/.mcp.json (and each tool's own file)", what: 'the MCP server URLs for the mode; no token', kept: 'committed' },
  { where: '<product>/apps/*/.env.local', what: 'the env values you supply', kept: 'never committed, never read into a page' },
];
