// The changed-area runner: only the test files the changed source can reach, on the dev server (a tight edit loop).
//   node e2e/changed.mjs            files changed since the last green run (git content; file times without git)
//   node e2e/changed.mjs failed     only what the last run did not pass (e2e's --last-failed)
//   node e2e/changed.mjs <regex>    only test files whose name matches
//   DRY=1 shows the choice and runs nothing. FORCE=1 runs a would-be Delivery here anyway (a result, not proof).
// A shared or unmapped change can reach every test: that is a Delivery (`node e2e/ship.mjs`), so this exits 3.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { changedSince, markGreen, snapshot } from './changes.mjs';
import { cfg, tests } from './common.mjs';
import { runner, short, testFiles } from './runners.mjs';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const OUT = '.e2e-changed';
const base = `http://localhost:${cfg.devPort}`;
const snap = snapshot(); // taken at the START: a file edited during the run stays pending
const changed = changedSince(snap);
const files = changed && changed.filter((f) => !cfg.ignore.test(f));
const testsRel = cfg.tests.replaceAll('\\', '/');
const arg = process.argv[2];
let sel = [];
let lastFailed = false;
let why;
let forced = false;
let outDir = OUT;

if (arg === 'failed') {
  const t = (d) => { try { return fs.statSync(path.join(tests, d, 'report.json')).mtimeMs; } catch { return 0; } };
  outDir = [OUT, ...fs.readdirSync(tests).filter((d) => d.startsWith('.e2e-ship-'))].sort((a, b) => t(b) - t(a))[0];
  lastFailed = true;
  why = 'the tests the last run did not pass';
  const last = runner.read(outDir);
  if (last && !last.results.some((x) => x.status === 'failed')) { console.log(`Nothing failed in the last run (${outDir}).`); process.exit(0); }
} else {
  let rx = arg;
  if (!rx) {
    if (!files) { console.log('No green baseline yet: run the Delivery (`node e2e/ship.mjs`); a green run sets it.'); process.exit(3); }
    if (!files.length) { console.log('Nothing changed since the last green run.'); process.exit(0); }
    const picks = new Set();
    const suite = new Set(testFiles());
    for (const f of files) {
      const inSuite = f.startsWith(`${testsRel}/`) ? f.slice(testsRel.length + 1) : null;
      if (inSuite && suite.has(inSuite)) { picks.add(`^${esc(short(inSuite))}$`); continue; } // an edited test file runs itself
      const hit = cfg.areas.filter(([re]) => re.test(f));
      if (cfg.everything.test(f) || !hit.length) {
        console.log(`${f} ${cfg.everything.test(f) ? 'is shared code and reaches everything' : 'has no area rule'}: Delivery (\`node e2e/ship.mjs\`).`);
        if (!process.env.FORCE) process.exit(3);
        forced = true; picks.clear(); picks.add('.'); break;
      }
      for (const [, t] of hit) picks.add(t);
    }
    rx = picks.has('.') ? '.' : [...picks].join('|');
    why = `${files.length} changed file(s)`;
  } else why = 'requested';
  const re = new RegExp(rx);
  sel = testFiles().filter((f) => re.test(short(f)));
  if (!sel.length) { console.log(`No test file matches /${rx}/.`); process.exit(2); }
  why += ` -> ${sel.length} file(s): ${sel.map(short).join(', ')}`;
}
console.log(why);
if (process.env.DRY) process.exit(0);
if (!(await fetch(base).then(() => true).catch(() => false))) { console.log(`The dev server is not answering on ${cfg.devPort}: start it first.`); process.exit(2); }

// One shared dev-server store: reset once before and once after (a test never resets; shards make this unneeded).
const reset = () => (cfg.resetPath ? fetch(base + cfg.resetPath, { method: 'POST' }).then((x) => x.ok).catch(() => false) : Promise.resolve(true));
if (!(await reset())) { console.log('Could not reset the test data: not running, no result could be trusted.'); process.exit(2); }
const o = { files: sel, lastFailed, workers: process.env.E2E_WORKERS ?? '3', out: outDir, json: false };
const r = spawnSync(process.execPath, [runner.bin(), ...runner.args(o)], { cwd: tests, env: { ...process.env, ...runner.env(o), APP_URL: base }, stdio: 'inherit', windowsHide: true });
await reset();
if (forced) console.log('FORCE=1 ran everything on the dev server: NOT PROOF, the baseline is not moved.');
else if (r.status === 0 && !arg) markGreen(snap); // the scoped run covered every changed file
process.exit(r.status ?? 1);
