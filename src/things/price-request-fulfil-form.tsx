"use client";
// "Done: invoice made for this request" (owner, 2026-12-07), hosted in the request sheet. After a request is accepted the requester says how many of its pieces were sold,
// because nothing links a sale to a request: all of them (كل العدد) or a count per item (مش كل القطع), never above what is left of the item. They may say it again later for
// the rest. The "accepted today" number the deciders see falls by it. Nothing in stock or invoices moves.
import { useRef, useState } from "react";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import type { CustomFormProps, Row as Rec } from "@/lib/engine-types";
import { backendFieldErrors } from "@/lib/fields";
import { code6 } from "@/lib/code6";
import { toast } from "@/components/engine";
import { Banner, Button, Group, Input, Row, Segmented } from "@/components/hallmark";
import { readFulfilForm, remainingOf, type AcceptedLine, type FulfilForm } from "./price-requests-rules";

export default function PriceRequestFulfilForm({ row, close, reload, tr }: CustomFormProps) {
  const { L } = tr;
  const all = ((Array.isArray(row?.acceptedLines) ? row?.acceptedLines : Array.isArray(row?.lines) ? row?.lines : []) as Rec[]).map((l): AcceptedLine => ({
    itemId: String(l.itemId), itemName: String(l.itemName ?? ""), quantity: Number(l.quantity), fulfilledQuantity: Number(l.fulfilledQuantity ?? 0),
  }));
  // Only the items with pieces left are asked about.
  const lines = all.filter((l) => remainingOf(l) > 0);
  const [form, setForm] = useState<FulfilForm>({ mode: "all", counts: {} });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState("");
  const [saving, setSaving] = useState(false);
  const saveKey = useRef(newSaveKey());
  const change = (next: FulfilForm) => { saveKey.current = newSaveKey(); setGeneral(""); setErrs({}); setForm(next); };

  async function submit() {
    if (saving) return;
    const r = readFulfilForm(L, lines, form);
    setErrs(r.errors);
    if (!r.payload) { setGeneral(r.errors.lines ?? L("راجع الأعداد.", "Check the counts.")); return; }
    const sent = "lines" in r.payload ? r.payload.lines : [];
    setSaving(true);
    try {
      await api(`/price-requests/${row?.id}/fulfilment`, { method: "PUT", body: r.payload, saveKey: saveKey.current });
      saveKey.current = newSaveKey();
      toast("all" in r.payload ? L("اتسجل: كل القطع اتباعت.", "Saved: all the pieces were sold.") : L("اتسجل عدد القطع اللي اتباعت.", "Saved: the pieces sold."));
      reload();
    } catch (error) {
      setSaving(false);
      if (!(error instanceof ApiFailure)) { setGeneral(L("حصلت مشكلة، حاول تاني.", "Something went wrong. Try again.")); return; }
      const texts = backendFieldErrors(error.error, tr), fe: Record<string, string> = {};
      for (const f of ((error.error.fields ?? []) as { field: string }[])) {
        const m = /^lines\.(\d+)\.(itemId|quantity)$/.exec(f.field);
        const item = m ? sent[Number(m[1])] : undefined;
        if (item) fe[`count:${item.itemId}`] = texts[f.field] ?? L("مش صالح.", "Not valid.");
        else fe.lines = texts[f.field] ?? L("مش صالح.", "Not valid.");
      }
      setErrs(fe);
      if (!Object.keys(fe).length) setGeneral(tr.errorText(error.error));
    }
  }

  return (
    <form id="prfulfil" noValidate aria-busy={saving} className="flex flex-col gap-4" onSubmit={(ev) => { ev.preventDefault(); void submit(); }}>
      {general && <Banner tone="error" live>{general}</Banner>}
      <h3 className="font-semibold">{L(`تم عمل الفاتورة للطلب ${code6(row?.requestNumber)}`, `Done: invoice made for request ${code6(row?.requestNumber)}`)}</h3>
      <p className="meta">{L("قول كام قطعة من الطلب ده اتباعت. رقم «اتقبل النهارده» هيقل بيهم.", "Say how many pieces of this request were sold. The “accepted today” number goes down by them.")}</p>
      <Segmented label={L("اتباع كام", "How many were sold")} value={form.mode} onChange={(mode) => change({ ...form, mode })}
        options={[{ value: "all" as const, label: L("كل العدد", "All of them") }, { value: "some" as const, label: L("مش كل القطع", "Not all of them") }]} />
      <Group title={L("الأصناف", "Items")}>
        {lines.map((l) => (
          <Row key={l.itemId}>
            <div className="flex items-center justify-between gap-3" data-item={l.itemId}>
              <span className="flex min-w-0 flex-col">
                <b className="truncate"><bdi>{l.itemName}</bdi></b>
                <span className="meta" dir="ltr">{L("الباقي", "Left")}: {remainingOf(l)} / {l.quantity}</span>
              </span>
              {form.mode === "some" && (
                <span className="flex w-24 flex-col items-end gap-1">
                  <Input id={`prfulfil-${l.itemId}`} dir="ltr" inputMode="numeric" maxLength={3} autoComplete="off" aria-label={L(`اتباع من ${l.itemName}`, `Sold of ${l.itemName}`)} placeholder="0"
                    aria-invalid={Boolean(errs[`count:${l.itemId}`]) || undefined} value={form.counts[l.itemId] ?? ""}
                    onChange={(ev) => change({ ...form, counts: { ...form.counts, [l.itemId]: ev.target.value } })} />
                  {errs[`count:${l.itemId}`] && <span className="meta text-danger" role="alert">{errs[`count:${l.itemId}`]}</span>}
                </span>
              )}
            </div>
          </Row>
        ))}
      </Group>
      {errs.lines && !general && <p className="text-danger" role="alert">{errs.lines}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="soft" onClick={close}>{L("رجوع", "Back")}</Button>
        <Button variant="primary" id="prfulfil-save" type="submit" pending={saving}>{saving ? L("بيتسجل…", "Saving…") : L("سجّل", "Save")}</Button>
      </div>
    </form>
  );
}
