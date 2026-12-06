"use client";
// المصنعية والكاش باك: setup/item-fees. A bulk table of every active, complete item with its workmanship and cashback per gram (both editable
// in place), a search and category/karat filters, a bulk "set this value for the filtered rows", one Save for all changes: PATCH /items/fees
// { changes: [{ id, workmanshipValue, cashbackValue }] } in one transaction (a refused row saves nothing). Admin and Super admin only (the backend refuses anyone else).
// The rules (diff, bulk, validation, payload, refusals) are in item-fees-rules.ts and tested there.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ToastHost, Toggle, toast, useConfirm, useTableSort } from "@/components/ui";
import { ActionBar, Banner, Button, Chip, EmptyState, Group, Icons, Input, PageHeader, PillInput, Select, Segmented, Skeleton, Table, Td } from "@/components/hallmark";
import { api, ApiFailure, keepsKey, newSaveKey } from "@/lib/api";
import type { Option } from "@/lib/engine-types";
import { milligramsText } from "@/lib/format";
import { useMe } from "@/lib/session";
import { useT } from "@/lib/t";
import { revealFirstError } from "@/lib/submit-guard";
import { useAccess } from "./sales-access";
import { typedHundredths } from "./item-math";
import { applyBulk, changesOf, CONFIRM_ABOVE, filterRows, invalidCount, MAX_CHANGES, refusals, rowState, saveBody, setEdit, shown, toRows, cellState, type Edits, type Field, type FeeItem, type Filters, type Refusal } from "./item-fees-rules";

// Every active item of the paged list (the backend gives 20 at a time).
// Phones get one card per item (the six-column table would hide the fee inputs off-screen); one layout is rendered so the input ids stay unique.
const PHONE = "(max-width: 47.99rem)";
const usePhone = () => useSyncExternalStore((cb) => { const q = window.matchMedia(PHONE); q.addEventListener("change", cb); return () => q.removeEventListener("change", cb); }, () => window.matchMedia(PHONE).matches, () => false);

async function loadItems(): Promise<FeeItem[]> {
  const out: FeeItem[] = [];
  for (let page = 1; page <= 200; page++) {
    const r = await api("/items", { query: { active: "true", page } });
    const got: FeeItem[] = r?.items ?? [];
    out.push(...got);
    if (!got.length || out.length >= (r?.total ?? 0)) break;
  }
  return out;
}

