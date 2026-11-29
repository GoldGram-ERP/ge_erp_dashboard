// The build runner: e2e on a production build, local only, sharded. One command for the whole suite and for areas.
//   node e2e/ship.mjs                  the whole suite (a Delivery); a green run moves the change baseline
//   node e2e/ship.mjs "orders|auth"    only test files whose name matches (one area on the build)
//   env: SHARDS=auto|<n> MAX_SHARDS=<n> WORKERS=<n> SPLIT=time|count MAX_FAILURES=<n>
//   Several runs at once (e.g. AI agents each on their own files): REUSE_BUILD=1 (run the build the copy has, no sync,
//   no build), BASE_PORT=<n> (its own ports), OUT_TAG=<x> (its own results folders), NO_TIMES=1 (leave the timings alone).
// Why it is fast (README): one server per shard with its own data; files dealt to shards by measured time; the build is
// made in a copy outside the app (the dev server keeps running) and skipped when the source did not change.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { markGreen, snapshot } from './changes.mjs';
import { runner, short, testFiles } from './runners.mjs';
import { recordRun } from './bugs.mjs';
import { app, cfg, cmd, copy, hide, listening, rel, sec, startServer, stopServer, syncCopy, tests, tmp, walk } from './common.mjs';

const TIMES = path.join(tmp, 'e2e-file-times.json');
const MAX_SHARDS = Number(process.env.MAX_SHARDS ?? cfg.maxShards ?? Math.max(1, Math.min(os.cpus().length - 2, Math.floor(os.freemem() / (cfg.ramPerShardGB * 1e9)))));
const WORKERS = String(process.env.WORKERS ?? 1);
const SPLIT = process.env.SPLIT ?? 'time';

// --- what to run -----------------------------------------------------------------------------------------------
const scope = process.argv[2];
const all = testFiles(); // paths relative to the test folder, e.g. 'tests/orders.e2e.ts'
const files = scope ? all.filter((f) => new RegExp(scope).test(short(f))) : all;
if (!files.length) { console.error(`No test file matches /${scope}/.`); process.exit(2); }
const times = fs.existsSync(TIMES) ? JSON.parse(fs.readFileSync(TIMES, 'utf8')) : {};
const known = files.filter((f) => times[f]);
const avg = known.length ? known.reduce((a, f) => a + times[f], 0) / known.length : 60_000;
const cost = (f) => times[f] ?? avg; // a new file counts as an average one until it has a time
const est = files.reduce((a, f) => a + cost(f), 0);
const SHARDS = process.env.SHARDS && process.env.SHARDS !== 'auto' ? Number(process.env.SHARDS) : Math.max(1, Math.min(MAX_SHARDS, files.length, Math.round(est / 1000 / cfg.minShardSeconds)));
const ports = Array.from({ length: SHARDS }, (_, i) => Number(process.env.BASE_PORT ?? cfg.basePort) + i);
for (const p of ports) if (await listening(p)) { console.error(`Port ${p} is in use; stop it first.`); process.exit(2); }

// Deal files to shards: longest first onto the least-loaded shard. Without timings yet, e2e's --shard splits by count.
const byTime = SPLIT === 'time' && known.length > 0;
const bins = Array.from({ length: SHARDS }, () => ({ files: [], ms: 0 }));
if (byTime) for (const f of [...files].sort((a, b) => cost(b) - cost(a))) { const b = bins.reduce((m, x) => (x.ms < m.ms ? x : m)); b.files.push(f); b.ms += cost(f); }

// --- build -------------------------------------------------------------------------------------------------------
const inputs = cfg.buildInputs.map((f) => path.join(app, f)).flatMap(walk).sort();
const hash = crypto.createHash('sha1').update(inputs.map((f) => { const s = fs.statSync(f); return `${rel(f)}|${s.size}|${s.mtimeMs}`; }).join('\n')).digest('hex');
const hashFile = path.join(copy, '..', `${path.basename(app)}.build-hash`);

