---
name: GE ERP (GoldGram)
description: The gold retail ERP's counter and back office, on the Hallmark kit in the GoldGram store palette.
colors:
  cream-page: "#f7f4ef"
  white-card: "#ffffff"
  grouped-cream: "#f1ece3"
  navy-primary: "#192e5d"
  navy-deep: "#12244b"
  navy-ink: "#0e1b32"
  gold: "#c6a362"
  gold-light: "#e7d2a0"
  gold-text: "#8a6a2f"
  ink: "#20242e"
  ink-secondary: "#3d4250"
  ink-tertiary: "#5e6472"
  field-line: "#d9cfbe"
  info-blue: "#19558b"
  info-blue-mid: "#3386b8"
  info-blue-light: "#69afd3"
  success: "#2f7d4f"
  warning: "#8f6212"
  danger: "#b6483a"
typography:
  large:
    fontFamily: "Hallmark Plex (IBM Plex Sans Arabic / Latin), system-ui, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 700
  title:
    fontFamily: "Hallmark Plex"
    fontSize: "1.0625rem"
    fontWeight: 600
  body:
    fontFamily: "Hallmark Plex"
    fontSize: "0.8125rem"
    fontWeight: 400
  meta:
    fontFamily: "Hallmark Plex"
    fontSize: "0.75rem"
    fontWeight: 500
rounded:
  pill: "999px"
  card: "20px"
  well: "999px"
components:
  button-primary:
    backgroundColor: "{colors.navy-primary}"
    textColor: "{colors.white-card}"
    rounded: "{rounded.pill}"
    height: "32px"
  button-primary-hover:
    backgroundColor: "{colors.navy-deep}"
  button-soft:
    backgroundColor: "{colors.grouped-cream}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "32px"
  card:
    backgroundColor: "{colors.white-card}"
    rounded: "{rounded.card}"
  sidebar:
    backgroundColor: "{colors.navy-deep}"
    textColor: "#c9d1e4"
---

# Design System: GE ERP (GoldGram)

## Overview

**Creative North Star: "The Counter Slip"**

A calm, exact work surface for selling gold at a counter with a customer waiting. The look is the GoldGram store dashboard's identity (cream page, white cards, navy chrome, gold for what matters) built entirely from the **Hallmark** kit (`src/components/hallmark/`, Animate UI primitives, apple-design motion). This is an Operate surface: familiarity and speed beat expression; brand lives in precise details, not decoration.

The reference pages are the redesigned **Sales desk** (`/sales/desk`, `desk-one*`) and **Price board** (`/sales/price-board`, `board-new`). Every other ERP page is rebuilt on their method, module by module (Sales → Purchasing & items → Stocktake → Treasuries & banks → Expenses → Admin), each change shown to the owner as a sketch before it is built (vimpeccable §0c).

**Key Characteristics:**
- Squeezed, small controls: one 32 px height per row (28 px segmented), pills everywhere.
- Facts as inset `Group` + `Row` lists, never loose label/value spans.
- Finalizing actions live in the floating glass `ActionBar`, centred on the page area.
- Every state designed: loading, slow, empty, error, offline, read-only, locked, deleted.
- Arabic first (RTL, Egyptian colloquial), English second; numbers LTR.

## Colors

Warm cream and white surfaces, navy for structure and the one primary action, gold reserved for focus, selection and the current item.

