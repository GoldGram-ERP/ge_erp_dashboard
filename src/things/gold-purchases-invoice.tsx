"use client";
// The purchase invoice as a full page (forms.create / forms.edit): number, branch, date, lines, totals. Port of gold-purchases-invoice.js.
// The backend gives the number (per branch and year) and the weights. A line's weight is the item weight x the count, read only (one source: the Items screen).
// An invoice is editable only until one line is coded, and for a normal user only 24 hours after the save (admin: any time): the refusals come back as words.
// An Admin or Super admin whose account has no branch picks the branch of a new invoice.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActionBar, Banner, Button, Chip, Field, Group, Icons, Input, Row as ListRow, Select } from "@/components/hallmark";
import { useQuery } from "@tanstack/react-query";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import type { CustomFormProps, Option, Row } from "@/lib/engine-types";
import { ItemPicker } from "@/components/fields/ItemPicker";
import { useItems } from "@/lib/items";
import { dateText, milligramsText, today } from "@/lib/format";
import { useMe } from "@/lib/session";
import { toast } from "@/components/engine";
import { revealFirstError } from "@/lib/submit-guard";
import { DatePicker } from "@/components/fields/DatePicker";
import { loadLookup } from "@/components/fields/useLookup";
import { LINES_MAX, itemProblem, lineWeightOf, readInvoice, totalsOf } from "./purchases-rules";

import { code6 as code6 } from "@/lib/code6";
const itemLabel = (code: unknown, name?: string) => `${code6(code)} · ${name || code6(code)}`;
const FIELD = /^(date|merchantId|lines\.\d+\.(itemId|quantity))$/;
type Line = { itemId: string; label: string; quantity: string; itemWeight: number | null };
const blank = (): Line => ({ itemId: "", label: "", quantity: "1", itemWeight: null });

/** The items of these ids, read in full (weight, workmanship, Active), by id. One that fails to load is left out. */
// Items read a moment ago are reused (the coding page re-reads them after every save); `fresh` reads them again, for when the answer must be current.
const ITEM_CACHE_MS = 20_000;
const itemCache = new Map<string, { at: number; row: Row }>();
export async function itemsById(ids: string[], fresh = false): Promise<Map<string, Row>> {
  const now = Date.now();
  const rows = await Promise.all([...new Set(ids)].map(async (id) => {
    const hit = itemCache.get(id);
    if (!fresh && hit && now - hit.at < ITEM_CACHE_MS) return hit.row;
    const row = await api(`/items/${id}`).catch(() => null);
    if (row) itemCache.set(id, { at: Date.now(), row }); else itemCache.delete(id);
    return row;
  }));
  return new Map(rows.filter((r): r is Row => !!r).map((r) => [r.id, r]));
}
const milligramsOrEmpty = (mg: number | undefined) => (mg === undefined ? "" : milligramsText(mg));

