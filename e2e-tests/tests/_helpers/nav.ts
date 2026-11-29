import { expect } from 'e2e';

/**
 * Client-side navigation through Next's app router, as a click on a nav link does: no server render and no reload of the
 * app's JavaScript (about half the time of a full `app.open`, and less CPU). Use it for the 2nd, 3rd ... page of a test;
 * keep `app.open` where the first server render, a redirect or an HTTP status is what is being tested.
 * Other frameworks: replace the push with your router's (Vue `window.__VUE_ROUTER__`, or click a real nav link).
 */
export async function go(browser: any, path: string) {
  const mark = () => browser.evaluate(() => `${location.pathname}|${document.querySelector('h1')?.textContent ?? ''}`) as Promise<string>;
  const before = await mark();
  if (before.startsWith(`${path.split('?')[0]}|`)) return; // already there (a redirect landed on it)
  // A server-rendered heading shows before hydration; pushing that early throws "Router action dispatched before
  // initialization" under load. Next sets the router's dispatch while its root renders; <body> is a descendant, so a
  // React fiber on <body> means the router is ready.
  await expect
    .poll(() => browser.evaluate(() => Object.keys(document.body).some((k) => k.startsWith('__reactFiber$'))), { timeout: 25_000, message: `hydrated before going to ${path}` })
    .toBe(true);
  await browser.evaluate((p: string) => (window as any).next.router.push(p), path);
  await expect
    .poll(async () => { const now = await mark(); return now !== before && !now.endsWith('|'); }, { timeout: 25_000, message: `client navigation to ${path}` })
    .toBe(true);
}
