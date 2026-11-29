// The self-fix loop: runs the tests, hands every red test to an AI agent to fix THE APP (never the tests), reruns only
// what failed, and repeats up to FIX_ROUNDS times. Nothing is committed: you review the diff.
//   node e2e/fix.mjs                 the whole suite on the build, then only the reds
//   node e2e/fix.mjs "<regex>"       only test files whose name matches (one area)
//   env: FIX_ROUNDS=3 · FIX_MAX=8 (reds handed over per round) · and ship.mjs's env (SHARDS, ...)
// The agent is Claude Code by default (`claude -p`, edits allowed, no shell). Another one: kit.config `fixAgent`, a
// function (prompt) => [command, args]; the prompt also arrives on stdin.
// Guards: every file under the tests folder is snapshotted before the agent runs and put back if it changed (the tests
// are the spec). A claim that a test itself is wrong is reported, never acted on.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { app, cfg, isWin, rel, tests, walk } from './common.mjs';
import { runner, short } from './runners.mjs';
import { recordFix } from './bugs.mjs';

const ROUNDS = Number(process.env.FIX_ROUNDS ?? 3);
const MAX = Number(process.env.FIX_MAX ?? 8);
const TAG = 'fix-';
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Runs ship.mjs on a scope and returns the failed tests from its shard reports. */
function run(scope) {
  for (const d of fs.readdirSync(tests)) if (d.startsWith(`.e2e-ship-${TAG}`)) fs.rmSync(path.join(tests, d), { recursive: true, force: true });
  const r = spawnSync(process.execPath, [path.join(import.meta.dirname, 'ship.mjs'), ...(scope ? [scope] : [])], { cwd: app, env: { ...process.env, OUT_TAG: TAG }, encoding: 'utf8', maxBuffer: 64e6, windowsHide: true });
  const out = `${r.stdout}\n${r.stderr}`;
  console.log(`  ${out.trim().split('\n').reverse().find((l) => /passed, \d+ failed/.test(l)) ?? out.trim().split('\n').slice(-3).join(' | ')}`);
  if (/build failed/.test(out)) return { buildFailed: out.slice(out.indexOf('build failed')).slice(0, 1500), failed: [] };
  const failed = [];
  for (const d of fs.readdirSync(tests).filter((n) => n.startsWith(`.e2e-ship-${TAG}`))) for (const x of runner.read(d)?.results ?? []) if (x.status === 'failed') failed.push(x);
  return { failed };
}

/** Every file of the test folder (node_modules and run outputs left out), to put back whatever the agent touched. */
const testFilesAll = (d = tests) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'node_modules' || e.name.startsWith('.e2e') ? [] : testFilesAll(path.join(d, e.name))) : [path.join(d, e.name)]));
const snapshot = () => new Map(testFilesAll().map((f) => [f, fs.readFileSync(f)]));
function restoreTests(snap) {
  const touched = [];
  for (const f of testFilesAll()) if (!snap.has(f)) { fs.rmSync(f); touched.push(f); }
  for (const [f, b] of snap) if (!fs.existsSync(f) || !fs.readFileSync(f).equals(b)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); touched.push(f); }
  return touched.map((f) => path.relative(app, f).replaceAll('\\', '/'));
}

