"use client";
// Change a sales invoice's branch (owner, 2026-11-29), one workspace page: pick the new branch, read what will be removed, confirm. Every piece goes back to
// stock, the cash and bank payments are removed, and the empty invoice takes the next number of the new branch. Only with the action change-invoice-branch.
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast, useConfirm } from "@/components/engine";
import { Button } from "@/components/ui";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import { code6 } from "@/lib/code6";
import type { CustomFormProps, Row } from "@/lib/engine-types";
import { piastresText } from "@/lib/format";
import { revealFirstError } from "@/lib/submit-guard";
import { Choice, ErrBox, allPages } from "@/things/sales-form-parts";

export function ChangeInvoiceBranch({ row, close, reload, tr }: CustomFormProps) {
  const { L } = tr;
  const invoice = row as Row;
  const [toBranchId, setToBranchId] = useState("");
  const [error, setError] = useState("");
  const [general, setGeneral] = useState("");
  const [saving, setSaving] = useState(false);
  const [ask, dialog] = useConfirm();
  const saveKey = useRef(newSaveKey());
  const branches = useQuery({ queryKey: ["change-branch-branches"], queryFn: () => allPages("/branches") });
  const others = (branches.data ?? []).filter((b) => b.id !== invoice.branchId);
  const pieces = Number(invoice.totals?.lineCount ?? (invoice.lines ?? []).length);
  const bank = ((invoice.bankPayments ?? []) as Row[]).reduce((sum, p) => sum + Number(p.amount), 0);

  async function submit() {
    if (saving) return;
    setError(""); setGeneral("");
    if (!toBranchId) { setError(L("اختر الفرع.", "Pick the branch.")); revealFirstError(); return; }
    const target = others.find((b) => b.id === toBranchId);
    const sure = await ask({
      title: L(`نقل الفاتورة ${code6(invoice.invoiceNumber)} إلى ${target?.branchName ?? ""}؟`, `Move invoice ${code6(invoice.invoiceNumber)} to ${target?.branchName ?? ""}?`),
      text: L("القطع هترجع للمخزون، والمدفوع هيتشال من الخزنة والبنوك، والفاتورة هتبقى فاضية. مفيش رجوع من العملية دي.", "The pieces go back to stock, the payments are removed from the safe and banks, and the invoice is left empty. This cannot be undone."),
      ok: L("تغيير الفرع", "Change branch"), cancel: L("رجوع", "Back"), danger: true,
    });
    if (!sure) return;
    setSaving(true);
    try {
      const moved = await api<Row>(`/sales-invoices/${invoice.id}/change-branch`, { method: "POST", body: { toBranchId }, saveKey: saveKey.current });
      saveKey.current = newSaveKey();
      toast(L(`تم نقل الفاتورة، ورقمها الجديد ${code6(moved.invoiceNumber)}`, `Invoice moved: its new number is ${code6(moved.invoiceNumber)}`));
      reload();
    } catch (e) {
      setSaving(false);
      if (!(e instanceof ApiFailure)) { setGeneral(L("حدث خطأ. حاول مرة أخرى.", "Something went wrong. Try again.")); return; }
      if (((e.error.fields ?? []) as { field: string }[]).some((f) => f.field === "toBranchId")) setError(L("الفرع غير صالح.", "This branch cannot be used."));
      else setGeneral(tr.errorText(e.error));
      revealFirstError();
    }
  }

  return (
    <form id="change-branch" noValidate aria-busy={saving} onSubmit={(ev) => { ev.preventDefault(); void submit(); }}>
      {dialog}
      <div id="banners">{general && <div className="note warn" role="alert" data-field-error><b>{general}</b></div>}</div>
      <div className="card"><h3>{L(`تغيير فرع الفاتورة ${code6(invoice.invoiceNumber)}`, `Change the branch of invoice ${code6(invoice.invoiceNumber)}`)}</h3>
        <div className="note warn" role="note">
          <b>{L("هيتشال من الفاتورة:", "Removed from the invoice:")}</b>
          <div className="kv"><span>{L("قطع ترجع للمخزون", "Pieces returned to stock")}</span><b dir="ltr">{pieces}</b></div>
          <div className="kv"><span>{L("كاش من خزنة الفرع الحالي", "Cash from this branch's safe")}</span><b dir="ltr">{piastresText(invoice.cash)}</b></div>
          <div className="kv"><span>{L("من البنوك", "From the banks")}</span><b dir="ltr">{piastresText(bank)}</b></div>
        </div>
        <div className="formgrid">
          <div className="field"><span className="flabel">{L("الفرع الحالي", "Current branch")}</span><output className="price-out">{invoice.branchName ?? ""}</output></div>
          <div className="field" data-k="toBranchId" data-err={error ? "" : undefined}><label htmlFor="toBranchId">{L("الفرع الجديد", "New branch")} *</label>
            <Choice tr={tr} id="toBranchId" options={others.map((b) => [b.id, b.branchName])} value={toBranchId} onChange={(v) => { saveKey.current = newSaveKey(); setError(""); setToBranchId(v); }} />{error && <ErrBox>{error}</ErrBox>}</div>
        </div>
        <div className="help">{L("بعد النقل الفاتورة هتاخد رقم جديد في الفرع التاني، وتقدر تضيف لها قطع من زر تعديل بنفس سعر الدهب المحفوظ فيها.", "After the move the invoice takes a new number in the other branch; add pieces to it with Edit, at the gold price saved on it.")}</div>
      </div>
      <div className="formbar">
        <Button variant="primary" type="submit" id="change-branch-save" aria-busy={saving}>{saving ? L("جارٍ الحفظ…", "Saving…") : L("تغيير الفرع", "Change branch")}</Button>
        <Button onClick={close}>{L("إلغاء", "Cancel")}</Button>
      </div>
    </form>
  );
}