export function InvoiceForm({ row, close, reload, tr }: CustomFormProps) {
  const { t } = tr;
  const m = (k: string, v?: Record<string, string | number>) => t("gold-accounts", `purchaseInvoices.${k}`, v);
  const c = (k: string) => t("common", k);
  const { data: me } = useMe();
  const editing = Boolean(row);
  const picksBranch = !editing && !!me && me.userType !== "user";   // an Admin starts on their own branch and may pick another; the Super admin picks one
  // The merchant is for an Admin or the Super admin only (docs/designs/merchants.md): a branch user never sees the field, and the API refuses it.
  const isAdmin = !!me && me.userType !== "user";
  const [merchantId, setMerchantId] = useState<string>(row?.merchantId ?? "");
  const [merchants, setMerchants] = useState<[string, string][]>([]);
  const [date, setDate] = useState(editing ? dateText(row!.date) : today());
  const [branchId, setBranchId] = useState(me?.userType === "user" ? "" : (me?.branchId ?? ""));
  const [lines, setLines] = useState<Line[]>(editing ? (row!.lines as Row[]).map((l) => ({ itemId: l.itemId, label: itemLabel(l.itemCode, l.itemName), quantity: String(l.quantity), itemWeight: l.weight % l.quantity === 0 ? l.weight / l.quantity : null })) : [blank()]);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState("");
  const [saving, setSaving] = useState(false);
  const [branches, setBranches] = useState<[string, string][]>([]);
  // The items offered on a line (issue #34): every active item with its weight and workmanship, in the shared item picker (code, group and brand, brand filter).
  const { items: allItems } = useItems({ active: "true" });
  const offered = (allItems ?? []).filter((it) => !itemProblem(it));
  const saveKey = useRef(newSaveKey());
  const touch = () => { saveKey.current = newSaveKey(); };   // what is typed after a Save is another Save

  const fieldText = (name: string, key: string, label = "") => {
    const kind = name.split(".").pop();
    if (key === "invalid" && kind === "date") return m("dateInvalid");
    if (key === "invalid" && kind === "quantity") return m("quantityInvalid");
    if (kind === "itemId" && (key === "inactive" || key === "incomplete")) return m(key === "inactive" ? "itemInactive" : "itemIncomplete", { item: label });
    return t("common", `fieldErrors.${key}`);
  };
  const unerr = (k: string) => setErrs((e) => { if (!(k in e)) return e; const n = { ...e }; delete n[k]; return n; }); // a fixed field drops its own error at once
  const lineErr = (i: number, text?: string) => setErrs((e) => { const n = { ...e }; if (text) n[`lines.${i}.itemId`] = text; else delete n[`lines.${i}.itemId`]; return n; });
  // A chosen item fills the line weight; an inactive or incomplete one is not taken and says why.
  const pick = (l: Line, it: Row | undefined): Line => (it && !itemProblem(it) ? { ...l, itemId: it.id, itemWeight: it.weight } : { ...l, itemId: "", itemWeight: null });
  const problemText = (i: number, label: string, it: Row | undefined) => { const p = it && itemProblem(it); lineErr(i, p ? fieldText(`lines.${i}.itemId`, p, label) : undefined); };

  const branchName = useQuery({ enabled: editing, queryKey: ["branch-name", row?.branchId], queryFn: () => api(`/branches/${row!.branchId}`).then((b) => b.branchName as string) });
  // Editing: the weight follows the item as it is now (the backend works it out the same way on Save).
  useEffect(() => {
    if (!editing) return;
    itemsById((row!.lines as Row[]).map((l) => l.itemId), true).then((items) => {
      setLines((ls) => ls.map((l) => { const it = items.get(l.itemId); return it ? { ...l, itemWeight: it.weight ?? null } : l; }));
      (row!.lines as Row[]).forEach((l, i) => problemText(i, itemLabel(l.itemCode, l.itemName), items.get(l.itemId)));
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (picksBranch) loadLookup({ path: "/branches", value: "id", label: "branchName" }).then((o) => setBranches(o as [string, string][])).catch(() => {}); }, [picksBranch]);
  useEffect(() => {
    if (!isAdmin) return;
    loadLookup({ path: "/merchants", value: "id", label: "merchantName", query: { active: "yes" } }).then((o) => {
      const list = o as [string, string][];
      // A merchant already on this invoice stays pickable even when he has since been set inactive.
      setMerchants(row?.merchantId && !list.some(([id]) => id === row.merchantId) ? [[row.merchantId, row.merchantName ?? ""], ...list] : list);
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);
  const next = useQuery({
    enabled: !editing && (!picksBranch || !!branchId), retry: false,
    queryKey: ["next-number", "purchase_invoice", branchId, date.slice(0, 4)],
    queryFn: () => api<{ next: number }>("/document-numbers/next", { query: { documentType: "purchase_invoice", branchId: branchId || undefined, year: date.slice(0, 4) || undefined } }),
  });


  const setLine = (i: number, patch: Partial<Line>) => { touch(); setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l))); };
  const tot = totalsOf(lines);

  async function save() {
    if (saving) return;
    if (!navigator.onLine) { toast(c("offline"), { error: true }); return; }
    const r = readInvoice({ date, lines });
    const e = Object.fromEntries(Object.entries(r.errors).map(([k, v]) => [k, fieldText(k, v)]));
    if (picksBranch && !branchId) e.branchId = m("branchRequired");
    setBanner(""); setErrs(e);
    if (Object.keys(e).length) { revealFirstError(); return; }
    if (!r.payload) { setBanner(tr.L("راجع بيانات الفاتورة", "Check the invoice details")); revealFirstError(); return; }
    setSaving(true);
    try {
      const payload = isAdmin ? { ...r.payload, merchantId: merchantId || null } : r.payload;
      const body = editing ? { ...payload, version: row!.version } : { ...payload, ...(picksBranch ? { branchId } : {}) };
      const saved = await api(editing ? `/purchase-invoices/${row!.id}` : "/purchase-invoices", { method: editing ? "PATCH" : "POST", body, saveKey: saveKey.current });
      toast(editing ? m("changesSaved") : m("savedNumber", { code: code6(saved.invoiceNumber) }));
      reload();
    } catch (err) {
      setSaving(false);
      if (!(err instanceof ApiFailure)) { setBanner(tr.errorText({ message: "serverUnreachable" })); revealFirstError(); return; }
      const fields = (Array.isArray(err.error.fields) ? err.error.fields : []) as { field: string; message: string }[];
      const refused = Object.fromEntries(fields.filter((f) => FIELD.test(f.field) || f.field === "branch" || f.field === "branchId")
        .map((f) => [FIELD.test(f.field) ? f.field : "branchId", f.field === "branch" || f.field === "branchId" ? m("branchRequired") : fieldText(f.field, f.message, lines[Number(f.field.split(".")[1])]?.label)]));
      if (Object.keys(refused).length) setErrs(refused); else setBanner(tr.errorText(err.error));
      revealFirstError();   // editWindowClosed, invoiceCoded, notYourInvoice, changedByAnother ...
    }
  }

  const numberText = editing ? code6(row!.invoiceNumber) : next.data ? code6(next.data.next) : "";
  // Kit render (Hallmark, like the reservation form): details and lines as white groups, kit fields and Pickers,
  // weights as chips, totals as rows, Save in the floating ActionBar with the total weight.
  const fact = (label: string, v: ReactNode, id?: string) => <ListRow label={label}><span id={id} dir="ltr" className="font-semibold tabular-nums">{v || "—"}</span></ListRow>;
  return (
    <form id="inv" noValidate onSubmit={(ev) => { ev.preventDefault(); save(); }}>
      <div className="grid max-w-[920px] gap-4 pb-4">
        {banner && <div id="inv-alert"><div role="alert" data-field-error><Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />}>{banner}</Banner></div></div>}
        <Group title={editing ? <span className="flex items-center gap-2">{c("edit")} <Chip><span dir="ltr">{numberText}</span></Chip></span> : m("details")}>
          <ListRow label={m("invoiceNumber")}><span className="flex flex-wrap items-center gap-2"><b id="inv-no" dir="ltr" className="font-semibold tabular-nums">{numberText || "—"}</b>{!editing && <span className="meta">{next.data ? c("upcomingNumber") : m("autoHint")}</span>}</span></ListRow>
          {editing ? fact(m("branch"), branchName.data ?? "", "inv-branch") : !picksBranch && <ListRow label={m("branch")}><span className="meta">{m("yourBranch")}</span></ListRow>}
          <div className="flex flex-wrap items-start gap-4 border-t border-line p-3">
            {picksBranch && <div className="w-56 max-w-full" data-k="branchId" data-err={errs.branchId ? "" : undefined}>
              <Field label={`${m("branch")} *`} htmlFor="inv-branch" error={errs.branchId}>
                <Select id="inv-branch" options={branches.map(([value, label]) => ({ value, label }))} value={branchId} invalid={!!errs.branchId} placeholder={tr.L("اختار الفرع", "Choose the branch")} onChange={(v) => { touch(); unerr("branchId"); setBranchId(v); }} />
              </Field></div>}
            <div className="w-44 max-w-full [&_input]:h-8 [&_input]:rounded-full [&_input]:bg-fill [&_input]:px-3.5" data-k="date" data-err={errs.date ? "" : undefined}>
              <Field label={`${m("date")} *`} htmlFor="inv-date-btn" error={errs.date}>
                <DatePicker id="inv-date" name="inv-date" value={date} required onChange={(v) => { touch(); unerr("date"); setDate(v); }} />
              </Field></div>
            {isAdmin && <div className="w-64 max-w-full" data-k="merchantId" data-err={errs.merchantId ? "" : undefined}>
              <Field label={tr.L("التاجر", "Merchant")} optional htmlFor="inv-merchant" error={errs.merchantId} hint={tr.L("لو اخترت تاجر، وزن الفاتورة بينزل على رصيد الذهب بتاعه (عيار 21 مكافئ).", "With a merchant, the invoice weight goes on his gold balance (21K equivalent).")}>
                <Select id="inv-merchant" options={[{ value: "", label: tr.L("بدون تاجر", "No merchant") }, ...merchants.map(([value, label]) => ({ value, label }))]} value={merchantId} placeholder={tr.L("بدون تاجر", "No merchant")} onChange={(v) => { touch(); unerr("merchantId"); setMerchantId(v); }} />
              </Field></div>}
          </div>
        </Group>

        <div id="sec-lines"><Group title={<span>{m("lines")} <span className="meta">{m("linesOf", { count: lines.length })}</span></span>}
          action={<Button id="inv-add" size="sm" variant="soft" icon={<Icons.Plus aria-hidden />} disabled={lines.length >= LINES_MAX} onClick={() => { touch(); setLines((ls) => [...ls, blank()]); }}>{m("addLine")}</Button>}>
          <div id="inv-lines">
            {lines.map((l, i) => {
              const w = lineWeightOf(l.itemWeight, l.quantity);
              return (
                <div key={i} data-i={i} className="flex flex-wrap items-start gap-3 border-t border-line px-3 py-3 first:border-t-0">
                  <span className="meta mt-8 w-5 tabular-nums">{i + 1}</span>
                  <div className="w-72 max-w-full" data-k={`lines.${i}.itemId`} data-err={errs[`lines.${i}.itemId`] ? "" : undefined}>
                    <Field label={`${m("item")} *`} htmlFor={`inv-item-${i}-btn`} error={errs[`lines.${i}.itemId`]}>
                      <ItemPicker id={`inv-item-${i}`} name={`inv-item-${i}`} items={offered} label={(it) => itemLabel(it.itemCode, it.itemName)} value={l.itemId} placeholder={m("itemSearchPlaceholder")} invalid={!!errs[`lines.${i}.itemId`]}
                        extra={l.itemId && !offered.some((it) => it.id === l.itemId) ? [[l.itemId, l.label] as Option] : undefined}
                        onChange={(id) => { const it = offered.find((x) => x.id === id), label = it ? itemLabel(it.itemCode, it.itemName) : ""; touch(); setLines((ls) => ls.map((x, j) => (j === i ? pick({ ...x, label }, it) : x))); problemText(i, label, it); }} />
                    </Field></div>
                  <div data-k={`lines.${i}.quantity`} data-err={errs[`lines.${i}.quantity`] ? "" : undefined}>
                    <Field label={`${m("quantity")} *`} htmlFor={`inv-q-${i}`} error={errs[`lines.${i}.quantity`]}>
                      <Input id={`inv-q-${i}`} data-f="quantity" dir="ltr" inputMode="numeric" autoComplete="off" value={l.quantity} aria-invalid={!!errs[`lines.${i}.quantity`]} className="!w-20 text-end tabular-nums" onChange={(ev) => setLine(i, { quantity: ev.target.value })} />
                    </Field></div>
                  <div className="mt-[1.875rem] flex items-center gap-2">
                    <span data-f="weight" aria-describedby="inv-weight-help"><Chip>{m("weight")} <span dir="ltr" className="tabular-nums">{milligramsOrEmpty(w) || "—"}</span></Chip></span>
                    <Button size="sm" variant="soft" iconOnly data-remove={i} disabled={lines.length === 1} aria-label={m("removeLine", { number: i + 1 })} icon={<Icons.Trash aria-hidden />} onClick={() => { touch(); setLines((ls) => ls.filter((_, j) => j !== i)); }} />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="meta border-t border-line px-3 py-2" id="inv-weight-help">{m("weightFromItem")}</div>
        </Group></div>

        <div id="inv-totals"><Group title={m("totals")}>
          {fact(m("totalQuantity"), String(tot.quantity))}
          {fact(m("totalWeight"), milligramsText(tot.weight))}
        </Group></div>
      </div>
      <ActionBar label={tr.L("الإجمالي والحفظ", "Total and save")}
        summary={<span className="flex items-baseline gap-1.5"><span className="meta">{m("totalWeight")}</span><b dir="ltr" className="text-title font-bold tabular-nums">{milligramsText(tot.weight)}</b></span>}>
        <Button id="inv-cancel" variant="soft" onClick={close}>{c("cancel")}</Button>
        <Button id="inv-save" variant="primary" type="submit" pending={saving} disabled={saving} aria-busy={saving || undefined} icon={<Icons.Check aria-hidden />}>{saving ? c("saving") : editing ? c("saveChanges") : c("save")}</Button>
      </ActionBar>
    </form>
  );
}
