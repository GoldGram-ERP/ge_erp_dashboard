// What changed since the last green e2e run, by CONTENT (git), deletions included; file times only without git.
// The baseline is a snapshot commit kept in the private ref refs/e2e/last-green, built from a temporary index: the branch,
// the real index and `git log` are never touched, and nothing of yours is committed.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app, cfg, rel, tests, tmp, walk } from './common.mjs';

const REF = 'refs/e2e/last-green';
const STAMP = path.join(tmp, 'e2e-stamp');
const git = (args, env = {}) => spawnSync('git', args, { cwd: app, env: { ...process.env, ...env }, encoding: 'utf8', windowsHide: true });
export const hasGit = () => git(['rev-parse', '--is-inside-work-tree']).stdout?.trim() === 'true';

/** The working tree as a git tree id (tracked and untracked files, .gitignore respected), without touching the real index. */
export function snapshot() {
  if (!hasGit()) return { tree: null, at: Date.now() };
  const idx = path.join(os.tmpdir(), `e2e-index-${process.pid}-${Date.now()}`);
  try {
    const env = { GIT_INDEX_FILE: idx };
    const add = git(['add', '-A', '.'], env);
    if (add.status !== 0) throw new Error(add.stderr);
    return { tree: git(['write-tree'], env).stdout.trim(), at: Date.now() };
  } finally {
    fs.rmSync(idx, { force: true });
  }
}

/** Changed paths (relative to the app folder, forward slashes) since the last green run; null when there is none yet. */
export function changedSince(snap) {
  if (snap.tree) {
    const base = git(['rev-parse', '--verify', '-q', `${REF}^{tree}`]).stdout.trim();
    if (!base) return null;
    const prefix = git(['rev-parse', '--show-prefix']).stdout.trim(); // the app may sit in a subfolder of the repo
    return git(['diff', '--name-only', '--no-renames', base, snap.tree]).stdout.split('\n').filter(Boolean).map((f) => f.slice(prefix.length));
  }
  if (!fs.existsSync(STAMP)) return null; // no git: file times since the stamp (cannot see deletions)
  const since = fs.statSync(STAMP).mtimeMs;
  return [...cfg.buildInputs.map((f) => path.join(app, f)), tests]
    .flatMap(walk)
    .filter((f) => !f.includes(`${path.sep}node_modules${path.sep}`) && fs.statSync(f).mtimeMs > since)
    .map(rel);
}

/** Record `snap` (taken at the START of a green run) as the new baseline. */
export function markGreen(snap) {
  if (snap.tree) {
    const who = { GIT_AUTHOR_NAME: 'e2e', GIT_AUTHOR_EMAIL: 'e2e@localhost', GIT_COMMITTER_NAME: 'e2e', GIT_COMMITTER_EMAIL: 'e2e@localhost' };
    const c = git(['commit-tree', snap.tree, '-m', `e2e last green ${new Date(snap.at).toISOString()}`], who).stdout.trim();
    if (c) git(['update-ref', REF, c]);
  }
  fs.mkdirSync(tmp, { recursive: true });
  fs.writeFileSync(STAMP, new Date(snap.at).toISOString());
  fs.utimesSync(STAMP, new Date(snap.at), new Date(snap.at));
}
