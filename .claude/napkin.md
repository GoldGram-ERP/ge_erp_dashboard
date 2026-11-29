# Napkin Runbook

## Curation Rules
- Re-prioritize on every read.
- Keep recurring, high-value notes only.
- Max 10 items per category.
- Each item includes date + "Do instead".

## Execution & Validation (Highest Priority)
1. **[2026-11-29] Prove UI with flow checks on the hot-reload stack, never selector scripts**
   Do instead: e2e MCP `open_session` on http://localhost:3300, walk like a user, read values back from :8320, fix code; write `e2e-tests/flows/<date>-<area>.md`.
2. **[2026-11-29] The built dashboard reads the backend from `API_URL`, not `E2E_API`**
   Do instead: set `API_URL` for any server you start; otherwise every page shows "couldn't load".
3. **[2026-11-29] Rebuilding a shared build under running servers breaks other agents**
   Do instead: fix on the shared `next dev` stack (shows in seconds); no rebuild per fix.
4. **[2026-11-29] Merging teammates' work: old-layout forms collide with the redesign**
   Do instead: keep our redesigned block, then port his new behaviour into it (banners, required fields, conditionals) before committing the merge; run `npx tsc --noEmit`.

## Shell & Command Reliability
1. **[2026-11-29] @swc/core ≥1.16.12 breaks Cloudflare Workers Builds (ERR_SWC_NATIVE_CACHE)**
   Do instead: keep the npm override `"@swc/core": "1.16.2"` in package.json.

## Domain Behavior Guardrails
1. **[2026-11-29] Desk completions pay what the accountant recorded, per method**
   Do instead: use the shared recorded-pay logic in `desk-one-form.tsx` / `HmCompleteBuy.tsx` for Complete, Complete Buy and Confirm reservation.
2. **[2026-11-29] A field's error must clear when the field changes, including values set by code**
   Do instead: clear the field's error in the change handler (see `useFieldsForm.tsx`, purchase invoice branch/date/merchant).
3. **[2026-11-29] Password forms must submit by POST and stay disabled until hydrated**
   Do instead: `method="post"` on every password form; disable submit until interactive.
4. **[2026-11-29] After a save, refresh the list behind the page**
   Do instead: `invalidateQueries({ queryKey: ["thing", <thing id>] })` (not `reload()`, which closes the page).
5. **[2026-11-29] Messages and toasts must never sit under the floating ActionBar**
   Do instead: keep the bottom room for the bar; scroll a new alert above it.

## User Directives
1. **[2026-11-26] Design: GoldGram palette on the Hallmark kit, one focus ring, no double borders, no "…" placeholders, AM/PM in Arabic too, Egyptian Arabic**
   Do instead: follow `DESIGN.md`; show a sketch before new or moved UI (vimpeccable §0c).