export default function Page() {
  const tr = useT(), { t, L } = tr;
  const m = (k: string) => t("gold-accounts", `items.${k}`);
  const c = (k: string, v?: Record<string, string | number>) => t("common", k, v);
  const access = useAccess();
  const { data: me } = useMe();
  const qc = useQueryClient();
  const [confirm, dialog] = useConfirm();
  const items = useQuery({ queryKey: ["item-fees"], queryFn: loadItems, staleTime: 0, refetchOnWindowFocus: false });
  // The browser paints the remembered list first (stale-while-revalidate). In an editable grid that shows fees from before someone else's save, so the table waits for this visit's own answer.
  const visitedAt = useRef(Date.now());
  const fresh = items.data !== undefined && (items.dataUpdatedAt >= visitedAt.current || items.isError);
  const rows = useMemo(() => toRows(items.data ?? []), [items.data]);
  const [edits, setEditsState] = useState<Edits>({});
  const [filters, setFilters] = useState<Filters>({ q: "", categoryId: "", karat: "" });
  const [bulkField, setBulkField] = useState<Field>("workmanship");
  const [bulkValue, setBulkValue] = useState("");
  const [problems, setProblems] = useState<Refusal[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState("");
  // "Update the workmanship of all unsold pieces" (owner, 2026-12-06), on by default as on one item's edit: the pieces of every item whose workmanship changes
  // take it and today's price. Off: no piece is touched. Not a change of the table, so it is not an "edit" (no new save key, no unsaved-changes prompt).
  const [updateUnsold, setUpdateUnsold] = useState(true);
  const key = useRef(newSaveKey());
  const skipGuard = useRef(false);

  // every edit is another attempt: a new save key, and the old refusal list is stale
  const setEdits = (next: Edits) => { key.current = newSaveKey(); setProblems([]); setSaveErr(""); setEditsState(next); };
  const shownRows = useMemo(() => filterRows(rows, filters), [rows, filters]);
  // the fee columns sort by the SAVED value, so a row never jumps away while its fee is being typed
  const sorted = useTableSort(shownRows, { item: { kind: "text", get: (r) => r.itemName }, category: { kind: "text", get: (r) => r.categoryName }, karat: { kind: "number", get: (r) => r.karat },
    weight: { kind: "number", get: (r) => r.weight }, workmanship: { kind: "number", get: (r) => r.workmanship }, cashback: { kind: "number", get: (r) => r.cashback } });
  const changes = useMemo(() => changesOf(rows, edits), [rows, edits]);
  const invalid = invalidCount(rows, edits);
  const dirty = changes.length > 0 || invalid > 0;
  const bulkOk = typedHundredths(bulkValue) !== undefined && shownRows.length > 0;
  const word = (f: Field) => (f === "workmanship" ? m("workmanship") : m("cashback"));

  const categories = useMemo<Option[]>(() => [...new Map(rows.map((r) => [r.categoryId, r.categoryName])).entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => [id, name]), [rows]);
  const karats = useMemo<Option[]>(() => [...new Set(rows.map((r) => r.karat))].sort((a, b) => Number(a) - Number(b)).map((k) => [k, k]), [rows]);

  const countText = (n: number) => (n === 0 ? L("لا تعديلات", "No changes") : tr.isAr ? (n === 1 ? "تعديل واحد" : n === 2 ? "تعديلان" : n <= 10 ? `${n} تعديلات` : `${n} تعديلًا`) : `${n} ${n === 1 ? "change" : "changes"}`);
  const why = (message: string) => { const x = t("common", `fieldErrors.${message}`); return x !== `fieldErrors.${message}` ? x : tr.errorText({ message }); };

  // Leaving with unsaved changes asks first: closing the tab or reloading (the browser's own question), and any link inside the app.
  const ask = useRef(confirm);
  useEffect(() => { ask.current = confirm; });
  useEffect(() => {
    if (!dirty) return;
    const bye = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    const click = async (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || skipGuard.current || e.defaultPrevented) return;
      e.preventDefault(); e.stopPropagation();
      if (await ask.current({ title: c("unsaved.title"), text: c("unsaved.body"), ok: c("unsaved.leave"), cancel: c("unsaved.keepEditing"), danger: true })) { skipGuard.current = true; a.click(); }
    };
    window.addEventListener("beforeunload", bye);
    document.addEventListener("click", click, true);
    return () => { window.removeEventListener("beforeunload", bye); document.removeEventListener("click", click, true); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty]);

  async function save() {
    if (!navigator.onLine) { toast(c("offline"), { error: true }); return; }
    if (invalid) { setSaveErr(L("فيه خانات غلط. صحّحها وبعدين احفظ.", "Some values are wrong. Fix them, then save.")); revealFirstError(); return; }
    if (!changes.length) { setSaveErr(L("مفيش تعديلات تتحفظ.", "There are no changes to save.")); revealFirstError(); return; }
    setSaveErr("");
    if (changes.length > MAX_CHANGES) { toast(L(`احفظ ${MAX_CHANGES} صنف على الأكثر في المرة الواحدة.`, `Save ${MAX_CHANGES} items at most at a time.`), { error: true }); return; }
    if (changes.length > CONFIRM_ABOVE && !(await confirm({ title: L("حفظ التعديلات؟", "Save the changes?"), text: L(`سيتم تعديل ${changes.length} صنفاً. هل تريد المتابعة؟`, `${changes.length} items will change. Save them all?`), ok: c("saveChanges"), cancel: c("cancel") }))) return;
    setSaving(true); setProblems([]);
    try {
      const r = await api("/items/fees", { method: "PATCH", body: saveBody(changes, updateUnsold), saveKey: key.current });
      key.current = newSaveKey();
      toast(L(`تم حفظ ${r.changed} صنف.`, `Saved ${r.changed} ${r.changed === 1 ? "item" : "items"}.`));
      // as on one item's edit: how many unsold pieces took the new workmanship
      if (Number(r.repricedPieces) > 0) toast(L(`اتحدثت مصنعية ${r.repricedPieces} قطعة متباعتش`, `${r.repricedPieces} unsold pieces took the new workmanship`));
      // reload first, then drop the edits: dropped first, the old cached fees showed for the whole reload (the saved 2.25 read 1.50 again)
      await qc.invalidateQueries({ queryKey: ["item-fees"] });
      setEditsState({});
      void qc.invalidateQueries({ queryKey: ["gold-accounts"] });
    } catch (e) {
      if (!(e instanceof ApiFailure)) { toast(L("تعذّر الحفظ. حاول مرة أخرى.", "Could not save. Try again."), { error: true }); return; }
      if (!keepsKey(e)) key.current = newSaveKey();
      const list = refusals(e.error, changes, rows);
      if (list.length) { setProblems(list); revealFirstError(); toast(L("لم يُحفظ شيء: راجع الأصناف المرفوضة.", "Nothing was saved: check the refused items."), { error: true }); }
      else toast(e.error.message === "itemNotFound" ? L("لم يُحفظ شيء: صنف محذوف أو غير موجود. أعد تحميل الصفحة.", "Nothing was saved: an item was deleted or is missing. Reload the page.") : tr.errorText(e.error), { error: true });
    } finally { setSaving(false); }
  }

  if (me && !(me.userType === "admin" || me.userType === "super_admin") || (access.canOpen && me && !access.canOpen(["administration/settings"]))) return <div className="hallmark"><EmptyState icon={<Icons.Lock aria-hidden />} title={L("مش معاك صلاحية للصفحة دي", "You are not allowed to open this page")} body={L("الأدمن بس يقدر يعدّل المصنعية والكاش باك.", "Only an Admin can edit workmanship and cashback.")} /></div>;
  const cellProblem = (id: string, f: Field) => problems.some((p) => p.id === id && p.field === f);
  // Kit render (Hallmark): chips for the page state, compact filter pills, the bulk tool as one inset group, the grid as the kit table
  // with a white well per fee, Save and Discard in the floating ActionBar with the change count. The logic above is unchanged.
  const head = (k: string, label: string, num?: boolean) => {
    const col = sorted.col(k, label, { num }), s = col.sort;
    return s ? (
      <button type="button" onClick={s.onSort} aria-sort={s.dir === "asc" ? "ascending" : s.dir === "desc" ? "descending" : "none"} className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 hover:bg-fill ${num ? "flex-row-reverse" : ""}`}>
        {label}{s.dir === "asc" ? <Icons.ArrowUp aria-hidden className="size-3" /> : s.dir === "desc" ? <Icons.ArrowDown aria-hidden className="size-3" /> : <Icons.ArrowUpDown aria-hidden className="size-3 opacity-40" />}
      </button>
    ) : label;
  };
  const opts = (o: Option[]) => o.map(([value, label]) => ({ value: String(value), label: String(label) }));
  const phone = usePhone();
  const offline = typeof navigator !== "undefined" && !navigator.onLine;

  return (
    <div className="hallmark mx-auto flex w-full max-w-[64rem] flex-col gap-4 pt-1" id="fees-page">
      <PageHeader title={L("المصنعية والكاش باك", "Workmanship and cashback")} sub={L("عدّل المصنعية والكاش باك لكل جرام، وبعدين احفظ كل التعديلات مرة واحدة.", "Edit the workmanship and cashback per gram, then save every change at once.")} />
      <div className="flex flex-wrap items-center gap-2 empty:hidden">
        {dirty && <Chip tone="amber">{L("فيه تعديلات مش محفوظة", "Unsaved changes")}</Chip>}
        {offline && <Chip tone="carnelian" icon={<Icons.WifiOff aria-hidden />}>{L("مفيش إنترنت", "Offline")}</Chip>}
      </div>
      {(items.isPending || (items.data !== undefined && !fresh)) && <Skeleton lines={6} />}
      {items.isError && (
        <div role="alert"><Banner tone="error" icon={<Icons.TriangleAlert aria-hidden />} action={<Button size="sm" variant="soft" onClick={() => void items.refetch()}>{L("حاول تاني", "Try again")}</Button>}>{c("couldNotLoad")}</Banner></div>
      )}
      {items.data && fresh && (
        <>
          <div className="flex flex-wrap items-center gap-2" id="fees-filters">
            <span id="fee-q-wrap"><PillInput search width="16rem" value={filters.q} onChange={(v) => setFilters({ ...filters, q: v })} ariaLabel={c("search")} placeholder={m("searchPlaceholder")} /></span>
            <Select id="fee-category" prefix={m("cols.categoryName")} value={filters.categoryId} onChange={(v) => setFilters({ ...filters, categoryId: v })} options={[{ value: "", label: c("report.all") }, ...opts(categories)]} placeholder={c("report.all")} />
            <Select id="fee-karat" prefix={m("cols.karat")} value={filters.karat} onChange={(v) => setFilters({ ...filters, karat: v })} options={[{ value: "", label: c("report.all") }, ...opts(karats)]} placeholder={c("report.all")} />
            {(filters.q || filters.categoryId || filters.karat) && <Button size="sm" variant="soft" icon={<Icons.X aria-hidden />} onClick={() => setFilters({ q: "", categoryId: "", karat: "" })}>{L("امسح الفلتر", "Clear filters")}</Button>}
          </div>
          <Group title={L("قيمة واحدة لكل الصفوف اللي ظاهرة", "One value for every shown row")}>
            <div className="flex flex-wrap items-center gap-2 p-3" id="fees-bulk">
              <Segmented size="sm" label={L("القيمة المراد ضبطها", "Value to set")} value={bulkField} onChange={setBulkField} options={[{ value: "workmanship", label: m("workmanship") }, { value: "cashback", label: m("cashback") }]} />
              <span id="fee-bulk-value-wrap"><PillInput width="10rem" dir="ltr" inputMode="decimal" unit={L("ج.م/جم", "EGP/g")} placeholder="0.00" ariaLabel={L("القيمة لكل جرام (ج.م)", "Value per gram (EGP)")} invalid={bulkValue !== "" && typedHundredths(bulkValue) === undefined} value={bulkValue} onChange={setBulkValue} /></span>
              <Button id="fee-bulk-apply" size="md" variant="soft" disabled={!bulkOk} onClick={() => setEdits(applyBulk(edits, shownRows, bulkField, bulkValue))}>{L(`طبّق على الصفوف الظاهرة (${shownRows.length})`, `Apply to shown rows (${shownRows.length})`)}</Button>
              {bulkValue !== "" && typedHundredths(bulkValue) === undefined && <span className="meta font-medium text-danger" role="alert">{m("commissionInvalid")}</span>}
            </div>
          </Group>
          {problems.length > 0 && (
            <div id="fee-errors" role="alert" data-field-error>
              <Banner tone="error" icon={<Icons.TriangleAlert aria-hidden />}>
                <strong>{L("متحفظش حاجة. صلّح الأصناف دي واحفظ تاني:", "Nothing was saved. Fix these items and save again:")}</strong>
                <ul className="mt-1 list-disc ps-5">{problems.map((p, i) => <li key={i}><bdi dir="auto">{p.itemName}</bdi>{p.field ? ` (${word(p.field)})` : ""}: {why(p.message)}</li>)}</ul>
              </Banner>
            </div>
          )}
          {rows.length === 0
            ? <EmptyState icon={<Icons.PackageOpen aria-hidden />} title={L("مفيش أصناف نشطة كاملة", "No active, complete items")} body={L("كمّل الوزن والمصنعية في شاشة الأصناف الأول.", "Complete the weight and fees on the Items screen first.")} />
            : shownRows.length === 0
              ? <EmptyState icon={<Icons.SearchX aria-hidden />} title={L("مفيش أصناف بالفلتر ده", "No items match these filters")} body={L("غيّر البحث أو امسح الفلتر.", "Change the search or clear the filters.")}
                  action={<Button size="sm" variant="soft" onClick={() => setFilters({ q: "", categoryId: "", karat: "" })}>{L("امسح الفلتر", "Clear filters")}</Button>} />
              : (
                <div id="fees-table">
                {(() => {
                  // one fee box: the input, the old value once changed, the error once wrong (the same for the table and the phone card)
                  const box = (r: (typeof sorted.rows)[number], f: Field, wide?: boolean) => {
                    const st = cellState(r, edits, f), bad = st === "invalid" || cellProblem(r.id, f);
                    return (
                      <div className={`inline-flex flex-col gap-1 ${wide ? "items-stretch" : "items-end"}`} data-state={st} data-f={f} data-k={`${r.id}.${f}`} data-err={bad ? "" : undefined}>
                        <Input id={`fee-${f === "workmanship" ? "w" : "c"}-${r.id}`} dir="ltr" inputMode="decimal" autoComplete="off" aria-label={`${word(f)}: ${r.itemName}`} aria-invalid={bad}
                          className={`!h-8 text-end tabular-nums ${wide ? "!w-full" : "!w-24"}`} value={shown(r, edits, f)} onChange={(e) => setEdits(setEdit(edits, r, f, e.target.value))} />
                        {st === "changed" && <Chip tone="amber" className="self-end">{L("كانت", "was")} <span dir="ltr" className="tabular-nums">{r[f]}</span></Chip>}
                        {st === "invalid" && <span className="meta font-medium text-danger" role="alert">{L("٠ أو أكتر، برقمين عشريين", "0 or more, 2 decimals")}</span>}
                      </div>
                    );
                  };
                  if (phone) return (
                    <div className="hm-grp" role="list">
                      {sorted.rows.map((r) => {
                        const rs = rowState(r, edits);
                        return (
                          <div key={r.id} role="listitem" data-row={r.id} data-state={rs} className={`flex flex-col gap-2 px-3 py-3 [&+&]:border-t [&+&]:border-line ${rs === "same" ? "" : "bg-fill"}`}>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <bdi dir="auto" className="me-auto font-semibold">{r.itemName}</bdi>
                              <Chip><span dir="ltr">{r.karat}</span></Chip>
                              <span dir="ltr" className="meta tabular-nums">{milligramsText(r.weight)} g</span>
                            </div>
                            <bdi dir="auto" className="meta -mt-1.5">{r.categoryName}</bdi>
                            <div className="grid grid-cols-2 gap-3">
                              {(["workmanship", "cashback"] as Field[]).map((f) => (
                                <label key={f} className="flex min-w-0 flex-col gap-1">
                                  <span className="text-meta font-semibold text-tertiary">{m(f === "workmanship" ? "workmanshipValue" : "cashbackValue")}</span>
                                  {box(r, f, true)}
                                </label>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                  return (
                    <Table head={[head("item", m("cols.itemName")), head("category", m("cols.categoryName")), head("karat", m("cols.karat")), head("weight", m("weightG"), true), head("workmanship", m("workmanshipValue"), true), head("cashback", m("cashbackValue"), true)]}>
                      {sorted.rows.map((r) => {
                        const rs = rowState(r, edits);
                        return (
                          <tr key={r.id} aria-selected={rs === "changed"} data-row={r.id} data-state={rs} className={rs === "same" ? "" : "bg-fill"}>
                            <Td><bdi dir="auto" className="font-medium">{r.itemName}</bdi></Td>
                            <Td><bdi dir="auto" className="text-secondary">{r.categoryName}</bdi></Td>
                            <Td><Chip><span dir="ltr">{r.karat}</span></Chip></Td>
                            <Td className="text-end"><span dir="ltr" className="tabular-nums">{milligramsText(r.weight)}</span></Td>
                            <Td className="text-end">{box(r, "workmanship")}</Td>
                            <Td className="text-end">{box(r, "cashback")}</Td>
                          </tr>
                        );
                      })}
                    </Table>
                  );
                })()}
                </div>
              )}
          {saveErr && <div id="fee-save-err" role="alert" data-field-error><Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />}>{saveErr}</Banner></div>}
          <ActionBar label={L("الحفظ", "Save")} summary={<span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="meta" id="fee-count" role="status">{changes.length > 0 || invalid > 0 ? `${countText(changes.length)}${invalid ? ` · ${L(`${invalid} غلط`, `${invalid} to fix`)}` : ""}` : L("مفيش تعديلات", "No changes")}</span>
            {/* the same switch as one item's edit (owner, 2026-12-06): on, the unsold pieces of the items whose workmanship changes take it and today's price */}
            <Toggle id="fee-update-unsold" checked={updateUnsold} disabled={saving} onChange={(v) => setUpdateUnsold(v)}
              title={updateUnsold
                ? L("القطع اللي لسه متباعتش من الأصناف اللي مصنعيتها اتغيرت (في المخزون أو في تحويل أو محجوزة) هتاخد المصنعية الجديدة، وسعرها هيتحسب بسعر النهارده. القطع المباعة مش هتتغير.", "The unsold pieces (in stock, in a transfer or held by a reservation) of the items whose workmanship changes take the new workmanship, priced at today's gold price. Sold pieces never change.")
                : L("القطع الموجودة هتفضل بالمصنعية القديمة. المصنعية الجديدة هتتطبق على القطع اللي تتكود بعد كده بس.", "Existing pieces keep their old workmanship. The new workmanship applies only to pieces coded from now on.")}>
              {L("حدّث مصنعية كل القطع اللي متباعتش", "Update the workmanship of all unsold pieces")}
            </Toggle>
          </span>}>
            <Button id="fee-discard" variant="soft" disabled={saving || !dirty} onClick={() => setEdits({})}>{L("ارجع عن التعديلات", "Discard changes")}</Button>
            <Button variant="primary" id="fee-save" pending={saving} disabled={saving || offline} aria-busy={saving || undefined} icon={<Icons.Check aria-hidden />} onClick={() => void save()}>{saving ? c("saving") : c("saveChanges")}</Button>
          </ActionBar>
        </>
      )}
      {dialog}
      <ToastHost />
    </div>
  );
}
