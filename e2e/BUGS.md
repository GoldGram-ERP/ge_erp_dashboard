# Bugs found by the e2e suite

Written by `e2e/ship.mjs` and `e2e/fix.mjs` (data: `e2e/bugs.json`; add context in an entry's `note`). Commit both files: this
is the shared list every person and AI session reads before working on a red test.

**Open: 19** · passing again or fixed: 12 · updated Nov 29, 2026, 5:27 PM

| Status | File | Test | First seen | Red runs | Last fix changed |
| --- | --- | --- | --- | --- | --- |
| passing again | sales-reservation-ui.e2e.ts | reservation UI: create paid in cash, then convert to a sales invoice | Nov 29, 2026, 2:02 PM | 10 |  |
| passing again | sales-return-ui.e2e.ts | sales return UI: cash refund of a sold piece, body captured, saved | Nov 29, 2026, 2:02 PM | 8 |  |
| passing again | sales-gift-ui.e2e.ts | gift invoice UI: the switch asks for the recipient, and the body carries it (en) | Nov 29, 2026, 2:02 PM | 4 |  |
| passing again | sales-gift-ui.e2e.ts | gift invoice UI: the view shows the badge, the recipient and the buyer as internal, and the print box (en) | Nov 29, 2026, 2:02 PM | 4 |  |
| passing again | sales-gift-ui.e2e.ts | gift invoice UI: the switch asks for the recipient, and the body carries it (ar) | Nov 29, 2026, 2:02 PM | 4 |  |
| passing again | sales-gift-ui.e2e.ts | gift invoice UI: the view shows the badge, the recipient and the buyer as internal, and the print box (ar) | Nov 29, 2026, 2:02 PM | 4 |  |
| passing again | sales-ui.e2e.ts | sales invoice UI: cash payment, body captured, saved and listed (en) | Nov 29, 2026, 2:02 PM | 14 |  |
| passing again | sales-ui.e2e.ts | sales invoice UI: cash payment, body captured, saved and listed (ar) | Nov 29, 2026, 2:02 PM | 7 |  |
| passing again | sales-ui.e2e.ts | sales invoice UI: bank payment, body captured, saved and listed (en) | Nov 29, 2026, 2:02 PM | 7 |  |
| passing again | sales-ui.e2e.ts | sales invoice UI: mixed payment, body captured, saved and listed (en) | Nov 29, 2026, 2:02 PM | 7 |  |
| open | sales-desk-draft-choices.e2e.ts | sales desk draft: silver is saved with the desk's choices and reopens exactly, totals as the quote (ar) | Nov 29, 2026, 2:02 PM | 2 |  |
| open | sales-desk-draft-choices.e2e.ts | sales desk draft: buy is saved with the desk's choices and reopens exactly, totals as the quote (ar) | Nov 29, 2026, 2:02 PM | 2 |  |
| open | sales-desk-draft-choices.e2e.ts | sales desk draft: discount10 is saved with the desk's choices and reopens exactly, totals as the quote (ar) | Nov 29, 2026, 2:02 PM | 2 |  |
| open | sales-desk-draft-choices.e2e.ts | sales desk draft: manual is saved with the desk's choices and reopens exactly, totals as the quote (ar) | Nov 29, 2026, 2:02 PM | 2 |  |
| open | sales-desk-draft-choices.e2e.ts | sales desk draft: twopay is saved with the desk's choices and reopens exactly, totals as the quote (ar) | Nov 29, 2026, 2:02 PM | 2 |  |
| open | sales-desk-draft-choices.e2e.ts | sales desk draft: visa is saved with the desk's choices and reopens exactly, totals as the quote (ar) | Nov 29, 2026, 2:02 PM | 2 |  |
| open | sales-desk-draft-choices.e2e.ts | sales desk draft: silver is saved with the desk's choices and reopens exactly, totals as the quote (en) | Nov 29, 2026, 2:02 PM | 2 |  |
| open | sales-desk-draft-choices.e2e.ts | sales desk draft: buy is saved with the desk's choices and reopens exactly, totals as the quote (en) | Nov 29, 2026, 2:02 PM | 2 |  |
| open | sales-desk-draft-choices.e2e.ts | sales desk draft: discount10 is saved with the desk's choices and reopens exactly, totals as the quote (en) | Nov 29, 2026, 2:02 PM | 2 |  |
| open | sales-desk-draft-choices.e2e.ts | sales desk draft: manual is saved with the desk's choices and reopens exactly, totals as the quote (en) | Nov 29, 2026, 2:02 PM | 2 |  |
| open | sales-desk-draft-choices.e2e.ts | sales desk draft: twopay is saved with the desk's choices and reopens exactly, totals as the quote (en) | Nov 29, 2026, 2:02 PM | 2 |  |
| open | sales-desk-draft-choices.e2e.ts | sales desk draft: visa is saved with the desk's choices and reopens exactly, totals as the quote (en) | Nov 29, 2026, 2:02 PM | 2 |  |
| open | sales-desk-draft-choices.e2e.ts | sales desk draft: a Buy draft shows a quiet note, the Admin has no Complete, the drafts list marks it Buy (ar) | Nov 29, 2026, 2:02 PM | 2 |  |
| open | sales-desk-draft-choices.e2e.ts | sales desk draft: an older draft (no desk fields) opens as a gold sell paid in cash (ar) | Nov 29, 2026, 2:02 PM | 2 |  |
| open | sales-desk-draft-choices.e2e.ts | sales desk draft: refusals read in words, not codes (ar) | Nov 29, 2026, 2:02 PM | 2 |  |
| open | sales-desk-draft-choices.e2e.ts | sales desk draft: a Buy draft shows a quiet note, the Admin has no Complete, the drafts list marks it Buy (en) | Nov 29, 2026, 2:02 PM | 2 |  |
| open | sales-desk-draft-choices.e2e.ts | sales desk draft: an older draft (no desk fields) opens as a gold sell paid in cash (en) | Nov 29, 2026, 2:02 PM | 2 |  |
| open | sales-desk-draft-choices.e2e.ts | sales desk draft: refusals read in words, not codes (en) | Nov 29, 2026, 2:02 PM | 2 |  |
| open | sales-desk-draft-choices.e2e.ts | sales desk draft api: the new refusals | Nov 29, 2026, 2:02 PM | 2 |  |
| passing again | smoke.e2e.ts | sign in as superadmin lands on Home, sidebar items, sign out (ar) | Nov 29, 2026, 1:59 PM | 2 |  |
| passing again | smoke.e2e.ts | sign in as superadmin lands on Home, sidebar items, sign out (en) | Nov 29, 2026, 1:59 PM | 2 |  |

## Details

### reservation UI: create paid in cash, then convert to a sales invoice
- **File:** `tests/sales-reservation-ui.e2e.ts` · **Status:** passing again (Nov 29, 2026, 5:27 PM, green run (tests /sales-reservation/, e2e)) · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 10
- **Last error:** expect.poll(...).toBe(...) timed out after 15000 ms last: expected false to be true

### sales return UI: cash refund of a sold piece, body captured, saved
- **File:** `tests/sales-return-ui.e2e.ts` · **Status:** passing again (Nov 29, 2026, 5:16 PM, green run (tests /sales-return/, e2e)) · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 8
- **Last error:** expect.poll(...).toBeGreaterThan(...) timed out after 15000 ms last: expected 0 to be greater than 0

### gift invoice UI: the switch asks for the recipient, and the body carries it (en)
- **File:** `tests/sales-gift-ui.e2e.ts` · **Status:** passing again (Nov 29, 2026, 5:10 PM, green run (tests /sales-(ui|gift|reservation|return)/, e2e)) · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 4
- **Last error:** locator matched no nodes within locator("#f-isGift")

### gift invoice UI: the view shows the badge, the recipient and the buyer as internal, and the print box (en)
- **File:** `tests/sales-gift-ui.e2e.ts` · **Status:** passing again (Nov 29, 2026, 5:10 PM, green run (tests /sales-(ui|gift|reservation|return)/, e2e)) · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 4
- **Last error:** Cannot read properties of undefined (reading 'total')

### gift invoice UI: the switch asks for the recipient, and the body carries it (ar)
- **File:** `tests/sales-gift-ui.e2e.ts` · **Status:** passing again (Nov 29, 2026, 5:10 PM, green run (tests /sales-(ui|gift|reservation|return)/, e2e)) · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 4
- **Last error:** locator matched no nodes within locator("#f-isGift")

### gift invoice UI: the view shows the badge, the recipient and the buyer as internal, and the print box (ar)
- **File:** `tests/sales-gift-ui.e2e.ts` · **Status:** passing again (Nov 29, 2026, 5:10 PM, green run (tests /sales-(ui|gift|reservation|return)/, e2e)) · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 4
- **Last error:** Cannot read properties of undefined (reading 'total')

### sales invoice UI: cash payment, body captured, saved and listed (en)
- **File:** `tests/sales-ui.e2e.ts` · **Status:** passing again (Nov 29, 2026, 5:10 PM, green run (tests /sales-(ui|gift|reservation|return)/, e2e)) · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 14
- **Last error:** navigation failed: page.goto: Page crashed Call log: - navigating to "http://localhost:5201/en/sales/invoices?new=create", waiting until "load"

### sales invoice UI: cash payment, body captured, saved and listed (ar)
- **File:** `tests/sales-ui.e2e.ts` · **Status:** passing again (Nov 29, 2026, 2:36 PM, green run (tests /sales-(ui|gift|reservation|return)/, e2e)) · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 7
- **Last error:** locator matched no nodes within locator("#ws [data-k=branchId] .sel-btn")

### sales invoice UI: bank payment, body captured, saved and listed (en)
- **File:** `tests/sales-ui.e2e.ts` · **Status:** passing again (Nov 29, 2026, 2:36 PM, green run (tests /sales-(ui|gift|reservation|return)/, e2e)) · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 7
- **Last error:** locator matched no nodes within locator("#ws [data-k=branchId] .sel-btn")

### sales invoice UI: mixed payment, body captured, saved and listed (en)
- **File:** `tests/sales-ui.e2e.ts` · **Status:** passing again (Nov 29, 2026, 2:36 PM, green run (tests /sales-(ui|gift|reservation|return)/, e2e)) · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 7
- **Last error:** locator matched no nodes within locator("#ws [data-k=branchId] .sel-btn")

### sales desk draft: silver is saved with the desk's choices and reopens exactly, totals as the quote (ar)
- **File:** `tests/sales-desk-draft-choices.e2e.ts` · **Status:** open · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 2
- **Last error:** setCookies failed: browserContext.addCookies: Protocol error (Storage.setCookies): Invalid cookie fields

### sales desk draft: buy is saved with the desk's choices and reopens exactly, totals as the quote (ar)
- **File:** `tests/sales-desk-draft-choices.e2e.ts` · **Status:** open · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 2
- **Last error:** setCookies failed: browserContext.addCookies: Protocol error (Storage.setCookies): Invalid cookie fields

### sales desk draft: discount10 is saved with the desk's choices and reopens exactly, totals as the quote (ar)
- **File:** `tests/sales-desk-draft-choices.e2e.ts` · **Status:** open · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 2
- **Last error:** setCookies failed: browserContext.addCookies: Protocol error (Storage.setCookies): Invalid cookie fields

### sales desk draft: manual is saved with the desk's choices and reopens exactly, totals as the quote (ar)
- **File:** `tests/sales-desk-draft-choices.e2e.ts` · **Status:** open · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 2
- **Last error:** setCookies failed: browserContext.addCookies: Protocol error (Storage.setCookies): Invalid cookie fields

### sales desk draft: twopay is saved with the desk's choices and reopens exactly, totals as the quote (ar)
- **File:** `tests/sales-desk-draft-choices.e2e.ts` · **Status:** open · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 2
- **Last error:** setCookies failed: browserContext.addCookies: Protocol error (Storage.setCookies): Invalid cookie fields

### sales desk draft: visa is saved with the desk's choices and reopens exactly, totals as the quote (ar)
- **File:** `tests/sales-desk-draft-choices.e2e.ts` · **Status:** open · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 2
- **Last error:** setCookies failed: browserContext.addCookies: Protocol error (Storage.setCookies): Invalid cookie fields

### sales desk draft: silver is saved with the desk's choices and reopens exactly, totals as the quote (en)
- **File:** `tests/sales-desk-draft-choices.e2e.ts` · **Status:** open · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 2
- **Last error:** setCookies failed: browserContext.addCookies: Protocol error (Storage.setCookies): Invalid cookie fields

### sales desk draft: buy is saved with the desk's choices and reopens exactly, totals as the quote (en)
- **File:** `tests/sales-desk-draft-choices.e2e.ts` · **Status:** open · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 2
- **Last error:** setCookies failed: browserContext.addCookies: Protocol error (Storage.setCookies): Invalid cookie fields

### sales desk draft: discount10 is saved with the desk's choices and reopens exactly, totals as the quote (en)
- **File:** `tests/sales-desk-draft-choices.e2e.ts` · **Status:** open · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 2
- **Last error:** setCookies failed: browserContext.addCookies: Protocol error (Storage.setCookies): Invalid cookie fields

### sales desk draft: manual is saved with the desk's choices and reopens exactly, totals as the quote (en)
- **File:** `tests/sales-desk-draft-choices.e2e.ts` · **Status:** open · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 2
- **Last error:** setCookies failed: browserContext.addCookies: Protocol error (Storage.setCookies): Invalid cookie fields

### sales desk draft: twopay is saved with the desk's choices and reopens exactly, totals as the quote (en)
- **File:** `tests/sales-desk-draft-choices.e2e.ts` · **Status:** open · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 2
- **Last error:** setCookies failed: browserContext.addCookies: Protocol error (Storage.setCookies): Invalid cookie fields

### sales desk draft: visa is saved with the desk's choices and reopens exactly, totals as the quote (en)
- **File:** `tests/sales-desk-draft-choices.e2e.ts` · **Status:** open · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 2
- **Last error:** setCookies failed: browserContext.addCookies: Protocol error (Storage.setCookies): Invalid cookie fields

### sales desk draft: a Buy draft shows a quiet note, the Admin has no Complete, the drafts list marks it Buy (ar)
- **File:** `tests/sales-desk-draft-choices.e2e.ts` · **Status:** open · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 2
- **Last error:** Cannot read properties of undefined (reading 'id')

### sales desk draft: an older draft (no desk fields) opens as a gold sell paid in cash (ar)
- **File:** `tests/sales-desk-draft-choices.e2e.ts` · **Status:** open · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 2
- **Last error:** Cannot read properties of undefined (reading 'id')

### sales desk draft: refusals read in words, not codes (ar)
- **File:** `tests/sales-desk-draft-choices.e2e.ts` · **Status:** open · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 2
- **Last error:** setCookies failed: browserContext.addCookies: Protocol error (Storage.setCookies): Invalid cookie fields

### sales desk draft: a Buy draft shows a quiet note, the Admin has no Complete, the drafts list marks it Buy (en)
- **File:** `tests/sales-desk-draft-choices.e2e.ts` · **Status:** open · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 2
- **Last error:** Cannot read properties of undefined (reading 'id')

### sales desk draft: an older draft (no desk fields) opens as a gold sell paid in cash (en)
- **File:** `tests/sales-desk-draft-choices.e2e.ts` · **Status:** open · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 2
- **Last error:** Cannot read properties of undefined (reading 'id')

### sales desk draft: refusals read in words, not codes (en)
- **File:** `tests/sales-desk-draft-choices.e2e.ts` · **Status:** open · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 2
- **Last error:** setCookies failed: browserContext.addCookies: Protocol error (Storage.setCookies): Invalid cookie fields

### sales desk draft api: the new refusals
- **File:** `tests/sales-desk-draft-choices.e2e.ts` · **Status:** open · **First seen:** Nov 29, 2026, 2:02 PM · **Red runs:** 2
- **Last error:** Cannot read properties of undefined (reading 'id')

### sign in as superadmin lands on Home, sidebar items, sign out (ar)
- **File:** `tests/smoke.e2e.ts` · **Status:** passing again (Nov 29, 2026, 2:01 PM, green run (tests /smoke/, e2e)) · **First seen:** Nov 29, 2026, 1:59 PM · **Red runs:** 2
- **Last error:** expected ["/ar","/ar/whats-new","/ar/sales/desk","/ar/sales/price-board","/ar/sales/invoices","/ar/sales/reservations","/ar/sales/customer-orders","/ar/sales/returns","/ar/sales/pieces","/ar/buy/items","/ar/buy/purchases","/ar/buy/merchants","/ar/stock/count","/ar/stock/branch-stock","/ar/money/cash","/ar/money/treasuries","/ar/money/transfers","/ar/money/banks","/ar/money/bank-movements","/ar/mon

### sign in as superadmin lands on Home, sidebar items, sign out (en)
- **File:** `tests/smoke.e2e.ts` · **Status:** passing again (Nov 29, 2026, 2:01 PM, green run (tests /smoke/, e2e)) · **First seen:** Nov 29, 2026, 1:59 PM · **Red runs:** 2
- **Last error:** expected ["/en","/en/whats-new","/en/sales/desk","/en/sales/price-board","/en/sales/invoices","/en/sales/reservations","/en/sales/customer-orders","/en/sales/returns","/en/sales/pieces","/en/buy/items","/en/buy/purchases","/en/buy/merchants","/en/stock/count","/en/stock/branch-stock","/en/money/cash","/en/money/treasuries","/en/money/transfers","/en/money/banks","/en/money/bank-movements","/en/mon
