# Preview environment: flow check, 17 December 2026

Where: `https://erp-preview.goldgram.eg` (dashboard `2.0.0+813191a`, API `cf392c5`), with a test account made only on the preview. Result: **green**, no code fix needed.

| Flow | Checked on screen | Checked by API | Result |
|---|---|---|---|
| Sign in (Arabic) | Home greets the user, "Admin" | session row, 200 | pass |
| Item search in Arabic | «ربع» lists 8 items | - | pass |
| Save purchase invoice | 2 x 0.25 g = 0.500 g, number 000002 | quantity 2, weight 500 mg | pass |
| Delete it | "Deleted", list empty | total 0 | pass |
| 11 screens, Arabic + English, 1440 + 390 | right direction, no sideways scroll | no 4xx/5xx, no page error | pass |
| Isolation | - | preview session on production: 401 | pass |

Screens: home, sales desk, pieces, what's new, items, purchases, merchants, sales invoices, reservations, customer orders, account.

- The first page after the first deploy took more than 10 seconds to sign in (cold Worker); the sign-in call took 0.6 s when measured next.
- Not covered: sales, cash, stocktake and expense writes; wrong password; other roles.
- Cleaned up: the test account, its sessions and its activity rows. Two deleted test invoices (numbers 1 and 2) stay marked as deleted, as the app does.
- Production was only read: same API pod and image, both live database copies streaming.

![Desktop, Arabic](2026-12-17-preview-environment/desktop-ar-purchases.png)
![Phone, Arabic](2026-12-17-preview-environment/phone-ar-purchases.png)
![Desktop, English](2026-12-17-preview-environment/desktop-en-sales-desk.png)
![Phone, home](2026-12-17-preview-environment/phone-ar-home.png)
