"use client";
// The "Send a request" tab of the price board (owner, 2026-11-25, backend #228): confirm a weight or a reservation (owner, 2026-11-29), the items and their counts,
// and a first note, sent to the accountant. A plain user sends for their own branch; an Admin picks the branch. Every accountant, Admin and the Super admin are told at once.
import { useEffect, useRef, useState } from "react";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import type { Row } from "@/lib/engine-types";
import { backendFieldErrors } from "@/lib/fields";
import { useMe } from "@/lib/session";
import { useT } from "@/lib/t";
import { toast } from "@/components/engine";
import { Button, Textarea } from "@/components/ui";
import { revealFirstError } from "@/lib/submit-guard";
import { Choice, ErrBox, allPages, code6 } from "./sales-form-parts";
import { ItemCountLines } from "@/components/fields/ItemCountLines";
import { lineErrorOf, useRequestItems } from "./price-request-lines";
import { REQUEST_KINDS, REQUEST_LINES_MAX, REQUEST_NOTE_MAX, blankRequestLine, readRequestForm, requestKindText, type RequestLineForm } from "./price-requests-rules";

export default function PriceRequestForm({ onSent }: { onSent: () => void }) {
  const tr = useT();
  const { L } = tr;
  const { data: me } = useMe();
  const isUser = me?.userType === "user";
  const items = useRequestItems();
  const [branches, setBranches] = useState<Row[]>([]);
  const [branchId, setBranchId] = useState<string>(me?.branchId ?? "");
  const [kind, setKind] = useState("");
  const [lines, setLines] = useState<RequestLineForm[]>([blankRequestLine()]);
  const [note, setNote] = useState("");
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState("");
  const [saving, setSaving] = useState(false);
  const saveKey = useRef(newSaveKey());
  const touch = () => { saveKey.current = newSaveKey(); setGeneral(""); };

  useEffect(() => {
    if (!isUser) void allPages("/branches").catch(() => []).then(setBranches);
  }, [me?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  const changeLines = (next: RequestLineForm[], edited?: number) => { touch(); setErrs((e) => (edited === undefined ? {} : { ...e, [`line${edited}Item`]: "", [`line${edited}Quantity`]: "", lines: "" })); setLines(next); };
  const err = (k: string) => errs[k] && <ErrBox>{errs[k]}</ErrBox>;

  async function submit() {
    if (saving) return;
    const r = readRequestForm(L, kind, lines);
    const e = { ...r.errors };
    if (!isUser && !branchId) e.branchId = L("اختر الفرع.", "Pick the branch.");
    setErrs(e);
    if (!r.payload || Object.keys(e).length > 0) { setGeneral(tr.t("common", "couldNotSave", { count: Object.keys(e).length })); revealFirstError(); return; }
    setSaving(true);
    try {
      const sent = await api<Row>("/price-requests", { method: "POST", body: { ...r.payload, ...(isUser ? {} : { branchId }), ...(note.trim() ? { note: note.trim() } : {}) }, saveKey: saveKey.current });
      saveKey.current = newSaveKey();
      toast(L(`تم إرسال الطلب رقم ${code6(sent.requestNumber)} للمحاسب`, `Request ${code6(sent.requestNumber)} sent to the accountant`));
      setKind(""); setLines([blankRequestLine()]); setNote(""); setErrs({}); setSaving(false);
      onSent();
    } catch (error) {
      setSaving(false);
      if (!(error instanceof ApiFailure)) { setGeneral(L("حدث خطأ. حاول مرة أخرى.", "Something went wrong. Try again.")); return; }
      const texts = backendFieldErrors(error.error, tr), fe: Record<string, string> = {};
      let gen = "";
      for (const f of ((error.error.fields ?? []) as { field: string; message?: string }[])) {
        const line = lineErrorOf(L, f, texts[f.field]);
        if (line) fe[line[0]] = line[1];
        else if (["branchId", "kind", "note", "lines"].includes(f.field)) fe[f.field] = texts[f.field] ?? L("غير صالح.", "Not valid.");
        else gen = texts[f.field] ?? tr.errorText(error.error);
      }
      if (!Object.keys(fe).length && !gen) gen = tr.errorText(error.error);
      setErrs(fe); setGeneral(gen); revealFirstError();
    }
  }

  return (
    <form id="prq" noValidate aria-busy={saving} onSubmit={(ev) => { ev.preventDefault(); void submit(); }}>
      <div id="banners">{general && <div className="note warn" role="alert" data-field-error><b>{general}</b></div>}</div>
      <div className="card"><h3>{L("طلب موافقة", "Ask for approval")}</h3>
        <div className="help">{L("اختر نوع الطلب والأصناف والعدد، والطلب هيوصل للمحاسب فورًا. هيوصلك إشعار بأي رد عليه.", "Pick the request type, the items and counts; the accountant is told at once. You are notified of every answer.")}</div>
        <div className="formgrid">
          <div className="field" data-k="kind" data-err={errs.kind ? "" : undefined}><label htmlFor="prq-kind">{L("نوع الطلب", "Request type")} *</label>
            <Choice tr={tr} id="prq-kind" searchable={false} options={REQUEST_KINDS.map((k) => [k, requestKindText(L, k)])} value={kind} invalid={Boolean(errs.kind)} onChange={(v) => { touch(); setErrs((e) => ({ ...e, kind: "" })); setKind(v); }} />{err("kind")}</div>
        </div>
        {!isUser && (
          <div className="formgrid">
            <div className="field" data-k="branchId" data-err={errs.branchId ? "" : undefined}><label htmlFor="prq-branch">{L("الفرع", "Branch")} *</label>
              <Choice tr={tr} id="prq-branch" options={branches.map((b) => [b.id, b.branchName])} value={branchId} onChange={(v) => { touch(); setBranchId(v); }} />{err("branchId")}</div>
          </div>
        )}
        <ItemCountLines L={L} idPrefix="prq" items={items} lines={lines} errs={errs} max={REQUEST_LINES_MAX} onChange={changeLines} />
        <div className="field" data-k="note" data-err={errs.note ? "" : undefined}><label htmlFor="prq-note">{L("ملاحظة (اختياري)", "Note (optional)")}</label>
          <Textarea id="prq-note" value={note} maxLength={REQUEST_NOTE_MAX} onChange={(ev) => { touch(); setNote(ev.target.value); }} />{err("note")}</div>
      </div>
      <div className="formbar"><Button variant="primary" type="submit" id="prq-send" aria-busy={saving}>{saving ? L("جارٍ الإرسال…", "Sending…") : L("إرسال الطلب", "Send the request")}</Button></div>
    </form>
  );
}
