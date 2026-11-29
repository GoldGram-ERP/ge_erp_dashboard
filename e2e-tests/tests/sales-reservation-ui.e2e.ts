import { afterAll } from 'e2e';
import { test, expect, seed, capture } from './lib.ts';

// Reservation through the real form (the line priced by the system, paid in full), then converted to an invoice (?new=create&reservation=<id>);
// bodies captured; everything deleted in cleanup.
let S: Awaited<ReturnType<typeof seed>>;

test('reservation UI: create paid in cash, then convert to a sales invoice', { tags: ['e2e', 'sales'], requires: ['browser'] }, async ({ go, browser, screen, shot }) => {
  S ??= await seed();
  const seenR = await capture(browser, /\/reservations(\?|$)/, ['POST']);
  await go('superadmin', '/sales/reservations?new=create', 'en');
  // one branch: the form fills it in; pick it only when it is not set
  await expect(browser.locator('#ws #branchId')).toBeVisible();
  if (!(await browser.evaluate(() => document.querySelector('#ws #branchId')?.textContent ?? '')).includes('Main branch')) {
    await browser.locator('#ws #branchId').tap();
    await screen.getByRole('option', 'Main branch').tap();
  }
  await browser.locator('#ws #f-customerPhone').fill('01012345678');
  await browser.locator('#ws #f-customerName').fill('E2E Customer');
  await browser.locator('#ws #f-nationalId').fill('29001010123456'); // the customer block now needs the National ID (14 digits)
  await browser.locator('#ws #it0-btn').tap();
  await browser.locator('.sel-search input').fill(`E2E Ring ${S.tag}`); // the item list is long: search it first
  await screen.getByRole('option', new RegExp(`^E2E Ring ${S.tag} · 21`)).tap(); // the option also carries the item sub-line
  await browser.locator('#ws #iq0').fill('1');
  await expect(browser.locator('#ws #ip0 [data-price]')).toBeVisible();
  const price = (await S.api('GET', `/reservations/line-price?itemId=${S.item.id}&quantity=1&date=${S.day}`)).body.linePrice as number;
  await browser.locator('#ws #f-cash').fill(`${Math.trunc(price / 100)}.${String(price % 100).padStart(2, '0')}`);
  await shot('reservation-1-filled');
  await browser.locator('#ws #sec-save').tap();
  await expect.poll(() => seenR.length).toBe(1);
  expect(seenR[0].body).toMatchObject({ customerPhone: '01012345678', customerName: 'E2E Customer', lines: [{ itemId: S.item.id, quantity: 1 }], cash: price });
  await shot('reservation-2-saved');
  const rs = (await S.api('GET', '/reservations?search=01012345678')).body.items as any[];
  expect(rs.length).toBeGreaterThan(0);
  for (const r of rs) S.created.reservations.push(r.id);
  // convert
  const seenI = await capture(browser, /\/sales-invoices(\?|$)/, ['POST']);
  // A reservation becomes an invoice once it HOLDS its pieces (issue #190, the "Add pieces to the reservation" step); the invoice then sells exactly those.
  const held = await S.api('PUT', `/reservations/${rs[0].id}/pieces`, { pieceCodes: [S.pieces[0].pieceCode] });
  expect(held.status).toBe(200);
  await go('superadmin', `/sales/invoices?new=create&reservation=${rs[0].id}`, 'en');
  await expect(browser.locator('#ws #held-note')).toBeVisible();
  await expect(browser.locator('#ws #fillRows')).toContainText(`E2E Ring ${S.tag}`);
  await shot('reservation-3-convert-held');
  await browser.locator('#ws #sec-save').tap();
  await expect.poll(() => seenI.length).toBe(1);
  expect(seenI[0].body).toMatchObject({ invoiceType: 'reservation', reservationId: rs[0].id, bankPayments: [] });
  expect(seenI[0].body.lines).toBeUndefined(); // the backend sells the held pieces
  await expect.poll(async () => ((await S.api('GET', '/sales-invoices?search=01012345678')).body.items as any[]).length).toBeGreaterThan(0);
  for (const inv of (await S.api('GET', '/sales-invoices?search=01012345678')).body.items as any[]) S.created.invoices.push(inv.id);
  // the saved invoice sold the held piece
  await expect.poll(async () => {
    const list = (await S.api('GET', '/sales-invoices?search=01012345678')).body.items as any[];
    const full = await Promise.all(list.map(async (x) => (await S.api('GET', `/sales-invoices/${x.id}`)).body));
    return full.some((x: any) => x.reservation?.id === rs[0].id && x.lines?.some((l: any) => l.pieceCode === S.pieces[0].pieceCode));
  }, { timeout: 15_000 }).toBe(true);
  await shot('reservation-4-converted');
});

afterAll(async () => { if (S) await S.remove(); });
