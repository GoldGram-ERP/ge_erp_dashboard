// Everything project-specific lives here. The scripts beside this file read it and are otherwise the same for every app.
// GE ERP dashboard: Next.js 16 (webpack build), real backend (E2E_API) on the local dev database; facts in e2e-tests/PACE.md.
export default {
  // Folders, relative to the app folder (the parent of this e2e/ folder).
  tests: 'e2e-tests', // the e2e suite (its own package.json and node_modules)
  // The test runner the suite uses: 'e2e' (tester-army e2e, the default) or 'playwright' (@playwright/test, see
  // examples/playwright). Another runner: an adapter object, the same shape as the two in e2e/runners.mjs.
  runner: 'e2e',
  // Optional: where the test files are inside `tests`, and which files are tests. Defaults: 'tests', and *.e2e.ts for e2e
  // or *.spec.ts / *.test.ts for Playwright. Files or folders starting with `_` are helpers, never run.
  // testDir: 'tests',
  // testMatch: /\.spec\.ts$/,
  // Files whose change means "rebuild" (sizes and times are fingerprinted). Folders are walked.
  buildInputs: ['src', 'public', 'messages', 'next.config.mjs', 'package.json', 'package-lock.json', 'tsconfig.json', '.env', '.env.local'],
  // Copied into the build copy; these are left out (big, generated, or the suite itself).
  copyExclude: ['node_modules', '.next', '.tmp', 'e2e-tests', '.e2e', '.git'],

  // Build and serve, run inside the build copy. `{port}` is replaced per shard. Use the local binaries, not npx.
  build: ['node_modules/next/dist/bin/next', 'build', '--webpack'],
  start: ['node_modules/next/dist/bin/next', 'start', '-p', '{port}'],
  buildEnv: (appDir) => ({ TURBOPACK_ROOT: appDir + '/..' }), // Next.js: the copy's node_modules is a link (see README)
  basePort: 5201, // shards use basePort, basePort+1, ...
  warmPath: '/', // one GET per server before tests start (any page)

  // The dev server, for the changed-area runner.
  devPort: 3300,
  // A URL that puts the test data back to its seed, or null. Called before and after a dev-server run.
  resetPath: null, // e.g. '/api/mock/_reset' (POST)

  // Area map: [source path regex, test-file regex]. Every matching rule adds its files. Paths are relative to the app
  // folder with forward slashes. An edited test file always runs itself.
  areas: [
    // screens live in src/things (one file family per screen); routes are generic ([...path]) since the redesign
    [/^src\/things\/(desk-|board-|sales-desk)/, 'sales-desk'],
    [/^src\/things\/(sales-|payment-block|customer-)/, 'sales-'],
    [/^src\/things\/(gold-purchases|purchases-)/, 'purchase-'],
    [/^src\/things\/stocktake-/, 'stocktake'],
    [/^src\/things\/(gold-|price-)/, 'gold-'],
    [/^src\/things\/(users?-|admin-)/, 'users-|roles-'],
    [/^src\/things\/(bank|treasur|cash-|money-)/, 'banks|payments|money'],
    [/^src\/things\/item/, 'item'],
  ],
  // Shared code: a change here can reach every test, so the run must be the whole suite (a Delivery).
  everything: /^src\/(lib|api|components|i18n|nav|app)\/|^messages\/|^package(-lock)?\.json|^next\.config|^tsconfig|^e2e-tests\/(lib|tests\/_helpers|e2e\.config|package)/,
  // Changes that cannot affect an e2e test.
  ignore: /\.md$|\.test\.tsx?$|^e2e\/|^\.tmp\//,

  // Shards: min(logical CPUs - 2, free RAM / ramPerShardGB). Measure once on your machine (README) and set maxShards.
  ramPerShardGB: 0.7,
  maxShards: null, // null = the formula above
  // Times in e2e/BUGS.md: an IANA zone such as 'Africa/Cairo', or undefined for this machine's own.
  timeZone: 'Africa/Cairo',
  minShardSeconds: 60, // each shard gets at least this much work, so one small area runs on one shard
};
