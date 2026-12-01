"use client";
// The "Requests" tab of the price board (owner, 2026-11-25, backend #228; the approval flow, owner 2026-11-29): the requests and their status. A plain user sees the
// ones they sent; an Admin, the Super admin and the accountant see every request of every branch. The record shows each item (with its stock, for them only), the new attempts after
// a refusal and the notes, and the buttons the backend allows now (the can* flags). The list reloads by itself on every change (the live topic "price-requests").
import { useMemo } from "react";
import type { Column, FilterConfig, MakeConfig, RecordAction, Row, ThingConfig } from "@/lib/engine-types";
import { api, newSaveKey } from "@/lib/api";
import { code6 } from "@/lib/code6";
import { dateTimeText } from "@/lib/format";
import { useMe } from "@/lib/session";
import type { Tr } from "@/lib/t";
import { Kv, Ltr, Section, ThingPage } from "@/components/engine";
import { Status } from "@/components/ui";
import { ItemQuantities, ItemQuantity } from "@/components/fields/ItemQuantity";
import { NoteBubble } from "@/components/fields/NoteBubble";
import PriceRequestOutcomeForm from "./price-request-outcome-form";
import PriceSubRequestForm from "./price-sub-request-form";
import {
  ALL_REQUEST_KINDS, REQUEST_NOTE_MAX, REQUEST_STATUSES, cancelReasonText, isRequestDecider, outcomeText, requestKindText, requestStatusText,
  requestStatusTone, subStatusOf,
} from "./price-requests-rules";
import { useAccess } from "./sales-access";

const screenKeys = ["gold-sales/price-board"];

/** The new attempt waiting for a decision (one at a time). */
const waitingSub = (r: Row | null | undefined): Row | undefined => (Array.isArray(r?.subRequests) ? r.subRequests.find((s: Row) => s.status === "pending") : undefined);

