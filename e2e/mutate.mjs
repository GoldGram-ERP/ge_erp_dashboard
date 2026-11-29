// Planted bugs: proves the suite can FAIL. Each bug is one line changed in the BUILD COPY (never your source); the test
// files of its area run on that build until the first red, and the copy is restored. CAUGHT = at least one test failed.
// MISSED = everything passed: a hole in the tests (or, for an automatic bug, a change that makes no difference: read it).
//   node e2e/mutate.mjs --auto [n]     n automatic bugs (default 10) in the source you changed since the last green run
//                                      (all source files when nothing changed or there is no baseline yet). Any project.
//   node e2e/mutate.mjs                the hand-written bugs in e2e/mutants.json (optional: your most important rules)
//   node e2e/mutate.mjs <id regex>     some of them
//   env: AUTO_FILES=<regex> limit automatic bugs to matching files · SEED=<n> repeat the same sample · OPS=cmp,logic,...
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { changedSince, snapshot } from './changes.mjs';
import { app, cfg, copy, rel, syncCopy, tmp, walk } from './common.mjs';

const args = process.argv.slice(2);
const auto = args[0] === '--auto';
let mutants;

if (auto) {
  const want = Number(args[1] ?? 10);
  // --- the source files to break ----------------------------------------------------------------------------------
  const isSource = (f) => (cfg.mutateMatch ?? /\.(m?[jt]sx?)$/).test(f) && !/\.d\.ts$|\.(test|spec|e2e)\.[cm]?[jt]sx?$|(^|\/)(node_modules|__tests__|__mocks__)\//.test(f) && !f.startsWith(`${cfg.tests.replaceAll('\\', '/')}/`);
  const all = cfg.buildInputs.flatMap((i) => walk(path.join(app, i))).map(rel).filter(isSource);
  const changed = (changedSince(snapshot()) ?? []).filter((f) => all.includes(f));
  let files = changed.length ? changed : all;
  if (process.env.AUTO_FILES) files = files.filter((f) => new RegExp(process.env.AUTO_FILES).test(f));
  console.log(`automatic bugs from ${files.length} source file(s) (${changed.length ? 'changed since the last green run' : 'all source'})`);

  // --- one-line breakages that apply to any JS/TS code ------------------------------------------------------------
  const flip = { ' <= ': ' < ', ' < ': ' <= ', ' >= ': ' > ', ' > ': ' >= ', ' === ': ' !== ', ' !== ': ' === ', ' && ': ' || ', ' || ': ' && ' };
  const OPS = {
    cmp: (l) => [...l.matchAll(/ (<=|>=|===|!==|<|>) /g)].map((m) => [m.index, m[0], flip[m[0]]]), // a comparison flipped
    logic: (l) => [...l.matchAll(/ (&&|\|\|) /g)].map((m) => [m.index, m[0], flip[m[0]]]), // a condition flipped
    not: (l) => [...l.matchAll(/\bif \(!(?!=)/g)].map((m) => [m.index, m[0], 'if (']), // a negation dropped
    num: (l) => (/[<>=]=?|\.length|min|max|status|limit|size|err|code/i.test(l) ? [...l.matchAll(/(?<![\w.'"`$-])(\d{1,6})(?![\w.'"`])/g)].map((m) => [m.index, m[0], String(Number(m[0]) + 1)]) : []), // a limit nudged
    bool: (l) => [...l.matchAll(/\b(true|false)\b/g)].map((m) => [m.index, m[0], m[0] === 'true' ? 'false' : 'true']), // a flag swapped
    guard: (l) => (/^\s*if \(.+\)\s*(return|throw)\b.*;\s*$/.test(l) ? [[0, l, '']] : []), // a guard deleted
  };
  const ops = (process.env.OPS ?? Object.keys(OPS).join(',')).split(',');
  const skip = (l) => { const t = l.trim(); return !t || t.length > 300 || /^(\/\/|\/\*|\*|import\b|export \*|export \{|['"]use )/.test(t); };
  const inString = (l, i) => ((l.slice(0, i).match(/['"`]/g) ?? []).length % 2 === 1);
  const cands = [];
  for (const f of files) {
    const src = fs.readFileSync(path.join(app, f), 'utf8');
    const lines = src.split('\n');
    lines.forEach((line, n) => {
      if (skip(line)) return;
      for (const op of ops) for (const [i, from, to] of OPS[op]?.(line) ?? []) {
        if (op !== 'guard' && inString(line, i)) continue;
        const next = op === 'guard' ? '' : line.slice(0, i) + to + line.slice(i + from.length);
        cands.push({ file: f, line: n + 1, op, before: line.trim(), after: next.trim(), apply: () => lines.map((x, k) => (k === n ? next : x)).join('\n') });
      }
    });
  }
  // A fixed shuffle (SEED), then one bug per file in turn, so the sample spreads over the code instead of one hot file.
  let seed = Number(process.env.SEED ?? 1) >>> 0;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const byFile = new Map();
  for (const c of cands.map((c) => [rand(), c]).sort((a, b) => a[0] - b[0]).map(([, c]) => c)) byFile.set(c.file, [...(byFile.get(c.file) ?? []), c]);
  const picked = [];
  while (picked.length < want && [...byFile.values()].some((l) => l.length)) for (const l of byFile.values()) if (l.length && picked.length < want) picked.push(l.shift());
  console.log(`${cands.length} possible one-line bugs; trying ${picked.length} (SEED=${process.env.SEED ?? 1})\n`);
  // The tests of the bug's area (kit.config areas); with no area rule, the whole suite (stops at the first red).
  const areaOf = (f) => { const t = cfg.areas.filter(([re]) => re.test(f)).map(([, t]) => t); return t.length ? t.join('|') : '.'; };
  mutants = picked.map((c) => ({ id: `${c.file}:${c.line} ${c.op}`, file: c.file, tests: areaOf(c.file), mutated: c.apply(), note: `${c.before}  ->  ${c.after || '(line deleted)'}` }));
} else {
  const filter = args[0] ? new RegExp(args[0]) : null;
  mutants = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'mutants.json'), 'utf8'))
    .filter((m) => !filter || filter.test(m.id))
    .map((m) => {
      const src = fs.readFileSync(path.join(app, m.file), 'utf8');
      const n = src.split(m.find).length - 1;
      return { ...m, mutated: n === 1 ? src.replace(m.find, m.replace) : null, stale: n === 1 ? null : `the text to change appears ${n} times in ${m.file}: update its find` };
    });
}

syncCopy(); // start from a copy identical to the source
const results = [];
for (const m of mutants) {
  if (m.stale) { results.push({ id: m.id, verdict: 'STALE', note: m.stale }); console.log(`STALE        ${m.id.padEnd(40)} ${m.stale}`); continue; }
  const target = path.join(copy, m.file);
  const original = fs.readFileSync(target, 'utf8');
  fs.writeFileSync(target, m.mutated);
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [path.join(import.meta.dirname, 'ship.mjs'), m.tests], { cwd: app, env: { ...process.env, NO_SYNC: '1', FORCE_BUILD: '1', NO_TIMES: '1', NO_BUGS: '1', MAX_FAILURES: '1' }, encoding: 'utf8', maxBuffer: 64e6, windowsHide: true });
  fs.writeFileSync(target, original); // restore at once
  const out = `${r.stdout}\n${r.stderr}`;
  const summary = out.trim().split('\n').reverse().find((l) => /passed, \d+ failed/.test(l)) ?? '';
  const failed = Number(summary.match(/(\d+) failed/)?.[1] ?? NaN);
  const first = (out.split('\n').find((l) => l.includes('FAIL ')) ?? '').trim();
  // A bug that does not build is not judged: the build itself refused it (a type check, a syntax error).
  const verdict = /build failed/.test(out) ? 'NO-BUILD' : Number.isNaN(failed) ? 'ERROR' : failed > 0 ? 'CAUGHT' : 'MISSED';
  const s = Math.round((Date.now() - t0) / 1000);
  results.push({ id: m.id, verdict, failed, secs: s, first, note: m.note });
  console.log(`${verdict.padEnd(12)} ${m.id.padEnd(40)} (${s} s) ${verdict === 'CAUGHT' ? first.slice(5, 120) : m.note ?? ''}`);
}
// The copy now differs from the last real build: the next ship.mjs rebuilds.
for (const f of fs.readdirSync(path.join(copy, '..'))) if (f.endsWith('.build-hash')) fs.rmSync(path.join(copy, '..', f));
const caught = results.filter((r) => r.verdict === 'CAUGHT').length;
const judged = results.filter((r) => r.verdict === 'CAUGHT' || r.verdict === 'MISSED').length;
console.log(`\ncaught ${caught} of ${judged} planted bugs (${judged ? Math.round((100 * caught) / judged) : 0}%)${results.length > judged ? `; ${results.length - judged} not judged (did not build, or stale)` : ''}`);
if (auto && caught < judged) console.log('Each MISSED line shows the change: a hole to cover with a test, or a change with no effect (then ignore it).');
fs.mkdirSync(tmp, { recursive: true });
fs.writeFileSync(path.join(tmp, auto ? 'mutants-auto-result.json' : 'mutants-result.json'), JSON.stringify(results, null, 1));
process.exit(results.some((r) => r.verdict === 'MISSED') ? 1 : 0);
