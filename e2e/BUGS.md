# Bugs found by the e2e suite

Written by `e2e/ship.mjs` and `e2e/fix.mjs` (data: `e2e/bugs.json`; add context in an entry's `note`). Commit both files: this
is the shared list every person and AI session reads before working on a red test.

**Open: 0** · passing again or fixed: 2 · updated Nov 29, 2026, 2:01 PM

| Status | File | Test | First seen | Red runs | Last fix changed |
| --- | --- | --- | --- | --- | --- |
| passing again | smoke.e2e.ts | sign in as superadmin lands on Home, sidebar items, sign out (ar) | Nov 29, 2026, 1:59 PM | 2 |  |
| passing again | smoke.e2e.ts | sign in as superadmin lands on Home, sidebar items, sign out (en) | Nov 29, 2026, 1:59 PM | 2 |  |

## Details

### sign in as superadmin lands on Home, sidebar items, sign out (ar)
- **File:** `tests/smoke.e2e.ts` · **Status:** passing again (Nov 29, 2026, 2:01 PM, green run (tests /smoke/, e2e)) · **First seen:** Nov 29, 2026, 1:59 PM · **Red runs:** 2
- **Last error:** expected ["/ar","/ar/whats-new","/ar/sales/desk","/ar/sales/price-board","/ar/sales/invoices","/ar/sales/reservations","/ar/sales/customer-orders","/ar/sales/returns","/ar/sales/pieces","/ar/buy/items","/ar/buy/purchases","/ar/buy/merchants","/ar/stock/count","/ar/stock/branch-stock","/ar/money/cash","/ar/money/treasuries","/ar/money/transfers","/ar/money/banks","/ar/money/bank-movements","/ar/mon

### sign in as superadmin lands on Home, sidebar items, sign out (en)
- **File:** `tests/smoke.e2e.ts` · **Status:** passing again (Nov 29, 2026, 2:01 PM, green run (tests /smoke/, e2e)) · **First seen:** Nov 29, 2026, 1:59 PM · **Red runs:** 2
- **Last error:** expected ["/en","/en/whats-new","/en/sales/desk","/en/sales/price-board","/en/sales/invoices","/en/sales/reservations","/en/sales/customer-orders","/en/sales/returns","/en/sales/pieces","/en/buy/items","/en/buy/purchases","/en/buy/merchants","/en/stock/count","/en/stock/branch-stock","/en/money/cash","/en/money/treasuries","/en/money/transfers","/en/money/banks","/en/money/bank-movements","/en/mon
