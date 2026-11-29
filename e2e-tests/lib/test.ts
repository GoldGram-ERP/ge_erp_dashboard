// The one import every test file uses: `import { test, apiTest, expect, describe, uid } from '../lib/test.ts'`.
//  - test     UI tests. Fixtures:
//               signIn(user)                     ADAPT: put a test user in the browser before app.open
//               api(user, method, path, body)    call your API (setup and read-back, never the thing under test)
//               watch.allow(status, pathPart)    an error the test provokes on purpose (404 page, 409 race, 422)
//             The error watcher is AUTOMATIC: every UI test fails when its page logged an uncaught error, an unhandled
//             rejection, a console.error, an http >= 400 nobody allowed (fetch and XHR), or Next's dev-overlay issues.
//  - apiTest  tests that only call the API: same `api`, no browser context at all (much cheaper).
import { test as base, describe, beforeAll, afterAll, beforeEach, afterEach } from '@e2e-dev/web';
import { expect } from 'e2e';

export { describe, beforeAll, afterAll, beforeEach, afterEach, expect };

/** A run-unique suffix: records a test creates are named with it, so parallel files and reruns never collide. */
export const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export type ApiResult = { status: number; body: any };
type SignIn = (user: string) => Promise<void>;
type Api = (user: string | null, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown) => Promise<ApiResult>;
type Watch = { allow: (status: number, pathPart: string) => void };

// ADAPT: your API's base path and how a request says who it is (a cookie, a bearer token from a test login, ...).
const API = '/api';
const who = (user: string | null): Record<string, string> => (user ? { cookie: `test_user=${user}` } : {});

const apiFixture = async ({ app }: { app: { baseUrl?: string } }, use: (a: Api) => Promise<void>) => {
  await use(async (user, method, path, body) => {
    const r = await fetch(new URL(`${API}${path}`, app.baseUrl!), {
      method,
      // x-e2e-setup: lets a test server skip its simulated network delay for setup calls only (README, "Test-side pace").
      headers: { 'content-type': 'application/json', 'x-e2e-setup': '1', ...who(user) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, body: await r.json().catch(() => null) };
  });
};

/** API-only tests: no browser fixture is touched, so e2e creates no browser context for them. */
export const apiTest = base.extend<{ api: Api }>({ api: apiFixture });

export const test = base.extend<{ signIn: SignIn; api: Api; watch: Watch }>({
  // ADAPT: sign a test user in. A cookie is the cheapest; a real login form belongs in its own auth tests only.
  signIn: async ({ browser, app }, use) => {
    await use(async (user) => {
      await browser.setCookies([{ url: app.baseUrl!, name: 'test_user', value: user }]);
    });
  },
  api: apiFixture,
  watch: [
    async ({ browser }, use) => {
      await browser.addInitScript(() => {
        const push = (m: string) => {
          if (/ResizeObserver loop/.test(m)) return; // Chrome's harmless notice, not an app error
          const a = JSON.parse(sessionStorage.getItem('__e2eErrs') || '[]');
          a.push(m.slice(0, 900)); // long enough for the first stack lines of an uncaught error
          sessionStorage.setItem('__e2eErrs', JSON.stringify(a));
        };
        // The first stack lines point at the code (chunk file:line:col on a build), so a rare error can be traced.
        window.addEventListener('error', (e) => {
          const stack = e.error?.stack ? String(e.error.stack).split('\n').slice(1, 6).map((l: string) => l.trim()).join(' | ') : '';
          push(`error: ${e.message}${stack ? ` @ ${stack}` : ''}`);
        });
        window.addEventListener('unhandledrejection', (e) => push(`rejection: ${String(e.reason)}`));
        const ce = console.error;
        console.error = (...a: unknown[]) => {
          push(`console.error: ${a.map(String).join(' ')}`);
          ce.apply(console, a);
        };
        const f = window.fetch;
        window.fetch = async (...a: Parameters<typeof fetch>) => {
          const r = await f(...a);
          if (r.status >= 400) push(`http ${r.status}: ${new URL(r.url, location.href).pathname}`);
          return r;
        };
        const send = XMLHttpRequest.prototype.send; // uploads often use XHR, which the fetch wrapper does not see
        XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, ...a: any[]) {
          this.addEventListener('loadend', () => {
            if (this.status >= 400) push(`http ${this.status}: ${new URL(this.responseURL || '/', location.href).pathname}`);
          });
          return send.apply(this, a as any);
        };
      });
      const allowed: Array<[number, string]> = [];
      await use({
        allow: (status, pathPart) => {
          if (!pathPart) throw new Error('watch.allow needs the path the error is expected on, so it cannot hide other errors');
          allowed.push([status, pathPart]);
        },
      });
      const url = await browser.url().catch(() => '');
      if (!url || url === 'about:blank') return; // the test never opened a page
      const seen: string[] = await browser.evaluate(() => {
        const overlay = [...document.querySelectorAll('nextjs-portal')].map((e) => e.shadowRoot?.textContent ?? '').join(' ');
        const issues = overlay.match(/\d+\s*Issues?/);
        const errs = JSON.parse(sessionStorage.getItem('__e2eErrs') || '[]');
        sessionStorage.removeItem('__e2eErrs'); // a serial group shares the page: the next test starts clean
        return [...errs, ...(issues ? [`dev overlay: ${issues[0]}`] : [])];
      });
      const bad = seen.filter((m) => {
        const h = m.match(/^http (\d+): (.*)$/);
        return !(h && allowed.some(([s, p]) => Number(h[1]) === s && h[2].includes(p)));
      });
      if (bad.length) throw new Error(`the app logged errors:\n  ${[...new Set(bad)].join('\n  ')}`);
    },
    { auto: true },
  ],
});