const t0 = Date.now();
const snap = scope ? null : snapshot(); // the tree at the START: what a green whole-suite run proves
let servers = [];
let code = 1;
try {
  if (!process.env.NO_SYNC && !process.env.REUSE_BUILD) syncCopy(); // NO_SYNC/FORCE_BUILD/NO_TIMES: used by mutate.mjs
  const fresh = (process.env.REUSE_BUILD && fs.existsSync(hashFile)) || (!process.env.FORCE_BUILD && fs.existsSync(hashFile) && fs.readFileSync(hashFile, 'utf8') === hash);
  const tb = Date.now();
  if (fresh) console.log('build: source unchanged, reusing the last build');
  else {
    console.log('build: building ...');
    const [bin, args] = cmd(cfg.build);
    const b = spawnSync(bin, args, { cwd: copy, env: { ...process.env, ...(cfg.buildEnv?.(app) ?? {}) }, encoding: 'utf8', maxBuffer: 64e6, ...hide });
    fs.writeFileSync(path.join(copy, '..', 'build.log'), `${b.stdout ?? ''}\n${b.stderr ?? ''}`);
    if (b.status !== 0) throw new Error(`build failed (exit ${b.status}); see .e2e-build/build.log:\n${`${b.stdout}\n${b.stderr}`.trim().split('\n').slice(-15).join('\n')}`);
    if (!process.env.FORCE_BUILD) fs.writeFileSync(hashFile, hash);
    console.log(`build: ${sec(Date.now() - tb)}`);
  }

  // --- servers: one per shard, each with its own data ------------------------------------------------------------
  const ts = Date.now();
  servers = ports.map(startServer);
  for (const p of ports) {
    for (let i = 0; i < 120 && !(await listening(p)); i++) await new Promise((r) => setTimeout(r, 500));
    if (!(await listening(p))) throw new Error(`server on ${p} did not start`);
    await fetch(`http://localhost:${p}${cfg.warmPath}`).catch(() => {});
  }
  console.log(`servers: ${SHARDS} up in ${sec(Date.now() - ts)} · ${files.length} file(s), est ${sec(est)} of work · ${SHARDS} shard(s) x ${WORKERS} worker(s) · split by ${byTime ? 'time' : 'count'}`);

  // --- run -----------------------------------------------------------------------------------------------------------
  const tr = Date.now();
  const runs = await Promise.all(ports.map((p, i) => new Promise((resolve) => {
    const out = `.e2e-ship-${process.env.OUT_TAG ?? ''}${i + 1}`; // each shard its own results folder: runs share and wipe the default one
    const sel = byTime ? bins[i].files : files;
    if (!sel.length) return resolve({ i: i + 1, out: null, ms: 0 });
    fs.rmSync(path.join(tests, out), { recursive: true, force: true }); // never read a report left by an earlier run
    const o = { files: sel, shard: byTime ? null : `${i + 1}/${SHARDS}`, workers: WORKERS, out, json: true, maxFailures: process.env.MAX_FAILURES };
    const c = spawn(process.execPath, [runner.bin(), ...runner.args(o)], { cwd: tests, env: { ...process.env, ...runner.env(o), APP_URL: `http://localhost:${p}` }, stdio: ['ignore', 'ignore', 'pipe'], ...hide });
    let err = '';
    const st = Date.now();
    c.stderr.on('data', (d) => (err += d));
    c.on('close', (status) => resolve({ i: i + 1, status, out, err, ms: Date.now() - st }));
  })));
  const wall = Date.now() - tr;

  // --- merge reports; save per-file times for the next split ------------------------------------------------------------
  const sum = { selected: 0, passed: 0, failed: 0, flaky: 0, skipped: 0, interrupted: 0 };
  const failed = [];
  const seen = {};
  const allResults = [];
  for (const r of runs) {
    if (!r.out) continue;
    const run = runner.read(r.out);
    if (run) allResults.push(...run.results);
    if (!run) { failed.push(`shard ${r.i}: no report (exit ${r.status}) ${r.err.slice(-300)}`); continue; }
    for (const k of Object.keys(sum)) sum[k] += run.summary[k] ?? 0;
    for (const x of run.results) {
      if (x.ms) seen[x.file] = (seen[x.file] ?? 0) + x.ms;
      if (x.status === 'failed') failed.push(`shard ${r.i}: ${x.file} > ${x.title}`);
    }
    for (const e of run.errors) failed.push(`shard ${r.i}: run error ${e}`.slice(0, 300));
    if (r.status !== 0 && !run.summary.failed && !run.errors.length) failed.push(`shard ${r.i}: the runner exited ${r.status} ${r.err.slice(-300)}`);
  }
  // The shared bug list (e2e/BUGS.md); never for planted bugs (mutate.mjs sets NO_BUGS).
  if (!process.env.NO_BUGS) recordRun(allResults, { scope: scope ? `tests /${scope}/` : 'whole suite' });
  if (!process.env.NO_TIMES) { fs.mkdirSync(tmp, { recursive: true }); fs.writeFileSync(TIMES, JSON.stringify({ ...times, ...seen }, null, 1)); }
  const spread = runs.filter((r) => r.out).map((r) => r.ms);
  for (const f of failed) console.log(`  FAIL ${f}`);
  console.log(`shards finished between ${sec(Math.min(...spread))} and ${sec(Math.max(...spread))}`);
  console.log(`${sum.passed} passed, ${sum.failed} failed, ${sum.flaky} flaky, ${sum.skipped} skipped, ${sum.interrupted} interrupted of ${sum.selected} · ${SHARDS} shard(s) x ${WORKERS} worker(s) · tests ${sec(wall)} · total ${sec(Date.now() - t0)}`);
  code = failed.length || sum.failed ? 1 : 0;
  if (code === 0 && snap) markGreen(snap); // only a green WHOLE-suite run sets the baseline
} catch (e) {
  console.error(String(e.message ?? e));
} finally {
  servers.forEach(stopServer);
}
process.exit(code);