/** The app source (buildInputs) by content: what the agent changed is exactly what differs after it ran (no git needed). */
const sourceSnapshot = () => new Map(cfg.buildInputs.flatMap((i) => walk(path.join(app, i))).map((f) => [f, crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex')]));
function sourceChanges(before) {
  const after = sourceSnapshot();
  const out = [...after].filter(([f, h]) => before.get(f) !== h).map(([f]) => f);
  for (const f of before.keys()) if (!after.has(f)) out.push(f);
  return out.map(rel);
}

function prompt(failed, buildError) {
  const testsRel = cfg.tests.replaceAll('\\', '/');
  const list = buildError
    ? `The app does not build:\n${buildError}`
    : failed.slice(0, MAX).map((x, i) => `${i + 1}. ${x.file} > ${x.title}\n   ${(x.error || '(no message)').replace(/\s+/g, ' ').slice(0, 1200)}`).join('\n');
  return `You are fixing a web app so its failing end-to-end tests pass. App folder: ${app}

Rules:
- Change only the app's source (${cfg.buildInputs.join(', ')}). Never edit, add or delete anything under ${testsRel}/: the tests are the specification, and any change there is reverted automatically.
- Read each failing test's code first, to see exactly what it expects. Then find the root cause in the app and make the smallest change that fixes it.
- No test-specific workarounds: never check for test users, test headers, test URLs or the test environment.
- If a test itself expects something wrong (it contradicts the app's own rules, labels or docs), do not work around it: end with a line "TEST-WRONG: <test title>: <why>".
- Finish with one line per failure (what was wrong, what you changed) and a line "CHANGED: <files>".

${list}`;
}

function agent(text) {
  const [cmd, args] = cfg.fixAgent ? cfg.fixAgent(text) : ['claude', ['-p', '--permission-mode', 'acceptEdits', '--allowedTools', 'Read', 'Edit', 'Write', 'Grep', 'Glob']];
  const r = spawnSync(cmd, args, { cwd: app, input: text, encoding: 'utf8', maxBuffer: 64e6, shell: isWin && !path.isAbsolute(cmd), windowsHide: true, timeout: 30 * 60_000 });
  if (r.error) throw new Error(`the fix agent did not start (${cmd}): ${r.error.message}`);
  return `${r.stdout ?? ''}${r.status ? `\n(agent exit ${r.status}) ${r.stderr ?? ''}` : ''}`.trim();
}

const scope = process.argv[2];
console.log(`round 0: ${scope ? `tests /${scope}/` : 'the whole suite'} on the build`);
let state = run(scope);
const claims = [];
const reverted = new Set();
const changedAll = new Set();
for (let round = 1; round <= ROUNDS && (state.failed.length || state.buildFailed); round++) {
  const names = [...new Set(state.failed.map((x) => short(x.file)))];
  console.log(`\nround ${round}: ${state.buildFailed ? 'the build fails' : `${state.failed.length} red test(s) in ${names.join(', ')}`}; asking the agent`);
  const snap = snapshot();
  const before = sourceSnapshot();
  const said = agent(prompt(state.failed, state.buildFailed));
  const back = restoreTests(snap);
  for (const f of back) reverted.add(f);
  const touched = sourceChanges(before);
  for (const f of touched) changedAll.add(f);
  const changed = touched.join(', ');
  recordFix(state.failed, { round, said, changed, reverted: back });
  for (const l of said.split('\n').filter((l) => /^(TEST-WRONG|CHANGED):/.test(l.trim()))) { console.log(`  agent: ${l.trim()}`); if (/^TEST-WRONG/.test(l.trim())) claims.push(l.trim()); }
  // Rerun only the files that were red (a build failure reruns the same scope).
  state = run(state.buildFailed ? scope : names.map((n) => `^${esc(n)}$`).join('|'));
}

console.log('\n=== result');
if (!state.failed.length && !state.buildFailed) console.log('green: every test that was red now passes. Run the whole suite (node e2e/ship.mjs) before you trust it, and review the diff.');
else console.log(`still red after ${ROUNDS} round(s): ${state.buildFailed ? 'the build fails' : state.failed.map((x) => `${short(x.file)} > ${x.title}`).join('; ')}`);
if (reverted.size) console.log(`test files the agent changed were put back: ${[...reverted].join(', ')}`);
for (const c of claims) console.log(`for you to judge: ${c}`);
if (changedAll.size) console.log(`app files the agent changed: ${[...changedAll].join(', ')}`);
process.exit(state.failed.length || state.buildFailed ? 1 : 0);
