"use client";
// Start a stock count: POST /stock-counts {branchId, categoryId?, itemId?, karat?}. Ported from docs/nav-preview/app/things/stocktake-count-start.js.
// The count number is the upcoming 'stock_count' number of the branch (preview only). The count date is the system's, never sent: shown as today in Cairo.
// Category / item / karat appear only after a branch is chosen; changing the category clears the item; the item list follows the category.
// Moves no stock. After the save: toast "Count N started." and the scan page of the new (open) count.
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import type { CustomFormProps, Row } from "@/lib/engine-types";
import { ItemPicker } from "@/components/fields/ItemPicker";
import { useItems } from "@/lib/items";
import { backendFieldErrors } from "@/lib/fields";
import { today } from "@/lib/format";
import { useMe } from "@/lib/session";
import { revealFirstError } from "@/lib/submit-guard";
import { toast } from "@/components/engine";
import { ActionBar, Button, Field, Group, Input, Select } from "@/components/hallmark";
import { code6, type Lists } from "./stocktake-shared";

export function StartForm({ tr, close, lists, onStarted }: CustomFormProps & { lists: Lists; onStarted: (count: Row) => void }) {
  const { t, L } = tr;
  const m = (k: string, v?: Record<string, string>) => t("gold-stocktake", `stockCount.${k}`, v);
  const { data: me } = useMe();
  const [branchId, setBranchId] = useState(me?.branchId ?? "");   // own branch first; the Super admin picks one
  const [categoryId, setCategoryId] = useState("");
  const [itemId, setItemId] = useState("");
  const [karat, setKarat] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const saveKey = useRef(newSaveKey());
  useEffect(() => { saveKey.current = newSaveKey(); }, [branchId, categoryId, itemId, karat]);   // edited: a new attempt, a new key

  const { branches, categories } = lists;
  const { items } = useItems(categoryId ? { categoryId } : {});
  const next = useQuery({ queryKey: ["next-number", "stock_count", branchId], retry: false, queryFn: () => api<{ next: number }>("/document-numbers/next", { query: { documentType: "stock_count", branchId: branchId || undefined } }) });
  const numberHelp = next.data ? t("common", "upcomingNumber") : branchId ? m("filledBySystem") : t("common", "chooseBranchForNumber");

  async function save() {
    if (!navigator.onLine) { toast(t("common", "offline"), { error: true }); return; }
    if (!branchId) { setErr(m("required")); revealFirstError(); return; }
    setSaving(true);
    try {
      const body = Object.fromEntries(Object.entries({ branchId, categoryId, itemId, karat }).filter(([, x]) => x));
      const count = await api("/stock-counts", { method: "POST", body, saveKey: saveKey.current });
      toast(m("started", { code: code6(count.countNumber) }));
      onStarted(count);
    } catch (e) {
      if (e instanceof ApiFailure) {
        const fe = backendFieldErrors(e.error, tr);
        if (fe.branchId) { setErr(fe.branchId); revealFirstError(); } else toast(tr.errorText(e.error), { error: true });
      } else toast(L("حدث خطأ. حاول مرة أخرى.", "Something went wrong. Try again."), { error: true });
    } finally { setSaving(false); }
  }

  const opts = (o: [string, string][]) => o.map(([value, label]) => ({ value, label }));
  return (
    <div className="hallmark">
      <form id="form" noValidate className="flex max-w-[40rem] flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Group>
          <div className="grid gap-4 p-4 sm:grid-cols-2">
            <Field label={m("countNumber")} htmlFor="f-countNumber" hint={<span id="f-countNumber-help">{numberHelp}</span>}>
              <Input id="f-countNumber" disabled readOnly dir="ltr" className="!w-32 text-start font-mono tabular-nums" value={next.data ? code6(next.data.next) : ""} aria-describedby="f-countNumber-help" />
            </Field>
            <Field label={m("countDate")} htmlFor="f-countDate" hint={m("filledBySystem")}>
              <Input id="f-countDate" disabled dir="ltr" className="!w-36 text-start tabular-nums" value={today()} />
            </Field>
            <div data-k="branchId" data-err={err ? "" : undefined} className="sm:col-span-2">
              <Field label={m("branch")} htmlFor="f-branchId" required error={err || undefined}>
                <Select id="f-branchId" value={branchId} onChange={(v) => { setBranchId(v); setErr(""); }} options={opts(branches as [string, string][])} invalid={!!err} placeholder={m("branch")} />
              </Field>
            </div>
          </div>
        </Group>
        {branchId && (
          <Group>
            <div className="grid gap-4 p-4 sm:grid-cols-2">
              <Field label={m("category")} htmlFor="f-categoryId">
                <Select id="f-categoryId" value={categoryId} onChange={(v) => { setCategoryId(v); setItemId(""); }} options={[{ value: "", label: m("allCategories") }, ...opts(categories as [string, string][])]} placeholder={m("allCategories")} />
              </Field>
              <Field label={m("karat")} htmlFor="f-karat">
                <Select id="f-karat" value={karat} onChange={setKarat} options={[{ value: "", label: m("anyKarat") }, ...["18", "21", "24", "999"].map((k) => ({ value: k, label: k }))]} placeholder={m("anyKarat")} />
              </Field>
              <div data-k="itemId" className="field sm:col-span-2">
                <label htmlFor="f-itemId-btn">{m("item")}</label>
                <ItemPicker id="f-itemId" name="itemId" value={itemId} onChange={setItemId} items={items ?? []} placeholder={m("anyItem")} />
              </div>
            </div>
          </Group>
        )}
      </form>
      <ActionBar label={m("add")}>
        <Button id="cancel" variant="soft" onClick={close}>{L("إلغاء", "Cancel")}</Button>
        <Button variant="primary" id="save" pending={saving} disabled={saving} onClick={save}>{saving ? L("جارٍ الحفظ…", "Saving…") : L("ابدأ الجرد", "Start the count")}</Button>
      </ActionBar>
    </div>
  );
}
