"use client";
// A new attempt inside a refused price request (owner, 2026-11-29), one workspace page: the items, their counts and an optional note. Sent to the accountant, who accepts or
// refuses it. It must be sent before the request runs out (15 minutes with no action by anyone, owner 2026-12-07). An attempt of a confirm weight request offers only the
// items with stock in the request's branch (the backend refuses the others), read from the price board's own stock.
import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import type { CustomFormProps } from "@/lib/engine-types";
import { backendFieldErrors } from "@/lib/fields";
import { dateTimeText } from "@/lib/format";
import { toast } from "@/components/engine";
import { Button, Textarea } from "@/components/ui";
import { revealFirstError } from "@/lib/submit-guard";
import { ErrBox, code6 } from "./sales-form-parts";
import { entriesOf, type Board } from "./price-board-rules";
import { ItemCountLines } from "@/components/fields/ItemCountLines";
import { lineErrorOf, useRequestItems } from "./price-request-lines";
import { REQUEST_LINES_MAX, REQUEST_NOTE_MAX, blankRequestLine, readRequestLines, type RequestLineForm } from "./price-requests-rules";

export default function PriceSubRequestForm({ row, close, reload, tr }: CustomFormProps) {
  const { t, L } = tr;
  const everyItem = useRequestItems();
  const weight = row?.kind === "confirm_weight";
  const board = useQuery<Board>({ queryKey: ["price-board", String(row?.branchId ?? "")], enabled: weight && Boolean(row?.branchId), staleTime: 10_000, queryFn: () => api("/price-board", { query: { branchId: String(row?.branchId) } }) });
  const inStock = useMemo(() => (board.data ? new Set(entriesOf(board.data.brands).filter((e) => e.sellable).map((e) => e.id)) : undefined), [board.data]);
  // not heard yet: all are offered (the backend still refuses an item without stock)
  const items = weight && inStock ? everyItem.filter((it) => inStock.has(String(it.id))) : everyItem;
  const [lines, setLines] = useState<RequestLineForm[]>([blankRequestLine()]);
  const [note, setNote] = useState("");
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState("");
  const [saving, setSaving] = useState(false);
  const saveKey = useRef(newSaveKey());

  function change(next: RequestLineForm[], edited?: number) {
    saveKey.current = newSaveKey(); setGeneral("");
    setErrs((e) => (edited === undefined ? {} : { ...e, [`line${edited}Item`]: "", [`line${edited}Quantity`]: "", lines: "" }));
    setLines(next);
  }

  async function submit() {
    if (saving) return;
    const r = readRequestLines(L, lines);
    setErrs(r.errors);
    if (!r.lines) { setGeneral(t("common", "couldNotSave", { count: Object.keys(r.errors).length })); revealFirstError(); return; }
    setSaving(true);
    try {
      await api(`/price-requests/${row?.id}/sub-requests`, { method: "POST", body: { lines: r.lines, ...(note.trim() ? { note: note.trim() } : {}) }, saveKey: saveKey.current });
      saveKey.current = newSaveKey();
      toast(L("تم إرسال المحاولة الجديدة للمحاسب", "The new attempt was sent to the accountant"));
      reload();
    } catch (error) {
      setSaving(false);
      if (!(error instanceof ApiFailure)) { setGeneral(L("حدث خطأ. حاول مرة أخرى.", "Something went wrong. Try again.")); return; }
      const texts = backendFieldErrors(error.error, tr), fe: Record<string, string> = {};
      for (const f of ((error.error.fields ?? []) as { field: string; message?: string }[])) {
        const line = lineErrorOf(L, f, texts[f.field]);
        if (line) fe[line[0]] = line[1];
        else if (f.field === "note") fe.note = texts[f.field] ?? L("غير صالح.", "Not valid.");
        else if (f.field === "lines") fe.lines = texts[f.field] ?? L("غير صالح.", "Not valid.");
      }
      setErrs(fe); if (!Object.keys(fe).length) setGeneral(tr.errorText(error.error)); revealFirstError();
    }
  }

  return (
    <form id="prsub" noValidate aria-busy={saving} onSubmit={(ev) => { ev.preventDefault(); void submit(); }}>
      <div id="banners">{general && <div className="note warn" role="alert" data-field-error><b>{general}</b></div>}</div>
      <div className="card"><h3>{L(`طلب جديد داخل الطلب ${code6(row?.requestNumber)}`, `New attempt on request ${code6(row?.requestNumber)}`)}</h3>
        {row?.decisionNote ? <div className="note">{L("سبب الرفض", "Why it was refused")}: {String(row.decisionNote)}</div> : null}
        <div className="help">
          {L("اختر الأصناف والعدد.", "Pick the items and counts.")}
          {weight ? <> {L("تأكيد الوزن للأصناف اللي ليها مخزون بس.", "A weight confirmation is for items with stock only.")}</> : null}
          {row?.expiresAt ? <> {L("لازم تبعته قبل", "Send it before")} <bdi dir="ltr">{dateTimeText(String(row.expiresAt))}</bdi>.</> : null}
        </div>
        <ItemCountLines L={L} idPrefix="prq" items={items} lines={lines} errs={errs} max={REQUEST_LINES_MAX} onChange={change} />
        <div className="field" data-k="note" data-err={errs.note ? "" : undefined}><label htmlFor="prsub-note">{L("ملاحظة (اختياري)", "Note (optional)")}</label>
          <Textarea id="prsub-note" value={note} maxLength={REQUEST_NOTE_MAX} onChange={(ev) => { saveKey.current = newSaveKey(); setGeneral(""); setErrs((e) => ({ ...e, note: "" })); setNote(ev.target.value); }} />{errs.note && <ErrBox>{errs.note}</ErrBox>}</div>
      </div>
      <div className="formbar">
        <Button variant="primary" type="submit" aria-busy={saving}>{saving ? L("جارٍ الإرسال…", "Sending…") : L("إرسال", "Send")}</Button>
        <Button onClick={close}>{L("رجوع", "Back")}</Button>
      </div>
    </form>
  );
}