### Primary
- **GoldGram Navy** (#192e5d): primary pills (Save, Complete, Create), the one main action per screen. Hover deepens to **Night Navy** (#12244b), which is also the sidebar.

### Secondary
- **Hallmark Gold** (#c6a362): the focus ring, selection, the current sidebar item's accent, the price-hold ring. Text on cream uses **Antique Gold** (#8a6a2f); soft highlights use **Champagne** (#e7d2a0 / #f6eedc).

### Tertiary
- **Ledger Blues** (#19558b, #3386b8, #69afd3): info states only (the accountant «محاسب» timer, «عند المحاسب», links) and chart series. Never a button fill.

### Neutral
- **Cream Page** (#f7f4ef): the page and window.
- **White Card** (#ffffff): cards, fields, wells.
- **Grouped Cream** (#f1ece3): grouped backgrounds, soft pills.
- **Ink** (#20242e), **Slate** (#3d4250), **Mist** (#5e6472): primary, secondary, tertiary text.
- **Field Line** (#d9cfbe): the one hairline around a field or well.

### Named Rules
**The One Primary Rule.** One navy pill per region. Everything else is a soft or plain pill.
**The Gold Means Focus Rule.** Gold marks where the person is (focus, selection, current item, the running timer); it is never a decorative fill.
**The State Word Rule.** Status is a `Chip` with a word; colour never carries meaning alone. Stock is «متاح» / «مش متاح» only, never a count.

## Typography

**Font:** Hallmark Plex (IBM Plex Sans Arabic + Latin, self-hosted), with system-ui fallback.

### Hierarchy
- **Large** (700, 1.625rem): the big total and the hold-timer countdown.
- **Title** (600, 1.0625rem): one page title (never repeated inside the page) and card titles.
- **Body** (400, 0.8125rem): rows, fields, pills.
- **Meta** (500, 0.75rem): group labels, hints, chips.

Numbers use tabular figures and stay LTR inside RTL. Times are a 12-hour Cairo clock with **AM / PM in both languages**. Arabic letter-spacing stays 0.

## Layout

The desk's ~80% layout is the model: a work column (operation, pieces, customer, payment) beside a quote column (hold timer card on top, today's prices, total, breakdown, WhatsApp). Phones stack: the price and timer first, the ActionBar docked. Lists are inset groups with live rows (`TapRow`), filters are compact pills in one row (`PillInput`, `RangePill`, `Picker`, `Segmented`). Content measure is capped on wide screens; nothing stretches edge to edge. Checked at 360, 390, 768, 1024, 1280, 1440 and 1920 px in both languages.

## Elevation & Depth

Mostly tonal: white cards on cream with a hairline. Real depth only on floating chrome: the glass `ActionBar` (layered shadow, so it reads above content) and the `Picker` sheet (glass, deeper shadow). Under reduced transparency glass turns solid.

## Shapes

Pills (999px) for every control and chip; 20px cards; number inputs inside a pill are their own white **wells** (999px, one hairline). One border per element.

**The One Ring Rule.** A focused field shows exactly one ring: its own 1.5px gold inset. No browser outline, no outer ring, no hairline plus ring. Double borders are prohibited.

## Components

- **Button** (`Button`): pill, 32px, variants primary (navy) / soft / plain / quiet / danger; press scales to 0.97.
- **ActionBar**: floating glass capsule centred on the page area (sidebar excluded), hugs its content, grows from the middle on a critically damped spring; holds every finalizing action.
- **Picker** (`Select`/`Combobox`): a pill that hugs its value with a `prefix`; tapping morphs its own surface into a glass sheet where it sits (search once >7 options, arrows/Enter/Esc).
- **PillInput / RangePill**: text and from–to filters inside one pill; RangePill numbers sit in two white wells, empty wells say «من» / «لحد».
- **Segmented**: 2–4 options, tight capsule track, raised white thumb, ~28px.
- **Group / Row**: inset lists for every fact (prices, totals, breakdown, history); long lists scroll inside their own box.
- **Chip**: state words with a tone (navy/gold/blue/green/amber/red).
- **HmHoldTimer**: the price-hold card on top of the quote column: emptying ring, countdown, «مبيعات · n» or «محاسب · n», and the held price. No «السعر ثابت لحد …» line while it runs (owner, 2026-12-06); a stopped price still explains itself.
- **Sidebar**: navy (#12244b), light text, the current item in champagne on a gold-tinted pill.

## Do's and Don'ts

- **Do** show a sketch of any new or moved UI and where it sits before building it.
- **Do** design every state; a page is not done until each state is seen.
- **Do** keep business logic verbatim when re-skinning a business component (`Hm*.tsx`).
- **Don't** use full-width buttons, mixed heights in a row, underlined text actions or bare icons as actions.
- **Don't** use full-width select boxes or popup-list dropdowns.
- **Don't** put Save or Complete inside a side panel.
- **Don't** draw two borders or rings on one element.
- **Don't** write م / ص for time, formal Arabic, or legacy screen codes.
