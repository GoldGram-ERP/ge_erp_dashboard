"use client";
// The redesigned price board's two request tabs on the Hallmark kit (owner, 2026-11-25, backend #228): «إرسال طلب» and «الطلبات».
// The rules, the list's query (chips, search, filters, paging) and the API calls are main's (price-requests-rules.ts, buildRequestsConfig in price-requests.tsx,
// price-request-form.tsx); only the drawing is new. The send form's items are the cards picked on the board, with the board's own counts.
// The list reads the engine's query key ["thing", "price-requests", …], so the live refresh topic "price-requests" reloads it as it reloads main's tab.
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import type { Row as Rec } from "@/lib/engine-types";
import { code6 } from "@/lib/code6";
import { backendFieldErrors, initialViewState } from "@/lib/fields";
import { dateTimeText, intText, milligramsText, piastresText } from "@/lib/format";
import { useMe } from "@/lib/session";
import { mayCreateDraft } from "./sales-desk-rules";
import { useT } from "@/lib/t";
import { useRouter } from "@/i18n/navigation";
import { Ltr, toast, useConfirm, useViewRows } from "@/components/engine";
import { DatePicker } from "@/components/fields/DatePicker";
import { useLookup } from "@/components/fields/useLookup";
import { ActionBar, Banner, Button, Chip, EmptyState, Field, Group, Icons, Input, Picker, Row, SearchPill, Segmented, Sheet, TapRow, TextArea } from "@/components/hallmark";
import { REQUEST_KINDS, SELL_REQUEST_KINDS, REQUEST_NOTE_MAX, cancelReasonText, customerOrderHref, draftHrefOf, effectiveKind, expiresText, isRequestDecider, latestAttemptText, outOfStockIds, outcomeText, readRequestForm, requestKindText, requestStatusText, requestStatusTone, subStatusOf } from "./price-requests-rules";
import { entriesOf, times, type Board } from "./price-board-rules";
import { ItemQuantities } from "@/components/fields/ItemQuantity";
import { RequestLine } from "@/components/fields/RequestLine";
import { buildRequestsConfig } from "./price-requests";
import PriceRequestFulfilForm from "./price-request-fulfil-form";
import PriceRequestOutcomeForm from "./price-request-outcome-form";
import PriceSubRequestForm from "./price-sub-request-form";

type Picked = { id: string; itemName: string; brandName: string; weightMg: number; quantity: number; buyTotal?: number | null };
const toneOf = (status: string) => ({ good: "malachite", warn: "amber", off: "carnelian", info: "lapis" } as const)[requestStatusTone(status)];
// The type label before the request number: one colour per type.
const kindTone = (kind: string) => (kind === "confirm_weight" ? "orchid" : kind === "confirm_reservation" ? "lapis" : "amber");

