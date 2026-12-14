"use client";
// What a preliminarily confirmed price request becomes (owner, 2026-11-29), one workspace page: a weight request picks sale, handover or customer order,
// a reservation request picks reservation or reservation with delivery (owner, 2026-12-14); the pick accepts it; "customer
// order" also asks for the customer's name and phone and a note, and makes the customer order with the request's items.
import { useRef, useState } from "react";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import type { CustomFormProps, Row } from "@/lib/engine-types";
import { backendFieldErrors } from "@/lib/fields";
import { PHONE_LENGTH } from "@/lib/phone";
import { toast } from "@/components/engine";
import { Button, Textarea } from "@/components/ui";
import { ItemQuantities } from "@/components/fields/ItemQuantity";
import { revealFirstError } from "@/lib/submit-guard";
import { Choice, ErrBox, TextBox, code6, customerNameOf } from "./sales-form-parts";
import { REQUEST_NOTE_MAX, pickableFor, outcomeText, readOutcomeForm, type OutcomeForm } from "./price-requests-rules";

export default function PriceRequestOutcomeForm({ row, close, reload, tr }: CustomFormProps) {
  const { t, L } = tr;
  // The customer of an edited order that came back to this request is already filled in.
  const [form, setForm] = useState<OutcomeForm>({ outcome: "", customerName: String(row?.orderCustomerName ?? ""), customerPhone: String(row?.orderCustomerPhone ?? ""), note: "" });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState("");
  const [saving, setSaving] = useState(false);
  const saveKey = useRef(newSaveKey());
  const set = (key: keyof OutcomeForm, value: string) => { saveKey.current = newSaveKey(); setGeneral(""); setErrs((e) => ({ ...e, [key]: "" })); setForm((f) => ({ ...f, [key]: value })); };
  const err = (k: string) => errs[k] && <ErrBox>{errs[k]}</ErrBox>;
  const isOrder = form.outcome === "customer_order";

  // The name last used with this phone fills an empty name.
  async function fillName() {
    if (form.customerName.trim() !== "") return;
    const name = await customerNameOf(form.customerPhone);
    if (name) setForm((f) => (f.customerName.trim() === "" ? { ...f, customerName: name } : f));
  }

  async function submit() {
    if (saving) return;
    const r = readOutcomeForm(tr, form);
    setErrs(r.errors);
    if (!r.payload) { setGeneral(t("common", "couldNotSave", { count: Object.keys(r.errors).length })); revealFirstError(); return; }
    setSaving(true);
    try {
      const saved = await api<Row>(`/price-requests/${row?.id}/outcome`, { method: "PUT", body: r.payload, saveKey: saveKey.current });
      saveKey.current = newSaveKey();
      toast(saved.customerOrderNumber
        ? L(`تم إنشاء طلب العميل رقم ${code6(saved.customerOrderNumber)}`, `Customer order ${code6(saved.customerOrderNumber)} created`)
        : L("تم قبول الطلب.", "Request accepted."));
      reload();
    } catch (error) {
      setSaving(false);
      if (!(error instanceof ApiFailure)) { setGeneral(L("حدث خطأ. حاول مرة أخرى.", "Something went wrong. Try again.")); return; }
      const texts = backendFieldErrors(error.error, tr), fe: Record<string, string> = {};
      for (const f of ((error.error.fields ?? []) as { field: string }[])) if (["outcome", "customerName", "customerPhone", "note"].includes(f.field)) fe[f.field] = texts[f.field] ?? L("غير صالح.", "Not valid.");
      setErrs(fe); if (!Object.keys(fe).length) setGeneral(tr.errorText(error.error)); revealFirstError();
    }
  }

  return (
    <form id="prout" noValidate aria-busy={saving} onSubmit={(ev) => { ev.preventDefault(); void submit(); }}>
      <div id="banners">{general && <div className="note warn" role="alert" data-field-error><b>{general}</b></div>}</div>
      <div className="card"><h3>{L(`نتيجة الطلب ${code6(row?.requestNumber)}`, `Outcome of request ${code6(row?.requestNumber)}`)}</h3>
        <div className="help"><ItemQuantities lines={((row?.acceptedLines ?? row?.lines ?? []) as Row[]).map((l) => ({ name: l.itemName, quantity: l.quantity }))} /></div>
        <div className="formgrid">
          <div className="field" data-k="outcome" data-err={errs.outcome ? "" : undefined}><label htmlFor="prout-outcome">{L("نتيجة الطلب", "What it becomes")} *</label>
            <Choice tr={tr} id="prout-outcome" searchable={false} options={pickableFor(row?.kind).map((o) => [o, outcomeText(L, o)])} value={form.outcome} invalid={Boolean(errs.outcome)} onChange={(v) => set("outcome", v)} />{err("outcome")}</div>
        </div>
      </div>

      {isOrder && (
        <div className="card" id="sec-customer"><h3>{L("العميل", "Customer")}</h3>
          <div className="formgrid">
            <TextBox name="customerPhone" label={`${L("رقم الهاتف", "Phone")} *`} value={form.customerPhone} ltr maxLength={PHONE_LENGTH} error={errs.customerPhone} onChange={(v) => set("customerPhone", v)} onBlur={() => void fillName()} />
            <TextBox name="customerName" label={`${L("اسم العميل", "Customer name")} *`} value={form.customerName} maxLength={100} error={errs.customerName} onChange={(v) => set("customerName", v)} />
          </div>
          <div className="field" data-k="note" data-err={errs.note ? "" : undefined}><label htmlFor="prout-note">{L("ملاحظة (اختياري)", "Note (optional)")}</label>
            <Textarea id="prout-note" value={form.note} maxLength={REQUEST_NOTE_MAX} onChange={(ev) => set("note", ev.target.value)} />{err("note")}</div>
        </div>
      )}

      <div className="formbar">
        <Button variant="primary" type="submit" aria-busy={saving}>{saving ? L("جارٍ الحفظ…", "Saving…") : isOrder ? L("إنشاء طلب العميل", "Create the customer order") : L("حفظ", "Save")}</Button>
        <Button onClick={close}>{L("رجوع", "Back")}</Button>
      </div>
    </form>
  );
}
