// The shared bug list: every test that goes red is recorded, with what happened to it since. Two files beside the
// scripts, meant to be committed so the team and every AI session read the same list:
//   e2e/bugs.json   the data (one entry per test, keyed by "file > title")
//   e2e/BUGS.md     the same, readable: open first, then fixed, newest first
// Written by ship.mjs (a red opens or updates an entry; a pass of an open one marks it "passing again") and by fix.mjs
// (what the agent changed, its claims). Edit the "note" field in bugs.json by hand to add context; it is kept.
import fs from 'node:fs';
import path from 'node:path';
import { cfg } from './common.mjs';

const DATA = path.join(import.meta.dirname, 'bugs.json');
const PAGE = path.join(import.meta.dirname, 'BUGS.md');
const now = () => new Date().toISOString();
const key = (x) => `${x.file} > ${x.title}`;
const load = () => (fs.existsSync(DATA) ? JSON.parse(fs.readFileSync(DATA, 'utf8')) : { bugs: {} });

/** After a test run: open or update every red; a passing test whose entry is open is marked passing again. */
export function recordRun(results, { scope = 'whole suite', runner = cfg.runner ?? 'e2e' } = {}) {
  const db = load();
  const at = now();
  for (const x of results) {
    const b = db.bugs[key(x)];
    if (x.status === 'failed') {
      if (!b || b.status !== 'open') db.bugs[key(x)] = { file: x.file, title: x.title, status: 'open', firstSeen: b?.firstSeen ?? at, reopened: b ? (b.reopened ?? 0) + 1 : 0, seen: (b?.seen ?? 0) + 1, lastSeen: at, error: oneLine(x.error), fixes: b?.fixes ?? [], note: b?.note ?? '' };
      else Object.assign(b, { seen: b.seen + 1, lastSeen: at, error: oneLine(x.error) });
    } else if (x.status === 'passed' && b?.status === 'open') Object.assign(b, { status: 'passing again', closedAt: at, closedBy: `green run (${scope}, ${runner})` });
  }
  save(db);
}

/** After a fix round: what the agent said and changed, for the tests it was given. */
export function recordFix(failed, { round, said, changed, reverted }) {
  const db = load();
  const claims = said.split('\n').map((l) => l.trim()).filter((l) => /^TEST-WRONG:/.test(l));
  const summary = said.split('\n').map((l) => l.trim()).filter((l) => l && !/^(TEST-WRONG|CHANGED):/.test(l)).slice(-6).join(' ');
  for (const x of failed) {
    const b = db.bugs[key(x)];
    if (!b) continue;
    b.fixes.push({ at: now(), round, by: 'fix.mjs agent', changed, summary: summary.slice(0, 600), claims: claims.filter((c) => c.includes(x.title.split(' > ').at(-1))), reverted });
  }
  save(db);
}

const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 400);
// Local time on a 12-hour clock (kit.config timeZone, else this machine's), e.g. 'Nov 24, 2026, 5:51 PM'.
const day = (iso) => (iso ? new Date(iso).toLocaleString('en-US', { timeZone: cfg.timeZone, year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');

function save(db) {
  fs.writeFileSync(DATA, JSON.stringify(db, null, 1));
  const all = Object.values(db.bugs).sort((a, b) => (b.lastSeen ?? '').localeCompare(a.lastSeen ?? ''));
  const open = all.filter((b) => b.status === 'open');
  const done = all.filter((b) => b.status !== 'open');
  const row = (b) => `| ${b.status} | ${b.file.replace(/^.*?\//, '')} | ${b.title.replaceAll('|', '/')} | ${day(b.firstSeen)} | ${b.seen} | ${b.fixes.length ? b.fixes.at(-1).changed || 'agent: no change' : ''} |`;
  const detail = (b) => [
    `### ${b.title}`,
    `- **File:** \`${b.file}\` · **Status:** ${b.status}${b.closedAt ? ` (${day(b.closedAt)}, ${b.closedBy})` : ''} · **First seen:** ${day(b.firstSeen)} · **Red runs:** ${b.seen}${b.reopened ? ` · **Reopened:** ${b.reopened}x` : ''}`,
    `- **Last error:** ${b.error || '(no message)'}`,
    ...(b.note ? [`- **Note:** ${b.note}`] : []),
    ...b.fixes.map((f) => `- **Fix round ${f.round}** (${day(f.at)}): changed ${f.changed || 'nothing'}${f.reverted?.length ? `; test edits put back: ${f.reverted.join(', ')}` : ''}. ${f.summary}${f.claims.length ? ` **Claims:** ${f.claims.join(' ')}` : ''}`),
  ].join('\n');
  const md = [
    '# Bugs found by the e2e suite',
    '',
    'Written by `e2e/ship.mjs` and `e2e/fix.mjs` (data: `e2e/bugs.json`; add context in an entry\'s `note`). Commit both files: this',
    'is the shared list every person and AI session reads before working on a red test.',
    '',
    `**Open: ${open.length}** · passing again or fixed: ${done.length} · updated ${day(now())}`,
    '',
    '| Status | File | Test | First seen | Red runs | Last fix changed |',
    '| --- | --- | --- | --- | --- | --- |',
    ...all.map(row),
    '',
    '## Details',
    '',
    ...all.map(detail).join('\n\n').split('\n'),
    '',
  ].join('\n');
  fs.writeFileSync(PAGE, md);
}
