import { afterAll, test as plain } from 'e2e';
import { expect, seed } from './lib.ts';

// Gold purchase invoice through the real form (issue #2, owner 2026-11-04: one source). The weight is the item weight x the count,
// read only, and never sent; an item switched off after it was picked is refused under the item box in the reader's language.
let S: Awaited<ReturnType<typeof seed>>;

// The UI flows (weight from the item, nothing sent on an empty save, inactive item refused) are flow checks now: e2e-tests/flows/2026-11-29-business.md.

plain('purchase invoice API: a sent weight is refused, the coded seed invoice cannot be deleted', { platforms: ['node'], tags: ['api', 'purchases'] }, async () => {
  S ??= await seed();
  const r = await S.api('POST', '/purchase-invoices', { date: S.day, branchId: S.inv.branchId, lines: [{ itemId: S.item.id, quantity: 1, weight: 5000 }] });
  expect(r.status).toBe(400);
  expect(JSON.stringify(r.body)).toContain('lines.0.weight');
  expect((await S.api('DELETE', `/purchase-invoices/${S.inv.id}`)).status).toBe(409);
});

afterAll(async () => { if (S) await S.remove(); });