/** «إرسال طلب»: the board's picked items and counts, the type, the branch (an Admin), a first note; sent to the accountant. */
export function BoardSend({ picked, boardBranchId, side = "sell", onStep, onRemove, onPickMore, onSent }: {
  picked: Picked[]; boardBranchId: string; side?: "sell" | "buy"; onStep: (id: string, by: number) => void; onRemove: (id: string) => void; onPickMore: () => void; onSent: () => void;
}) {
  const tr = useT();
  const { L } = tr;
  const { data: me } = useMe();
  const isUser = me?.userType === "user";
  // The board on «شراء» (owner, 2026-12-20): a BUY request, only «تأكيد كاش»; the stock does not matter, so nothing is read or forced.
  const buying = side === "buy";
  const branches = useLookup(isUser ? undefined : { path: "/branches", value: "id", label: "branchName", query: { pageSize: undefined } }).options ?? [];
  const [branchId, setBranchId] = useState("");
  const branch = branchId || boardBranchId;
  const [kind, setKind] = useState("");
  const [note, setNote] = useState("");
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState("");
  const [saving, setSaving] = useState(false);
  const saveKey = useRef(newSaveKey());
  // The stock of the form's branch (owner, 2026-12-07): the price board's own read, so whoever sees the board sees it, and the board's cache when the branch is the same.
  // Any picked item out of stock makes it a reservation confirmation, shown read only instead of the choice.
  const board = useQuery<Board>({ queryKey: ["price-board", branch], enabled: Boolean(branch) && !buying, staleTime: 10_000, queryFn: () => api("/price-board", { query: { branchId: branch } }) });
  const sellable = useMemo(() => (board.data ? new Map(entriesOf(board.data.brands).map((e) => [e.id, e.sellable])) : undefined), [board.data]);
  const outIds = outOfStockIds(picked.map((p) => p.id), sellable);
  const forced = !buying && outIds.length > 0;
  // The buy total of the picked items (owner, 2026-12-21); a dash when any item has no buy price today.
  const buyAll = picked.length > 0 && picked.every((p) => p.buyTotal !== null && p.buyTotal !== undefined) ? picked.reduce((sum, p) => sum + (times(p.buyTotal as number, p.quantity) ?? 0), 0) : null;
  const touch = () => { saveKey.current = newSaveKey(); setGeneral(""); };
  useEffect(touch, [picked.map((p) => `${p.id}:${p.quantity}`).join()]);   // eslint-disable-line react-hooks/exhaustive-deps

  async function submit() {
    if (saving) return;
    const r = readRequestForm(L, effectiveKind(kind, forced, buying), picked.map((p) => ({ itemId: p.id, quantity: String(p.quantity) })));
    const e = { ...r.errors };
    if (!isUser && !branch) e.branchId = L("اختار الفرع.", "Pick the branch.");
    setErrs(e);
    if (!r.payload || Object.keys(e).length > 0) { setGeneral(e.lines ?? L("في حاجة ناقصة، بصّ على اللي باللون الأحمر.", "Something is missing; check what is in red.")); return; }
    setSaving(true);
    try {
      const sent = await api<Rec>("/price-requests", { method: "POST", body: { ...r.payload, ...(isUser ? {} : { branchId: branch }), ...(note.trim() ? { note: note.trim() } : {}) }, saveKey: saveKey.current });
      saveKey.current = newSaveKey();
      toast(L(`تم إرسال الطلب رقم ${code6(sent.requestNumber)} للمحاسب`, `Request ${code6(sent.requestNumber)} sent to the accountant`));
      setKind(""); setNote(""); setErrs({}); setSaving(false);
      onSent();
    } catch (error) {
      setSaving(false);
      if (!(error instanceof ApiFailure)) { setGeneral(L("حصلت مشكلة، حاول تاني.", "Something went wrong. Try again.")); return; }
      const texts = backendFieldErrors(error.error, tr), fe: Record<string, string> = {};
      let gen = "";
      for (const f of ((error.error.fields ?? []) as { field: string; message?: string }[])) {
        const m = /^lines\.(\d+)\.(itemId|quantity)$/.exec(f.field);
        if (m) fe[`line${m[1]}${m[2] === "itemId" ? "Item" : "Quantity"}`] = f.message === "duplicateItem" ? L("الصنف ده متضاف قبل كده.", "This item is already added.") : (texts[f.field] ?? L("مش صالح.", "Not valid."));
        else if (["branchId", "kind", "note", "lines"].includes(f.field)) fe[f.field] = texts[f.field] ?? L("مش صالح.", "Not valid.");
        else gen = texts[f.field] ?? tr.errorText(error.error);
      }
      if (error.error.message === "noStockForWeight") gen = tr.errorText(error.error);   // the lines say which; this says why (owner, 2026-12-07)
      if (!Object.keys(fe).length && !gen) gen = tr.errorText(error.error);
      setErrs(fe); setGeneral(gen);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {general && <Banner tone="error" live>{general}</Banner>}
      {buying && (
        <Banner tone="warn" icon={<Icons.Info aria-hidden />}>
          <b>{L("ده طلب شراء.", "This is a BUY request.")}</b> {L("العميل هيبيع القطع للمحل. الطلب هيتبعت «تأكيد كاش» والمحاسب هيقبله أو يرفضه، ولو اترفض تقدر تبعت محاولة جديدة.", "The customer sells the pieces to the shop. The request is sent as «Confirm cash»; the accountant accepts or rejects it, and after a rejection you can send a new attempt.")}
        </Banner>
      )}
      <Banner>{L("علّم على الأصناف من لوحة الأسعار واختار العدد، والطلب هيوصل للمحاسب على طول. هيجيلك إشعار لما يتقبل أو يترفض.", "Tick the items on the price board and set the counts; the accountant is told at once. You are notified when it is accepted or rejected.")}</Banner>
      <div className="grid gap-3 reg:grid-cols-2">
        {buying ? (
          <Field label={L("نوع الطلب", "Request type")} htmlFor="prq-kind-buy">
            <div id="prq-kind-buy" className="flex flex-col gap-1.5" data-buy>
              <span className="flex flex-wrap items-center gap-1.5"><Chip tone="amber">{L("شراء", "Buy")}</Chip><Chip tone="lapis">{requestKindText(L, "confirm_cash")}</Chip></span>
              <span className="meta">{L("نوع الطلب الوحيد للشراء، ومتحدد لوحده.", "The only type for a buy; it is already selected.")}</span>
            </div>
          </Field>
        ) : forced ? (
          <Field label={L("نوع الطلب", "Request type")} htmlFor="prq-kind-fixed">
            <div id="prq-kind-fixed" className="flex flex-col gap-1.5" data-forced>
              <span><Chip tone="lapis">{requestKindText(L, "confirm_reservation")}</Chip></span>
              <span className="meta">{L("في صنف مفيش منه مخزون في الفرع، فالطلب بيتبعت «تأكيد حجز».", "An item has no stock in the branch, so the request is sent as a reservation confirmation.")}</span>
            </div>
          </Field>
        ) : (
          <Field label={L("نوع الطلب", "Request type")} required htmlFor="prq-kind" error={errs.kind || undefined}>
            <Picker id="prq-kind" ariaLabel={L("نوع الطلب", "Request type")} placeholder={L("اختار", "Choose")} value={kind || null} invalid={Boolean(errs.kind)}
              onChange={(v) => { touch(); setErrs((x) => ({ ...x, kind: "" })); setKind(v); }} options={SELL_REQUEST_KINDS.map((k) => ({ value: k, label: requestKindText(L, k) }))} />
          </Field>
        )}
        {!isUser && (
          <Field label={L("الفرع", "Branch")} required htmlFor="prq-branch" error={errs.branchId || undefined}>
            <Picker id="prq-branch" ariaLabel={L("الفرع", "Branch")} placeholder={L("اختار", "Choose")} value={branch || null} invalid={Boolean(errs.branchId)}
              onChange={(v) => { touch(); setErrs((x) => ({ ...x, branchId: "" })); setBranchId(v); }} options={branches.map((o) => ({ value: String(o[0]), label: o[1] }))} />
          </Field>
        )}
      </div>

      {picked.length === 0 ? (
        <EmptyState icon={<Icons.ListChecks aria-hidden />} title={L("لسه ما اخترتش أصناف", "No items picked yet")} body={L("ارجع للوحة وعلّم على الأصناف اللي عايز توافق عليها.", "Go back to the board and tick the items to ask about.")}
          action={<Button variant="soft" id="prq-pick" onClick={onPickMore}>{L("اختار من اللوحة", "Pick from the board")}</Button>} />
      ) : (
        <Group title={L("الأصناف", "Items")} action={<Button size="sm" variant="soft" id="prq-pick" icon={<Icons.Plus aria-hidden />} onClick={onPickMore}>{L("زوّد أصناف", "Add items")}</Button>}>
          {picked.map((p, i) => (
            <Row key={p.id}>
              <div className="flex items-center gap-2" data-line={i}>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{p.itemName}</span>
                  <span className="meta">{p.brandName} · <span dir="ltr">{milligramsText(p.weightMg)} g</span>{!buying && outIds.includes(p.id) && <> · <Chip tone="carnelian">{L("مفيش مخزون", "Out of stock")}</Chip></>}
                    {/* a buy request (owner, 2026-12-21): the buy price of one piece, and of the count when it is more than one */}
                    {buying && (p.buyTotal !== null && p.buyTotal !== undefined
                      ? <> · <span data-buy-price>{L("سعر الشراء", "Buy price")}: <bdi dir="ltr">{piastresText(p.buyTotal)}</bdi>{p.quantity > 1 && <> × {p.quantity} = <bdi dir="ltr">{piastresText(times(p.buyTotal, p.quantity) ?? 0)}</bdi></>}</span></>
                      : <> · <span className="text-tertiary" data-no-buy-price>{L("مفيش سعر شراء", "No buy price")}</span></>)}</span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-fill p-[3px]">
                  <Button iconOnly size="sm" variant="plain" icon={<Icons.Minus aria-hidden />} label={L("قطعة أقل", "One less")} disabled={p.quantity <= 1} onClick={() => onStep(p.id, -1)} />
                  <b className="min-w-6 text-center" dir="ltr" aria-live="polite">{p.quantity}</b>
                  <Button iconOnly size="sm" variant="plain" icon={<Icons.Plus aria-hidden />} label={L("قطعة زيادة", "One more")} onClick={() => onStep(p.id, 1)} />
                </span>
                <Button iconOnly size="sm" variant="plain" icon={<Icons.X aria-hidden />} label={L(`شيل ${p.itemName}`, `Remove ${p.itemName}`)} onClick={() => onRemove(p.id)} />
              </div>
              {(errs[`line${i}Item`] || errs[`line${i}Quantity`]) && <p className="mt-1 text-danger" role="alert">{errs[`line${i}Item`] || errs[`line${i}Quantity`]}</p>}
            </Row>
          ))}
        </Group>
      )}

      <Field label={L("ملاحظة", "Note")} optional htmlFor="prq-note" error={errs.note || undefined}>
        <TextArea id="prq-note" value={note} maxLength={REQUEST_NOTE_MAX} onChange={(ev) => { touch(); setNote(ev.target.value); }} />
      </Field>

      <ActionBar label={L("إرسال الطلب", "Send the request")} summary={buying
        ? <span className="flex flex-col"><span className="meta">{L("إجمالي سعر الشراء", "Buy total")}</span><b className="text-title font-bold" dir="ltr" data-buy-total>{buyAll === null ? "—" : piastresText(buyAll)}</b></span>
        : <span className="flex flex-col"><span className="meta">{L("الأصناف", "Items")}</span><b className="text-title font-bold" dir="ltr">{intText(picked.length)}</b></span>}>
        <Button variant="primary" id="prq-send" pending={saving} disabled={picked.length === 0} onClick={() => void submit()}>{saving ? L("بيتبعت…", "Sending…") : L("ابعت الطلب", "Send the request")}</Button>
      </ActionBar>
    </div>
  );
}

/** «الطلبات»: own requests for a plain user, every branch's for a decider; the record in a sheet with its items, notes and the decision. */
export function BoardRequests({ openId, onClosed }: { openId?: string | null; onClosed?: () => void }) {
  const tr = useT();
  const { L, errorText } = tr;
  const { data: me } = useMe();
  const decider = isRequestDecider(me);
  const view = useMemo(() => buildRequestsConfig(tr, decider).views[0], [tr, decider]);
  const [vs, setVs] = useState(() => initialViewState(view));
  const set = (p: Partial<typeof vs>) => setVs((s) => ({ ...s, ...p }));
  const setFilter = (name: string, v: string) => set({ filters: { ...vs.filters, [name]: v }, page: 1 });
  const { q, answer, rows, total, pages, filtered } = useViewRows("price-requests", view, vs);
  const [qText, setQText] = useState("");
  useEffect(() => { if (qText.trim() === vs.q) return; const t = setTimeout(() => set({ q: qText.trim(), page: 1 }), 280); return () => clearTimeout(t); });
  const branches = useLookup(decider ? { path: "/branches", value: "id", label: "branchName", query: { pageSize: undefined } } : undefined).options ?? [];
  const datesWrong = Boolean(vs.filters.fromDate && vs.filters.toDate && vs.filters.toDate < vs.filters.fromDate);
  const [open, setOpen] = useState<Rec | null>(openId ? { id: openId } : null);
  // A notification clicked while this list is already showing changes only the address: open that request.
  useEffect(() => { if (openId) setOpen({ id: openId }); }, [openId]);
  const count = Number.isFinite(total) ? total : rows.length;
  const clear = () => { setQText(""); setVs(initialViewState(view)); };

  return (
    <div className="flex flex-col gap-3 pb-6">
      <div className="flex flex-wrap items-center gap-2" id="filters">
        <Segmented size="sm" label={L("الحالة", "Status")} value={vs.chip} onChange={(id) => set({ chip: id, page: 1 })} options={(view.chips ?? []).map((c) => ({ value: c.id, label: c.label }))} />
        <SearchPill id="q" value={qText} onChange={setQText} label={L("دوّر", "Search")} placeholder={L("رقم الطلب أو اسم اللي بعته", "Request number or sender")} />
        <Picker id="kind" prefix={L("النوع", "Type")} value={String(vs.filters.kind ?? "")} onChange={(v) => setFilter("kind", v)}
          options={[{ value: "", label: L("كل الأنواع", "All types") }, ...REQUEST_KINDS.map((k) => ({ value: k, label: requestKindText(L, k) }))]} />
        {decider && (
          <Picker id="branchId" prefix={L("الفرع", "Branch")} value={String(vs.filters.branchId ?? "")} onChange={(v) => setFilter("branchId", v)}
            options={[{ value: "", label: L("كل الفروع", "All branches") }, ...branches.map((o) => ({ value: String(o[0]), label: o[1] }))]} />
        )}
        <label className="inline-flex items-center gap-1.5"><span className="meta">{L("من", "From")}</span>
          <DatePicker id="fromDate" name="fromDate" value={String(vs.filters.fromDate ?? "")} placeholder={L("من تاريخ", "From date")} onChange={(v) => setFilter("fromDate", v)} /></label>
        <label className="inline-flex items-center gap-1.5"><span className="meta">{L("لحد", "To")}</span>
          <DatePicker id="toDate" name="toDate" value={String(vs.filters.toDate ?? "")} placeholder={L("إلى تاريخ", "To date")} invalid={datesWrong || undefined} onChange={(v) => setFilter("toDate", v)} /></label>
        {filtered && <Button size="sm" variant="soft" id="clear" icon={<Icons.X aria-hidden />} onClick={clear}>{L("شيل الفلتر", "Clear filters")}</Button>}
        {answer && <Chip className="ms-auto">{intText(count)} {L("طلب", "requests")}</Chip>}
      </div>
      {datesWrong && <Banner tone="error" live>{L("«لحد» قبل «من»: صلّح التاريخ", "“To” is before “From”: fix the dates")}</Banner>}

      {q.isError ? (
        <Banner tone="error" live action={<Button size="sm" variant="soft" icon={<Icons.RotateCw aria-hidden />} pending={q.isFetching} onClick={() => q.refetch()}>{L("حاول تاني", "Try again")}</Button>}>
          {(q.error as any)?.error ? errorText((q.error as any).error) : L("ماعرفناش نجيب الطلبات.", "Couldn't load the requests.")}
        </Banner>
      ) : !answer ? (
        <div className="hm-grp" role="status" aria-label={L("بيحمّل", "Loading")}><Row><span className="meta">{L("بيحمّل…", "Loading…")}</span></Row></div>
      ) : !rows.length ? (
        <EmptyState icon={<Icons.Inbox aria-hidden />} title={filtered ? L("مفيش طلبات بالفلتر ده", "No requests match this filter") : L("لسه مفيش طلبات", "No requests yet")}
          action={filtered ? <Button variant="soft" icon={<Icons.X aria-hidden />} onClick={clear}>{L("شيل الفلتر", "Clear filters")}</Button> : undefined} />
      ) : (
        <div className="hm-grp" role="list" id="requests">
          {rows.map((r) => (
            <div role="listitem" key={String(r.id)}>
              <TapRow onClick={() => setOpen(r)} data-k={String(r.id)} aria-label={`${L("طلب", "Request")} ${code6(r.requestNumber)}`} className="flex items-center gap-3">
                {/* A fixed width from tablet up keeps the request numbers in one column; on a phone the label sits above the number. */}
                <span className="flex shrink-0 flex-col items-start gap-1 reg:flex-row reg:items-center reg:gap-3">
                  <span className="reg:w-36" data-kind={String(r.kind ?? "")}><Chip tone={kindTone(String(r.kind ?? ""))}>{requestKindText(L, String(r.kind ?? ""))}</Chip></span>
                  <Chip><Ltr>{code6(r.requestNumber)}</Ltr></Chip>
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold">{requestKindText(L, String(r.kind ?? ""))} · {r.requesterName}{decider && r.branchName ? ` · ${r.branchName}` : ""}</span>
                  <span className="meta truncate"><ItemQuantities lines={((r.acceptedLines ?? r.lines ?? []) as Rec[]).map((l) => ({ name: String(l.itemName), quantity: Number(l.quantity) }))} /></span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <span className="flex flex-wrap items-center justify-end gap-1">
                    <Chip tone={toneOf(String(r.status))}>{requestStatusText(L, String(r.status))}</Chip>
                    {/* The newest attempt beside the status (owner, 2026-12-02): a refused request may have been sent again. */}
                    {latestAttemptText(L, r.latestSubRequest, String(r.status)) && (
                      <Chip tone={toneOf(subStatusOf(String((r.latestSubRequest as Rec).status), String(r.status)))}>
                        <Icons.RotateCcw aria-hidden className="inline size-3" /> {latestAttemptText(L, r.latestSubRequest, String(r.status))}
                      </Chip>
                    )}
                  </span>
                  {r.status === "cancelled" && r.cancelReason ? <span className="meta max-w-56 truncate" data-cancel-reason>{cancelReasonText(L, String(r.cancelReason), r.cancelledByName as string | null)}</span> : null}
                  <span className="meta whitespace-nowrap"><Ltr>{dateTimeText(r.createdAt)}</Ltr>{Number(r.notesCount) > 0 && <> · <Icons.MessageSquare aria-label={L("ملاحظات", "Notes")} className="inline size-3" /> <Ltr>{intText(Number(r.notesCount))}</Ltr></>}</span>
                </span>
              </TapRow>
            </div>
          ))}
        </div>
      )}

      {answer && rows.length > 0 && (pages > 1 || vs.page > 1) && (
        <div className="flex items-center justify-center gap-2" id="pager">
          <Button size="sm" variant="soft" disabled={vs.page <= 1} icon={<Icons.ChevronLeft aria-hidden className="rtl:rotate-180" />} onClick={() => set({ page: vs.page - 1 })}>{L("اللي قبلها", "Previous")}</Button>
          <Chip>{L("صفحة", "Page")} {intText(vs.page)} {L("من", "of")} {intText(pages)}</Chip>
          <Button size="sm" variant="soft" disabled={vs.page >= pages} onClick={() => set({ page: vs.page + 1 })}>{L("اللي بعدها", "Next")}<Icons.ChevronRight aria-hidden className="rtl:rotate-180" /></Button>
        </div>
      )}

      {open && <RequestSheet key={String(open.id)} row={open} onClose={() => { setOpen(null); onClosed?.(); }} />}
    </div>
  );
}

function RequestSheet({ row, onClose }: { row: Rec; onClose: () => void }) {
  const [confirm, dialog] = useConfirm();
  const tr = useT();
  const { L, errorText } = tr;
  const { data: me } = useMe();
  const qc = useQueryClient();
  const key = ["thing", "price-requests", "record", String(row.id)];
  const rec = useQuery<Rec>({ queryKey: key, queryFn: () => api(`/price-requests/${row.id}`) });
  const full: Rec = { ...row, ...(rec.data ?? {}) };
  const [text, setText] = useState("");
  type Act = "preliminary" | "accepted" | "rejected" | "subAccepted" | "subRejected" | "cancel" | "note" | "reservationDone" | "cashDone";
  const [busy, setBusy] = useState<"" | Act>("");
  const [form, setForm] = useState<"" | "outcome" | "sub" | "fulfil">("");   // main's outcome / new-attempt forms, and "Done" (owner, 2026-12-07), hosted in this sheet
  const [fail, setFail] = useState("");
  const saveKey = useRef(newSaveKey());
  const notes: Rec[] = Array.isArray(full.notes) ? full.notes : [];
  // After an accepted attempt the request is about the attempt's items.
  const lines: Rec[] = Array.isArray(full.acceptedLines ?? full.lines) ? (full.acceptedLines ?? full.lines) : [];
  const cash = full.kind === "confirm_cash";   // a BUY request (owner, 2026-12-20): the accountant accepts it at once, no outcome; the sender marks it «bought»
  const weight = !cash;   // an accepted attempt of a weight or reservation request is a preliminary confirmation (owner, 2026-12-14): the sender still picks the outcome
  const reservation = full.kind === "confirm_reservation";
  const subs: Rec[] = Array.isArray(full.subRequests) ? full.subRequests : [];
  const waiting = subs.find((s) => s.status === "pending");
  const reload = () => { void qc.invalidateQueries({ queryKey: ["thing", "price-requests"] }); };
  // The outcome and new-attempt forms call this once saved; as a page it closed them, so here the sheet goes back to the request.
  const formSaved = () => { setForm(""); reload(); };
  const router = useRouter();
  const orderHref = customerOrderHref(me, full.customerOrderId);

  async function act(what: Act) {
    if (busy) return;
    if (what === "note" && !text.trim()) { setFail(L("اكتب الملاحظة الأول.", "Write the note first.")); return; }
    if ((what === "rejected" || what === "subRejected") && !text.trim()) { setFail(L("اكتب سبب الرفض في الملاحظة.", "Write why in the note.")); return; }
    setBusy(what); setFail("");
    const note = text.trim() ? { note: text.trim() } : {};
    try {
      const answer = what === "note" ? await api<Rec>(`/price-requests/${row.id}/notes`, { method: "POST", body: note, saveKey: saveKey.current })
        : what === "cancel" ? await api<Rec>(`/price-requests/${row.id}/cancel`, { method: "PUT", saveKey: saveKey.current })
        : what === "reservationDone" || what === "cashDone" ? await api<Rec>(`/price-requests/${row.id}/fulfilment`, { method: "PUT", body: { all: true }, saveKey: saveKey.current })
        : what === "subAccepted" || what === "subRejected" ? await api<Rec>(`/price-requests/${row.id}/sub-requests/${waiting?.id}/decision`, { method: "PUT", body: { status: what === "subAccepted" ? "accepted" : "rejected", ...note }, saveKey: saveKey.current })
        : await api<Rec>(`/price-requests/${row.id}/decision`, { method: "PUT", body: { status: what, ...note }, saveKey: saveKey.current });
      saveKey.current = newSaveKey();
      if (answer && typeof answer === "object" && "id" in answer) qc.setQueryData(key, answer);
      reload();
      toast({ preliminary: L("اتأكد مبدئيًا.", "Preliminarily confirmed."), accepted: L("الطلب اتقبل.", "Request accepted."), rejected: L("الطلب اترفض.", "Request rejected."), subAccepted: weight ? L("المحاولة اتأكدت مبدئيًا.", "New attempt confirmed preliminarily.") : L("المحاولة اتقبلت.", "New attempt accepted."), subRejected: L("المحاولة اترفضت.", "New attempt rejected."), cancel: L("الطلب اتلغى.", "Request cancelled."), reservationDone: L("اتسجل: اتعملت فاتورة الحجز.", "Saved: the reservation invoice was made."), cashDone: L("اتسجل: اتم الشراء من العميل.", "Saved: bought from the customer."), note: L("الملاحظة اتضافت.", "Note added.") }[what]);
      setText("");
    } catch (error) {
      setFail(error instanceof ApiFailure ? errorText(error.error) : L("حصلت مشكلة، حاول تاني.", "Something went wrong. Try again."));
    } finally { setBusy(""); }
  }

  // the backend's per-action flags (main, 2026-11-29) decide which buttons show
  const can = (k: string) => Boolean(full[k]);
  const decides = can("canPreliminary") || can("canAccept") || can("canReject") || can("canDecideSub");
  const any = decides || can("canAddNote") || can("canCancel") || can("canPickOutcome") || can("canSubRequest") || can("canFulfil");
  // After acceptance (owner, 2026-12-07), while pieces are left: "Done" for the requester, the accountant and the admins (the backend's canFulfil); the desk draft
  // only for the requester.
  const draftHref = can("canFulfil") && full.requesterId === me?.id && mayCreateDraft(me) ? draftHrefOf(full) : null;
  const footer = form || !any ? undefined : (
    <div className="flex w-full flex-col gap-2">
      {(decides || can("canAddNote")) && <TextArea id="prq-sheet-note" aria-label={decides ? L("ملاحظة (لازم مع الرفض)", "Note (needed to reject)") : L("الملاحظة", "Note")} placeholder={L("اكتب ملاحظة…", "Write a note…")}
        value={text} maxLength={REQUEST_NOTE_MAX} onChange={(e) => { saveKey.current = newSaveKey(); setFail(""); setText(e.target.value); }} />}
      <div className="flex flex-wrap justify-end gap-2">
        {can("canAddNote") && <Button variant="soft" id="prq-add-note" pending={busy === "note"} onClick={() => void act("note")}>{L("ضيف ملاحظة", "Add a note")}</Button>}
        {can("canCancel") && <Button variant="soft" id="prq-cancel" pending={busy === "cancel"} onClick={() => { void (async () => { if (await confirm({ title: L("إلغاء الطلب", "Cancel the request"), text: full.status === "accepted" ? L("الطلب ده اتقبل ولسه ماتعملش بيه حاجة. لو لغيته المحاسب والأدمن هيتبلغوا، ومش هينفع يتفتح تاني. تلغيه؟", "This request was accepted and nothing was done with it. If you cancel it the accountants and admins are told, and it cannot be opened again. Cancel it?") : L("تلغي الطلب؟ مش هينفع يتفتح تاني.", "Cancel the request? It cannot be opened again."), danger: true, ok: L("إلغاء الطلب", "Cancel the request") })) void act("cancel"); })(); }}>{L("إلغاء الطلب", "Cancel the request")}</Button>}
        {can("canSubRequest") && <Button variant="soft" id="prq-sub" onClick={() => setForm("sub")}>{L("محاولة جديدة", "New attempt")}</Button>}
        {can("canReject") && <Button variant="danger" id="prq-reject" pending={busy === "rejected"} onClick={() => void act("rejected")}>{L("رفض", "Reject")}</Button>}
        {can("canDecideSub") && <Button variant="danger" id="prq-sub-reject" pending={busy === "subRejected"} onClick={() => void act("subRejected")}>{L("رفض المحاولة", "Reject the attempt")}</Button>}
        {can("canPreliminary") && <Button variant="primary" id="prq-preliminary" pending={busy === "preliminary"} onClick={() => void act("preliminary")}>{L("تأكيد مبدئي", "Preliminary confirmation")}</Button>}
        {can("canAccept") && <Button variant="primary" id="prq-accept" pending={busy === "accepted"} onClick={() => void act("accepted")}>{L("قبول", "Accept")}</Button>}
        {can("canDecideSub") && <Button variant="primary" id="prq-sub-accept" pending={busy === "subAccepted"} onClick={() => void act("subAccepted")}>{weight ? L("تأكيد مبدئي للمحاولة", "Confirm the attempt preliminarily") : L("قبول المحاولة", "Accept the attempt")}</Button>}
        {can("canPickOutcome") && <Button variant="primary" id="prq-outcome" onClick={() => setForm("outcome")}>{L("اختار نتيجة الطلب", "Choose the outcome")}</Button>}
        {can("canFulfil") && !reservation && !cash && <Button variant="soft" id="prq-fulfil" icon={<Icons.CheckCheck aria-hidden />} onClick={() => setForm("fulfil")}>{L("تم عمل الفاتورة للطلب", "Done: invoice made for this request")}</Button>}
        {/* a reservation request (owner, 2026-12-14): one click marks the whole request as having its reservation invoice made */}
        {can("canFulfil") && reservation && <Button variant="soft" id="prq-reservation-done" icon={<Icons.CheckCheck aria-hidden />} pending={busy === "reservationDone"} onClick={() => { void (async () => { if (await confirm({ title: L("تم عمل فاتورة الحجز", "Reservation invoice made"), text: L("تسجّل إن فاتورة الحجز اتعملت للطلب ده؟", "Mark that the reservation invoice was made for this request?"), ok: L("تسجيل", "Mark it") })) void act("reservationDone"); })(); }}>{L("تم عمل فاتورة الحجز", "Done: reservation invoice made")}</Button>}
        {/* a buy request (owner, 2026-12-20): one click marks the whole request as bought from the customer */}
        {can("canFulfil") && cash && <Button variant="soft" id="prq-cash-done" icon={<Icons.CheckCheck aria-hidden />} pending={busy === "cashDone"} onClick={() => { void (async () => { if (await confirm({ title: L("تم الشراء من العميل", "Bought from the customer"), text: L("تسجّل إن الشراء من العميل تم للطلب ده؟", "Mark that the purchase from the customer was done for this request?"), ok: L("تسجيل", "Mark it") })) void act("cashDone"); })(); }}>{L("تم الشراء من العميل", "Done: bought from the customer")}</Button>}
        {draftHref && <Button variant="primary" id="prq-draft" icon={<Icons.FilePlus aria-hidden />} onClick={() => router.push(draftHref)}>{L("اعمل مسودة", "Create a draft")}</Button>}
      </div>
    </div>
  );

  return (
    <Sheet open onOpenChange={(o) => { if (!o) onClose(); }} kind="side" width="md" title={<>{L("طلب", "Request")} <Ltr>{code6(full.requestNumber)}</Ltr></>} footer={footer}>
      {form ? (form === "outcome"
        ? <PriceRequestOutcomeForm row={full} close={() => setForm("")} reload={formSaved} tr={tr} />
        : form === "fulfil"
          ? <PriceRequestFulfilForm row={full} close={() => setForm("")} reload={formSaved} tr={tr} />
          : <PriceSubRequestForm row={full} close={() => setForm("")} reload={formSaved} tr={tr} />) : <div className="flex flex-col gap-4">
        {fail && <Banner tone="error" live>{fail}</Banner>}
        {rec.isError && <Banner tone="warn" live>{L("ماعرفناش نجيب تفاصيل الطلب.", "Couldn't load the request.")}</Banner>}
        <Group>
          <Row label={L("الحالة", "Status")}><Chip tone={toneOf(String(full.status))}>{requestStatusText(L, String(full.status))}</Chip></Row>
          <Row label={L("نوع الطلب", "Request type")}>{requestKindText(L, String(full.kind ?? ""))}</Row>
          <Row label={L("الفرع", "Branch")}>{full.branchName ?? "—"}</Row>
          <Row label={L("بعته", "Sent by")}>{full.requesterName ?? "—"}</Row>
          <Row label={L("الوقت", "Time")}><Ltr>{dateTimeText(full.createdAt)}</Ltr></Row>
          {full.status === "cancelled" && full.cancelReason ? <Row label={L("سبب الإلغاء", "Why cancelled")}><span data-cancel-reason>{cancelReasonText(L, String(full.cancelReason), full.cancelledByName as string | null)}</span>{full.cancelledAt ? <> · <Ltr>{dateTimeText(full.cancelledAt)}</Ltr></> : null}</Row> : null}
          {(full.status === "preliminary" || full.status === "rejected") && full.expiresAt ? <Row label={L("إلغاء تلقائي", "Auto-cancel")}><span data-expires>{expiresText(L, dateTimeText(String(full.expiresAt)))}</span></Row> : null}
          {full.decidedByName ? <Row label={L("القرار", "Decision")}>{full.decidedByName} · <Ltr>{dateTimeText(full.decidedAt)}</Ltr></Row> : null}
          {full.decisionNote ? <Row label={L("ملاحظة القرار", "Decision note")}>{full.decisionNote}</Row> : null}
          {full.outcome ? <Row label={L("نتيجة الطلب", "Outcome")}>{outcomeText(L, String(full.outcome))}</Row> : null}
          {full.customerOrderNumber ? <Row label={L("طلب العميل", "Customer order")}>
            <span className="flex flex-wrap items-center justify-between gap-2"><Ltr>{code6(full.customerOrderNumber)}</Ltr>
              {orderHref && <Button size="sm" variant="soft" id="prq-open-order" onClick={() => router.push(orderHref)}>{L("افتح طلب العميل", "Open the customer order")}</Button>}</span>
          </Row> : null}
        </Group>
        <Group title={L("الأصناف", "Items")}>
          {lines.map((l, i) => <Row key={i}><RequestLine line={l} reservation={reservation} cash={cash} /></Row>)}
          {cash && lines.length > 0 && <Row label={L("إجمالي سعر الشراء", "Buy total")}><b dir="ltr" data-buy-total-all>{lines.every((l) => l.buyTotal !== null && l.buyTotal !== undefined) ? piastresText(lines.reduce((sum, l) => sum + Number(l.buyTotal), 0)) : "—"}</b></Row>}
        </Group>
        {subs.length > 0 && <Group title={<>{L("المحاولات الجديدة", "New attempts")} <Ltr>({subs.length})</Ltr></>}>
          {[...subs].reverse().map((s) => (
            <Row key={String(s.id)}>
              <span className="flex justify-between gap-2"><b>{L(`محاولة ${s.round}`, `Attempt ${s.round}`)}</b><Chip tone={toneOf(subStatusOf(String(s.status), String(full.status)))}>{requestStatusText(L, subStatusOf(String(s.status), String(full.status)))}</Chip></span>
              <div className="hm-grp my-1.5">
                {((Array.isArray(s.lines) ? s.lines : []) as Rec[]).map((l, i) => <div key={i} className="px-3 py-2"><RequestLine line={l} reservation={reservation} cash={cash} /></div>)}
              </div>
              {s.note ? <p className="mt-0.5 whitespace-pre-wrap">{String(s.note)}</p> : null}
              {s.decisionNote ? <p className="mt-0.5 whitespace-pre-wrap">{s.decidedByName}: {String(s.decisionNote)}</p> : null}
            </Row>
          ))}
        </Group>}
        <Group title={<>{L("الملاحظات", "Notes")} <Ltr>({notes.length})</Ltr></>}>
          {notes.length === 0 ? <Row><span className="text-tertiary">{L("مفيش ملاحظات.", "No notes.")}</span></Row>
            : [...notes].reverse().map((n) => (
              <Row key={String(n.id)}>
                <span className="flex justify-between gap-2"><b>{n.authorName}</b><small className="meta" dir="ltr">{dateTimeText(n.createdAt)}</small></span>
                <p className="mt-0.5 whitespace-pre-wrap">{n.note}</p>
              </Row>
            ))}
        </Group>
      </div>}
    {dialog}</Sheet>
  );
}
