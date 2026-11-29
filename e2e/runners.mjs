// Runner adapters: the only place that knows which test runner the suite uses. The three scripts (ship, changed, mutate)
// ask an adapter for: the test files, the command for a list of files, and a normalized report.
//   cfg.runner = 'e2e' (tester-army e2e, default) | 'playwright' (@playwright/test) | an object with the same shape
// A normalized report: { summary: { selected, passed, failed, flaky, skipped }, results: [{ file, title, status, ms }],
// errors: [string] }. `file` is relative to the test folder with forward slashes (the key of the per-file timings).
import fs from 'node:fs';
import path from 'node:path';
import { cfg, tests, walk } from './common.mjs';

const fwd = (p) => p.replaceAll('\\', '/');

const e2e = {
  name: 'e2e',
  testDir: 'tests',
  match: /\.e2e\.ts$/,
  bin: () => path.join(tests, 'node_modules', 'e2e', 'dist', 'cli', 'bin.js'),
  // o: { files, workers, out, json, maxFailures, lastFailed, shard: 'i/n' }
  args: (o) => ['run', ...(o.lastFailed ? ['--last-failed'] : o.files), ...(o.shard ? ['--shard', o.shard] : []), '--workers', String(o.workers), '--output', o.out, ...(o.json ? ['--reporter', 'json'] : []), ...(o.maxFailures ? ['--max-failures', String(o.maxFailures)] : [])],
  env: () => ({}),
  read(out) {
    const f = path.join(tests, out, 'report.json');
    if (!fs.existsSync(f)) return null;
    const run = JSON.parse(fs.readFileSync(f, 'utf8')).run;
    return {
      summary: run.summary ?? {},
      results: run.results.map((x) => ({ file: fwd(x.file), title: x.titlePath.join(' > '), status: /timed/i.test(x.status) ? 'failed' : x.status, ms: (x.attempts ?? []).reduce((a, b) => a + (b.durationMs ?? 0), 0), error: x.attempts?.at(-1)?.error?.message ?? '' })),
      errors: (run.errors ?? []).map((e) => `${e.code ?? ''} ${e.message ?? ''}`.trim()),
    };
  },
};

const playwright = {
  name: 'playwright',
  testDir: 'tests',
  match: /\.(spec|test)\.[cm]?[jt]sx?$/,
  bin: () => path.join(tests, 'node_modules', '@playwright', 'test', 'cli.js'),
  // Playwright reads file arguments as path filters; --output holds its artifacts and the last-run list (--last-failed).
  args: (o) => ['test', ...(o.lastFailed ? ['--last-failed'] : o.files), ...(o.shard ? [`--shard=${o.shard}`] : []), `--workers=${o.workers}`, `--output=${o.out}/artifacts`, `--reporter=${o.json ? 'json' : 'list,json'}`, ...(o.maxFailures ? [`--max-failures=${o.maxFailures}`] : [])],
  env: (o) => ({ PLAYWRIGHT_JSON_OUTPUT_NAME: path.join(tests, o.out, 'report.json') }), // the JSON report also on a list run, for 'failed'
  read(out) {
    const f = path.join(tests, out, 'report.json');
    if (!fs.existsSync(f)) return null;
    const r = JSON.parse(fs.readFileSync(f, 'utf8'));
    const root = fwd(path.resolve(tests, r.config?.rootDir ?? '.'));
    const relFile = (file) => fwd(path.relative(tests, path.isAbsolute(file) ? file : path.join(root, file)));
    const results = [];
    const visit = (s, titles) => {
      for (const spec of s.specs ?? []) for (const t of spec.tests ?? []) {
        const st = t.status; // expected | unexpected | flaky | skipped
        results.push({ file: relFile(spec.file ?? s.file), title: [...titles, spec.title].join(' > '), status: st === 'expected' ? 'passed' : st === 'unexpected' ? 'failed' : st, ms: (t.results ?? []).reduce((a, b) => a + (b.duration ?? 0), 0), error: String(t.results?.at(-1)?.error?.message ?? '').replace(/\u001b\[[0-9;]*m/g, '') });
      }
      for (const c of s.suites ?? []) visit(c, s.title && !s.file?.endsWith(s.title) ? [...titles, s.title] : titles);
    };
    for (const s of r.suites ?? []) visit(s, []);
    const n = (st) => results.filter((x) => x.status === st).length;
    return { summary: { selected: results.length, passed: n('passed'), failed: n('failed'), flaky: n('flaky'), skipped: n('skipped') }, results, errors: (r.errors ?? []).map((e) => String(e.message ?? e).slice(0, 300)) };
  },
};

export const runner = typeof cfg.runner === 'object' ? cfg.runner : { e2e, playwright }[cfg.runner ?? 'e2e'];
if (!runner) throw new Error(`kit.config runner "${cfg.runner}" is unknown: use 'e2e', 'playwright' or an adapter object`);
const dir = path.join(tests, cfg.testDir ?? runner.testDir);
const match = cfg.testMatch ?? runner.match;

const dirRel = fwd(path.relative(tests, dir));
/** A test file's name inside the test directory ('queue.e2e.ts', 'admin/users.spec.ts'): what area and scope regexes match. */
export const short = (f) => (f.startsWith(`${dirRel}/`) ? f.slice(dirRel.length + 1) : f);

/** Every test file, relative to the test folder with forward slashes (sub-folders included, `_`-prefixed helpers left out). */
export const testFiles = () =>
  walk(dir).map((f) => fwd(path.relative(tests, f))).filter((f) => match.test(f) && !f.split('/').some((p) => p.startsWith('_') || p === 'node_modules')).sort();
