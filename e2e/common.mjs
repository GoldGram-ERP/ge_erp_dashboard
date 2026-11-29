// Shared helpers for the kit's scripts: config, paths, copying the app, starting and stopping processes on any OS.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import cfg from './kit.config.mjs';

export { cfg };
export const app = path.resolve(import.meta.dirname, '..'); // the app folder
export const tests = path.join(app, cfg.tests);
export const copy = path.resolve(app, '..', '.e2e-build', path.basename(app)); // outside the app: its dev server never sees it
export const tmp = path.join(app, '.tmp');
export const e2eBin = path.join(tests, 'node_modules', 'e2e', 'dist', 'cli', 'bin.js');
export const isWin = process.platform === 'win32';
export const hide = { windowsHide: true }; // no console windows on Windows
export const sec = (ms) => `${(ms / 1000).toFixed(0)} s`;
export const rel = (f) => path.relative(app, f).replaceAll('\\', '/');

export const walk = (d) =>
  fs.existsSync(d) ? (fs.statSync(d).isDirectory() ? fs.readdirSync(d).flatMap((n) => walk(path.join(d, n))) : [d]) : [];

export const listening = (port) =>
  new Promise((r) => {
    const s = net.connect(port, '127.0.0.1');
    s.on('connect', () => (s.destroy(), r(true)));
    s.on('error', () => r(false));
  });

/** Mirror the app into the copy (deletions included), keeping the copy's build folder and node_modules link. */
export function syncCopy() {
  fs.mkdirSync(copy, { recursive: true });
  const skip = new Set(cfg.copyExclude);
  // Incremental, like rsync/robocopy: copy only files whose size or time differ, delete what the app no longer has.
  // (A full copy every run costs seconds on a big app, more with an antivirus scanning each file.)
  const list = (root) => fs.readdirSync(root).filter((n) => !skip.has(n)).flatMap((n) => walk(path.join(root, n))).map((f) => path.relative(root, f));
  const have = new Set(list(app));
  for (const f of list(copy)) if (!have.has(f)) fs.rmSync(path.join(copy, f), { force: true });
  for (const f of have) {
    const s = fs.statSync(path.join(app, f));
    const d = path.join(copy, f);
    const t = fs.existsSync(d) ? fs.statSync(d) : null;
    if (t && t.size === s.size && Math.abs(t.mtimeMs - s.mtimeMs) < 1) continue;
    fs.mkdirSync(path.dirname(d), { recursive: true });
    fs.copyFileSync(path.join(app, f), d);
    fs.utimesSync(d, s.atime, s.mtime); // keep the time, so the next run sees it unchanged
  }
  // Link the copy's node_modules to the app's. lstat, not existsSync: a link whose target is missing still exists.
  const nm = path.join(copy, 'node_modules');
  const linked = (() => { try { return fs.lstatSync(nm), true; } catch { return false; } })();
  if (!linked && fs.existsSync(path.join(app, 'node_modules'))) fs.symlinkSync(path.join(app, 'node_modules'), nm, isWin ? 'junction' : 'dir');
}

/** A configured command (build/start) for the copy: a script path (node_modules/... or *.js/*.mjs) runs with this Node. */
export function cmd(list, port) {
  const [first, ...rest] = list.map((x) => x.replace('{port}', String(port ?? '')));
  return first.startsWith('node_modules/') || /\.(c|m)?js$/.test(first) ? [process.execPath, [path.join(copy, first), ...rest]] : [first, rest];
}

export function startServer(port) {
  const [bin, args] = cmd(cfg.start, port);
  return spawn(bin, args, { cwd: copy, env: process.env, stdio: 'ignore', detached: !isWin, ...hide });
}

export function stopServer(child) {
  if (!child?.pid) return;
  if (isWin) spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], hide);
  else try { process.kill(-child.pid, 'SIGTERM'); } catch { /* already gone */ }
}

/** Only localhost: e2e never runs against a deployed host. */
export const assertLocal = (url) => {
  if (!/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(url)) throw new Error(`${url} is not local: e2e runs against localhost only`);
};