export const buildRequestsConfig = (tr: Tr, decider: boolean): ThingConfig => {
  const { L } = tr;
  const badge = (r: Row) => <Status tone={requestStatusTone(String(r.status))}>{requestStatusText(L, String(r.status))}</Status>;
  const branchColumn: Column[] = decider ? [{ key: "branchName", label: L("الفرع", "Branch"), sortable: false }] : [];
  const branchFilter: FilterConfig[] = decider
    ? [{ name: "branchId", label: L("الفرع", "Branch"), type: "select", optionsFrom: { path: "/branches", value: "id", label: "branchName", query: { pageSize: undefined } }, placeholder: L("كل الفروع", "All branches") }]
    : [];
  // A decision is a sheet with a note: required on a refusal. `sub` decides the waiting new attempt instead of the request.
  type Decision = "preliminary" | "accepted" | "rejected";
  const decisionLabel: Record<Decision, string> = { preliminary: L("تأكيد مبدئي", "Preliminary confirmation"), accepted: L("قبول", "Accept"), rejected: L("رفض", "Reject") };
  const decideAction = (form: string, status: Decision, label: string, when: (r: Row) => boolean): RecordAction => ({
    id: form, icon: status === "rejected" ? "x" : "check", label, danger: status === "rejected", when,
    run: (r, h) => { h.close(); h.openForm(form, r); },
  });
  const decideForm = (status: Decision, title: string, done: string, sub = false) => ({
    title, display: "sheet" as const,
    fields: [{ name: "note", label: status === "rejected" ? L("سبب الرفض", "Why it is refused") : L("ملاحظة القرار (اختياري)", "Decision note (optional)"), type: "textarea" as const, required: status === "rejected", maxLength: REQUEST_NOTE_MAX, wide: true }],
    path: (r: Row | null) => (sub ? `/price-requests/${r?.id}/sub-requests/${waitingSub(r)?.id}/decision` : `/price-requests/${r?.id}/decision`), method: "PUT",
    toPayload: (v: Row) => ({ status, ...(String(v.note ?? "").trim() ? { note: String(v.note).trim() } : {}) }),
    afterSave: (answer: Row, h: { toast: (m: string) => void; open: (r: Row) => void }) => { h.toast(done); h.open(answer); },
  });
  const itemList = (lines: Row[]) => (
    <ul className="co-items prq-items">
      {lines.map((l, i) => (
        <li key={i}>
          <ItemQuantity name={l.itemName} quantity={l.quantity} />
          {/* the stock counts: the deciders only (the backend sends nobody else any) */}
          {!decider || l.stock === null || l.stock === undefined ? null : (
            <span className="quiet-note">
              <span data-stock>{L("المخزون الفعلي", "In stock")}: <b dir="ltr">{l.stock}</b></span>
              {" · "}
              <span data-not-sold>{L("مقبول ولم يُبع", "Accepted, not sold")}: <b dir="ltr">{l.acceptedNotSold}</b></span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );

  return {
    id: "price-requests",
    title: L("الطلبات", "Requests"),
    unit: L("طلب", "requests"),
    keys: screenKeys,
    views: [{
      id: "list", label: L("الطلبات", "Requests"), keys: screenKeys, endpoint: "/price-requests", rowKey: "id",
      search: { placeholder: L("ابحث برقم الطلب أو اسم المرسل", "Search by request number or sender name") },
      chips: [
        { id: "all", label: L("الكل", "All") },
        ...REQUEST_STATUSES.map((status) => ({
          id: status,
          label: status === "accepted" ? L("مقبولة", "Accepted") : status === "rejected" ? L("مرفوضة", "Rejected") : status === "cancelled" ? L("ملغاة", "Cancelled") : requestStatusText(L, status),
          query: { status },
        })),
      ],
      filters: [
        { name: "kind", label: L("نوع الطلب", "Request type"), type: "select", options: ALL_REQUEST_KINDS.map((k) => [k, requestKindText(L, k)]), placeholder: L("كل الأنواع", "All types") },
        { name: "fromDate", label: L("من تاريخ", "From date"), type: "date" },
        { name: "toDate", label: L("إلى تاريخ", "To date"), type: "date", validate: (v, all) => (v && all.fromDate && v < all.fromDate ? L("«إلى» قبل «من».", "“To” is before “From”.") : null) },
        ...branchFilter,
      ],
      paging: { sizeParam: null, sizes: [20], size: 20 },
      columns: [
        { key: "requestNumber", label: L("رقم الطلب", "Request no."), render: (r) => <Ltr>{code6(r.requestNumber)}</Ltr> },
        { key: "createdAt", label: L("الوقت", "Time"), type: "datetime" },
        { key: "kind", label: L("النوع", "Type"), sortable: false, render: (r) => requestKindText(L, String(r.kind ?? "")) },
        ...branchColumn,
        { key: "requesterName", label: L("المرسل", "Sent by") },
        { key: "lines", label: L("الأصناف", "Items"), sortable: false, render: (r) => <ItemQuantities lines={(r.acceptedLines ?? r.lines ?? []).map((l: Row) => ({ name: l.itemName, quantity: l.quantity }))} /> },
        { key: "status", label: L("الحالة", "Status"), sortable: false, render: badge },
        { key: "notesCount", label: L("الملاحظات", "Notes"), type: "int" },
      ],
    }],
    record: {
      title: (r) => `${L("طلب", "Request")} ${code6(r.requestNumber)}`,
      endpoint: (r) => `/price-requests/${r.id}`,
      render: (full) => {
        const notes: Row[] = Array.isArray(full.notes) ? full.notes : [];
        const lines: Row[] = Array.isArray(full.acceptedLines ?? full.lines) ? (full.acceptedLines ?? full.lines) : [];
        const subs: Row[] = Array.isArray(full.subRequests) ? full.subRequests : [];
        return (
          <>
            <Section title={L("التفاصيل", "Details")}>
              <Kv k={L("رقم الطلب", "Request no.")}><Ltr>{code6(full.requestNumber)}</Ltr></Kv>
              <Kv k={L("نوع الطلب", "Request type")}>{requestKindText(L, String(full.kind ?? ""))}</Kv>
              <Kv k={L("الفرع", "Branch")}>{full.branchName}</Kv>
              <Kv k={L("المرسل", "Sent by")}>{full.requesterName}</Kv>
              <Kv k={L("الوقت", "Time")}><Ltr>{dateTimeText(full.createdAt)}</Ltr></Kv>
              <Kv k={L("الحالة", "Status")}>{badge(full)}</Kv>
              {full.decidedByName ? <Kv k={L("القرار", "Decision")}>{full.decidedByName} · <Ltr>{dateTimeText(full.decidedAt)}</Ltr></Kv> : null}
              {full.decisionNote ? <Kv k={L("ملاحظة القرار", "Decision note")}>{full.decisionNote}</Kv> : null}
              {full.outcome ? <Kv k={L("نتيجة الطلب", "Outcome")}>{outcomeText(L, String(full.outcome))}</Kv> : null}
              {full.customerOrderNumber ? <Kv k={L("طلب العميل", "Customer order")}><Ltr>{code6(full.customerOrderNumber)}</Ltr></Kv> : null}
              {full.cancelReason ? <Kv k={L("سبب الإلغاء", "Why it was cancelled")}>{cancelReasonText(L, String(full.cancelReason))}</Kv> : null}
              {full.cancelledAt ? <Kv k={L("الإلغاء", "Cancelled")}>{full.cancelledByName ? <>{full.cancelledByName} · </> : null}<Ltr>{dateTimeText(full.cancelledAt)}</Ltr></Kv> : null}
              {full.expiresAt ? <Kv k={L("يُلغى تلقائيًا", "Cancels by itself at")}><Ltr>{dateTimeText(full.expiresAt)}</Ltr></Kv> : null}
            </Section>
            <Section title={L("الأصناف", "Items")}>{itemList(lines)}</Section>
            {subs.length > 0 && (
              <Section title={`${L("الطلبات الفرعية", "New attempts")} (${subs.length})`}>
                <ol className="co-notes">
                  {[...subs].reverse().map((s) => {
                    const status = subStatusOf(String(s.status), String(full.status));
                    return (
                      <li key={s.id} data-sub={s.round}>
                        <div className="co-note-head"><b>{L(`محاولة ${s.round}`, `Attempt ${s.round}`)}</b><Status tone={requestStatusTone(status)}>{requestStatusText(L, status)}</Status></div>
                        {itemList(Array.isArray(s.lines) ? s.lines : [])}
                        {/* the sender's note, then the answer to this attempt with its note */}
                        {s.note
                          ? <NoteBubble from="owner" title={L("صاحب الطلب", "Sender")} author={String(full.requesterName ?? "")} at={dateTimeText(s.createdAt)}>{String(s.note)}</NoteBubble>
                          : <small dir="ltr">{dateTimeText(s.createdAt)}</small>}
                        {s.decidedByName ? (
                          <NoteBubble from="staff" tone={s.status === "rejected" ? "bad" : "good"} title={s.status === "rejected" ? L("رفض", "Rejected by") : L("قبول", "Accepted by")} author={String(s.decidedByName)} at={dateTimeText(s.decidedAt)}>
                            {s.decisionNote ? String(s.decisionNote) : L("من غير ملاحظة", "No note")}
                          </NoteBubble>
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
              </Section>
            )}
            <Section title={`${L("الملاحظات", "Notes")} (${notes.length})`}>
              {notes.length === 0
                ? <p className="quiet-note">{L("لا توجد ملاحظات.", "No notes.")}</p>
                : <ol className="co-notes">{[...notes].reverse().map((n) => <li key={n.id}><div className="co-note-head"><b>{n.authorName}</b><small dir="ltr">{dateTimeText(n.createdAt)}</small></div><p>{n.note}</p></li>)}</ol>}
            </Section>
          </>
        );
      },
      actions: [
        decideAction("preliminary", "preliminary", decisionLabel.preliminary, (r) => Boolean(r.canPreliminary)),
        decideAction("accept", "accepted", decisionLabel.accepted, (r) => Boolean(r.canAccept)),
        decideAction("reject", "rejected", decisionLabel.rejected, (r) => Boolean(r.canReject)),
        decideAction("subAccept", "accepted", L("قبول الطلب الفرعي", "Accept the new attempt"), (r) => Boolean(r.canDecideSub)),
        decideAction("subReject", "rejected", L("رفض الطلب الفرعي", "Reject the new attempt"), (r) => Boolean(r.canDecideSub)),
        { id: "outcome", icon: "check", label: L("اختيار نتيجة الطلب", "Choose the outcome"), when: (r) => Boolean(r.canPickOutcome), run: (r, h) => { h.close(); h.openForm("outcome", r); } },
        { id: "subRequest", icon: "plus", label: L("طلب فرعي جديد", "New attempt"), when: (r) => Boolean(r.canSubRequest), run: (r, h) => { h.close(); h.openForm("subRequest", r); } },
        {
          id: "cancel", icon: "x", danger: true, label: L("إلغاء الطلب", "Cancel the request"), when: (r) => Boolean(r.canCancel),
          confirm: { title: L("إلغاء الطلب؟", "Cancel the request?"), text: L("الطلب هينتقل للملغاة ومش هينفع يتفتح تاني.", "It moves to Cancelled and cannot be opened again."), ok: L("إلغاء الطلب", "Cancel the request"), cancel: L("رجوع", "Back") },
          run: async (r, h) => {
            await api(`/price-requests/${r.id}/cancel`, { method: "PUT", saveKey: newSaveKey() });
            h.toast(L("تم إلغاء الطلب.", "Request cancelled."));
            h.reload(); h.close();
          },
        },
        { id: "note", icon: "plus", label: L("إضافة ملاحظة", "Add a note"), when: (r) => Boolean(r.canAddNote), run: (r, h) => { h.close(); h.openForm("note", r); } },
      ],
    },
    forms: {
      preliminary: decideForm("preliminary", L("تأكيد مبدئي", "Preliminary confirmation"), L("تم التأكيد المبدئي.", "Preliminarily confirmed.")),
      accept: decideForm("accepted", L("قبول الطلب", "Accept the request"), L("تم قبول الطلب.", "Request accepted.")),
      reject: decideForm("rejected", L("رفض الطلب", "Reject the request"), L("تم رفض الطلب.", "Request rejected.")),
      subAccept: decideForm("accepted", L("قبول الطلب الفرعي", "Accept the new attempt"), L("تم قبول الطلب الفرعي.", "The new attempt was accepted."), true),
      subReject: decideForm("rejected", L("رفض الطلب الفرعي", "Reject the new attempt"), L("تم رفض الطلب الفرعي.", "The new attempt was rejected."), true),
      outcome: { title: L("نتيجة الطلب", "Outcome of the request"), display: "page", fields: [], path: (r) => `/price-requests/${r?.id}/outcome`, method: "PUT", custom: PriceRequestOutcomeForm },
      subRequest: { title: L("طلب فرعي جديد", "New attempt"), display: "page", fields: [], path: (r) => `/price-requests/${r?.id}/sub-requests`, method: "POST", custom: PriceSubRequestForm },
      note: {
        title: L("إضافة ملاحظة", "Add a note"), display: "sheet",
        fields: [{ name: "note", label: L("الملاحظة", "Note"), type: "textarea", required: true, maxLength: REQUEST_NOTE_MAX, wide: true }],
        path: (r) => `/price-requests/${r?.id}/notes`, method: "POST",
        toPayload: (v) => ({ note: String(v.note ?? "").trim() }),
        afterSave: (answer, h) => { h.toast(L("تمت إضافة الملاحظة.", "Note added.")); h.open(answer); },
      },
    },
  };
};

export default function PriceRequestsTab() {
  const { data: me } = useMe();
  const decider = isRequestDecider(me);
  const make = useMemo<MakeConfig>(() => (tr) => buildRequestsConfig(tr, decider), [decider]);
  return <ThingPage make={make} access={useAccess()} />;
}
