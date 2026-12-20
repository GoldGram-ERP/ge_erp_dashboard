"use client";
// The redesigned Sales desk's drafts list on the Hallmark kit: the engine's `list` slot. The data, the address (?q, ?chip, ?branchId, ?sort) and the row opener are
// the engine's (useViewRows, the same query the old table read); this file only draws it: actions, one filter row, one table of rows, paging, every state.
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ListSlotProps, Row } from "@/lib/engine-types";
import { initialViewState } from "@/lib/fields";
import { dateText, intText, piastresText } from "@/lib/format";
import { kindOfType, sortRows } from "@/lib/sort";
import { useT } from "@/lib/t";
import { Ltr, useViewRows } from "@/components/engine";
import { useLookup } from "@/components/fields/useLookup";
import { Banner, Button, Chip, EmptyState, Icons, Picker, SearchPill, Segmented, Table, Td, Tr as TableRow } from "@/components/hallmark";
import { toast } from "@/components/engine";
import { useConfirmReservation } from "@/components/fields/ConfirmReservation";
import { code6 } from "@/lib/code6";
import { useMe } from "@/lib/session";
import type { Tr } from "@/lib/t";
import { canConfirmReservation, discountCell, draftTag, mayCreateDraft, paymentMethodsOf, type DraftTag } from "./sales-desk-rules";

// every draft row shows its type (owner, 2026-11-26); the tones the list already used for buy, reservation and shipping
const TAG_TONE = { buy: "amber", sale: "neutral", handover: "neutral", shipping: "lapis", reservation: "gold" } as const satisfies Record<DraftTag, string>;

// «تأكيد الحجز» on a reservation draft's row (owner, 2026-11-26), in its own cell.
function RowConfirm({ row, tr, cfgId }: { row: Row; tr: Tr; cfgId: string }) {
  const qc = useQueryClient();
  const reload = () => void qc.invalidateQueries({ queryKey: ["thing", cfgId] });
  const { run, confirming, dialog } = useConfirmReservation(tr, { done: reload, failed: (text) => { toast(text, { error: true }); reload(); } });
  return <>{dialog}<Button size="sm" variant="primary" data-confirm-reservation={row.draftNumber} pending={confirming} icon={<Icons.Check aria-hidden />} onClick={() => void run(row)}>{tr.L("تأكيد الحجز", "Confirm")}</Button></>;
}

// The price-hold chip of a row (docs/price-protection): grey ring + «2:14 مبيعات» while the agent works the draft, blue ring + «4:31 محاسب»
// once the customer sent the money. The server gives the end of the window running at the read; when it passes, the chip rolls to the
// next window locally (the length in force, GET /price-protection/settings) until the list reads again (on focus, as before).
type PpLengths = { salesWindowSeconds: number; accountantWindowSeconds: number };
const R = 5, C = 2 * Math.PI * R;
const windowEnd = (endsAt: number, lengthMs: number, now: number) => (endsAt > now ? endsAt : endsAt + (Math.floor((now - endsAt) / lengthMs) + 1) * lengthMs);
function HoldChip({ row, now, lengths, L }: { row: Row; now: number; lengths: PpLengths | undefined; L: Tr["L"] }) {
  const accountant = row.priceStage === "accountant";
  // Both loops roll to the next window. A cash draft with sales stops at midnight when nobody touched it; one with the accountant, or paid by
  // bank transfer, runs on until it is completed (owner, 2026-12-03). The server decides; this only shows its state.
  // "ended" is what a backend from before that sends for the accountant's single window.
  const stopped = row.priceState === "expired" || row.priceState === "ended" || !row.priceWindowEndsAt;
  if (stopped) return row.priceState === "ended"
    ? <Chip tone="amber" title={L("خلصت الـ5 دقايق بتاعة المحاسب", "The accountant's 5 minutes are over")}>{L("انتهت مهلة المحاسب", "Accountant time over")}</Chip>
    : <Chip tone="neutral" title={L("السعر وقف عند نص الليل لأن محدش اشتغل على المسودة", "The price stopped at midnight: nobody touched the draft")}>{L("انتهى السعر", "Price expired")}</Chip>;
  const lengthMs = 1000 * ((accountant ? lengths?.accountantWindowSeconds : lengths?.salesWindowSeconds) ?? (accountant ? 300 : 150));
  // 0 minutes: that protection is off (owner, 2026-12-02): the draft follows the live price, so no countdown (and no division by 0).
  if (lengthMs <= 0) return <Chip tone={accountant ? "lapis" : "neutral"} title={L("حماية السعر مقفولة: المسودة ماشية بسعر اللحظة", "Price protection is off: the draft follows the live price")}>{L("سعر لحظي", "Live price")}</Chip>;
  const end = windowEnd(Date.parse(String(row.priceWindowEndsAt)), lengthMs, now);
  const left = Math.max(0, Math.ceil((end - now) / 1000));
  const part = Math.min(1, (end - now) / lengthMs);
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  return (
    <Chip tone={accountant ? "lapis" : "neutral"} title={accountant ? L("السعر ثابت عند المحاسب", "Price held with the accountant") : L("السعر ثابت مع المبيعات", "Price held in sales")}
      icon={<svg viewBox="0 0 14 14" aria-hidden className="-rotate-90"><circle cx="7" cy="7" r={R} fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
        <circle cx="7" cy="7" r={R} fill="none" stroke="currentColor" strokeWidth="2.5" strokeDasharray={C} strokeDashoffset={C * (1 - part)} /></svg>}>
      <span dir="ltr" role="timer" className="tabular-nums" data-pp-left={left}>{clock}</span>{accountant ? L("محاسب", "Accountant") : L("مبيعات", "Sales")}
    </Chip>
  );
}
const holding = (r: Row) => (r.priceStage === "sales" || r.priceStage === "accountant") && r.status !== "completed" && r.status !== "reserved" && r.status !== "deleted";

// The sort choices of the page (only when the whole list is on it, as the old table did): key, direction, how it reads, the value it sorts by.
const SORTS: { id: string; key: string; dir: "asc" | "desc"; type?: string; get: (r: Row) => unknown }[] = [
  { id: "draftNumber:desc", key: "draftNumber", dir: "desc", type: "int", get: (r) => Number(r.draftNumber) },
  { id: "customerName:asc", key: "customerName", dir: "asc", get: (r) => r.customerName },
  { id: "total:desc", key: "total", dir: "desc", type: "money", get: (r) => Number(r.totals?.total ?? 0) },
  { id: "createdDay:desc", key: "createdDay", dir: "desc", type: "date", get: (r) => r.createdDay },
];

export default function DeskOneList({ cfgId, view, vs, set, sortToUrl, chips, unit, creates, onCreate, onRow }: ListSlotProps) {
  const tr = useT();
  const { L, errorText } = tr;
  const { data: me } = useMe();
  const { q, answer, rows: got, total, pages, filtered, whole } = useViewRows(cfgId, view, vs);

  // search, debounced (as the engine's table)
  const [qText, setQText] = useState(vs.q);
  useEffect(() => { if (qText.trim() === vs.q) return; const t = setTimeout(() => set({ q: qText.trim(), page: 1 }), 280); return () => clearTimeout(t); });

  const [online, setOnline] = useState(true);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    on(); window.addEventListener("online", on); window.addEventListener("offline", on);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", on); };
  }, []);

  const branchFilter = view.filters?.find((f) => f.name === "branchId");   // present only for a person who sees every branch
  const branches = useLookup(branchFilter?.optionsFrom).options ?? [];
  const sort = SORTS.find((s) => vs.sort && s.key === vs.sort.key && s.dir === vs.sort.dir);
  const rows = whole && sort ? sortRows(got, sort.get, kindOfType(sort.type), sort.dir, tr.locale) : got;
  const count = Number.isFinite(total) ? total : rows.length;
  const hasCreate = (id: string) => creates.some((c) => c.form === id);
  const anyConfirm = rows.some((r) => canConfirmReservation(me, r));   // the button's column only when a row has one

  // One clock for every chip on the page, ticking only while a row holds a price.
  const timed = rows.some(holding);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!timed) return; setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [timed]);
  const ppLengths = useQuery<PpLengths>({ queryKey: ["price-protection-settings-read"], staleTime: 60_000, enabled: timed, queryFn: () => api("/price-protection/settings") }).data;

  const clear = () => { const s = initialViewState(view); setQText(""); set({ q: "", chip: s.chip, filters: s.filters, page: 1 }); };
  const tagText = (t: DraftTag) => ({ buy: L("شراء", "Buy"), sale: L("بيع", "Sale"), handover: L("تسليم", "Hand over"), shipping: L("توصيل", "Shipping"), reservation: L("حجز", "Reservation") })[t];
  const status = (r: Row) => (r.status === "deleted" ? <Chip tone="carnelian">{L("محذوفة", "Deleted")}</Chip>
    : r.status === "completed" ? <Chip tone="malachite">{L("مكتملة", "Completed")}{r.customerPiecePurchaseNumber && <span dir="ltr">{code6(r.customerPiecePurchaseNumber)}</span>}</Chip>
    : r.status === "reserved" ? <Chip tone="malachite">{L("محجوزة", "Reserved")}{r.reservationNumber && <span dir="ltr">{code6(r.reservationNumber)}</span>}</Chip>
    : r.locked ? <Chip tone="amber">{L("مقفولة", "Locked")}</Chip>
    : r.priceStage === "accountant" ? <Chip tone="lapis">{L("عند المحاسب", "With the accountant")}</Chip>
    : <Chip tone="lapis">{L("مفتوحة", "Open")}</Chip>);
  // «مسودة جديدة» only for who may create a draft (owner, 2026-12-20); the others see the drafts only.
  const mayCreate = mayCreateDraft(me);
  const newDraft = hasCreate("draft") && mayCreate && <Button variant="primary" id="new-draft" icon={<Icons.Plus aria-hidden />} onClick={() => onCreate("draft")}>{L("مسودة جديدة", "New draft")}</Button>;

  return (
    <div className="hallmark mx-auto flex w-full max-w-[72rem] flex-col gap-3 pb-6 pt-1">
      {!online && <Banner tone="warn" icon={<Icons.WifiOff aria-hidden />} live>{L("مفيش إنترنت · بنعرض آخر حاجة اتحمّلت", "You're offline · showing what loaded last")}</Banner>}

      <div className="flex flex-wrap items-center gap-2">
        {answer && <Chip>{intText(count)} {tr.isAr && count >= 3 && count <= 10 ? "مسودات" : unit}</Chip>}
        {answer && q.isFetching && <Chip tone="neutral" icon={<Icons.LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" />}>{L("بيتحدّث…", "Updating…")}</Chip>}
        <div className="ms-auto flex flex-wrap items-center gap-2">
          {hasCreate("open") && <Button variant="soft" id="open-by-number" icon={<Icons.Hash aria-hidden />} onClick={() => onCreate("open")}>{L("افتح مسودة برقمها", "Open a draft by number")}</Button>}
          {newDraft}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2" id="filters">
        {branchFilter && (
          <Picker id="branchId" prefix={L("الفرع", "Branch")} value={String(vs.filters.branchId ?? "")} onChange={(v) => set({ filters: { ...vs.filters, branchId: v }, page: 1 })}
            options={[{ value: "", label: L("كل الفروع", "All branches") }, ...branches.map((o) => ({ value: String(o[0]), label: o[1] }))]} />
        )}
        {view.search && <SearchPill id="q" value={qText} onChange={setQText} label={L("دوّر", "Search")} placeholder={L("رقم المسودة أو العميل أو التليفون", "Draft number, customer or phone")} />}
        {chips.length > 1 && <Segmented size="sm" label={L("الحالة", "Status")} value={vs.chip} onChange={(id) => set({ chip: id, page: 1 })} options={chips.map((c) => ({ value: c.id, label: c.label }))} />}
        {whole && rows.length > 1 && (
          <Picker id="sort" prefix={L("الترتيب", "Sort")} value={sort?.id ?? ""}
            onChange={(v) => { const s = SORTS.find((x) => x.id === v); set({ sort: s ? { key: s.key, dir: s.dir } : null }); if (s) sortToUrl(s.key, s.dir); }}
            options={[{ value: "", label: L("زي ما هي", "As listed") }, { value: SORTS[0].id, label: L("الرقم", "Number") }, { value: SORTS[1].id, label: L("العميل", "Customer") },
              { value: SORTS[2].id, label: L("الإجمالي", "Total") }, { value: SORTS[3].id, label: L("اليوم", "Day") }]} />
        )}
      </div>

      {q.isError ? (
        <Banner tone="error" icon={<Icons.TriangleAlert aria-hidden />} live
          action={<Button size="sm" variant="soft" id="retry" className="bg-content" icon={<Icons.RotateCw aria-hidden />} pending={q.isFetching} onClick={() => q.refetch()}>{L("حاول تاني", "Try again")}</Button>}>
          {(q.error as any)?.error ? errorText((q.error as any).error) : L("ماعرفناش نجيب المسودات.", "Couldn't load the drafts.")}
        </Banner>
      ) : !answer ? (
        <div className="hm-grp" role="status" aria-label={L("بيحمّل", "Loading")}>
          {["w-2/3", "w-1/2", "w-3/4", "w-3/5", "w-2/5", "w-3/5"].map((w, i) => (
            <div key={i} className="flex min-h-[2.75rem] items-center gap-3 px-3 py-2">
              <span className="h-5 w-12 animate-pulse rounded-full bg-fill-strong motion-reduce:animate-none" />
              <span className="flex min-w-0 flex-1 flex-col gap-1.5"><span className={`h-3 animate-pulse rounded-full bg-fill-strong motion-reduce:animate-none ${w}`} /><span className="h-2.5 w-20 animate-pulse rounded-full bg-fill motion-reduce:animate-none" /></span>
              <span className="h-3 w-16 animate-pulse rounded-full bg-fill-strong motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      ) : !rows.length ? (
        filtered ? (
          <EmptyState icon={<Icons.SearchX aria-hidden />} title={L("مفيش مسودات بالفلتر ده", "No drafts match this filter")} body={L("جرّب كلمة تانية أو امسح الفلتر.", "Try another word or clear the filter.")}
            action={<Button variant="soft" id="clear" icon={<Icons.X aria-hidden />} onClick={clear}>{L("امسح الفلتر", "Clear the filter")}</Button>} />
        ) : (
          <EmptyState icon={<Icons.FileText aria-hidden />} title={L("لسه مفيش مسودات", "No drafts yet")} body={mayCreate ? L("اعمل أول واحدة: اختار القطع واكتب العميل، وهتتحفظ برقم.", "Make the first one: pick the pieces, add the customer, and it saves with a number.") : L("المسودات اللي بتتعمل هتظهر هنا.", "Drafts that are made will show here.")} action={newDraft} />
        )
      ) : (
        <Table id="drafts" head={[
          L("الرقم", "Number"), L("العميل", "Customer"), L("التليفون", "Phone"), ...(branchFilter ? [L("الفرع", "Branch")] : []),
          L("نوع الخصم", "Discount type"), L("قيمة الخصم", "Discount value"), L("الإجمالي", "Total"), L("الحالة", "Status"), L("اليوم", "Day"),
          ...(anyConfirm ? [<span key="confirm" className="sr-only">{L("تأكيد الحجز", "Confirm")}</span>] : []),
        ]}>
          {rows.map((r) => {
            const tag = draftTag(r), discount = discountCell(r), methods = paymentMethodsOf(r);
            return (
              // The whole row opens the draft, by click or by Enter / Space on the focused row.
              <TableRow key={String(r.id)} data-k={String(r.id)} tabIndex={0} aria-label={`${L("مسودة", "Draft")} ${r.draftNumber} · ${r.customerName ?? ""}`} onClick={() => onRow(r)}
                onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onRow(r); } }}
                className={`[&>td]:py-2.5! cursor-pointer outline-none transition-colors duration-100 hover:bg-fill focus-visible:bg-fill focus-visible:shadow-[inset_0_0_0_1.5px_var(--tint)] active:bg-fill-strong${r.deletedAt ? " opacity-60" : ""}`}>
                <Td>
                  <span className="flex flex-col items-start gap-1">
                    <Chip><Ltr>{r.draftNumber}</Ltr></Chip>
                    <Chip tone={TAG_TONE[tag]} data-tag={tag}>{tagText(tag)}</Chip>
                  </span>
                </Td>
                <Td>
                  <span className="flex min-w-[8rem] max-w-[14rem] flex-col items-start gap-1">
                    <span className="max-w-full truncate font-semibold" title={r.customerName ?? ""}>{r.customerName || "—"}</span>
                    {methods.length > 0 && <span className="flex flex-wrap items-center gap-1" data-money>
                      {methods.map((m) => <Chip key={m}>{{ cash: L("كاش", "Cash"), instapay: L("إنستا باي", "Instapay"), bank_transfer: L("تحويل بنكي", "Bank transfer"), visa: L("فيزا", "Visa") }[m]}</Chip>)}
                    </span>}
                  </span>
                </Td>
                <Td className="meta whitespace-nowrap"><Ltr>{r.customerPhone || "—"}</Ltr></Td>
                {branchFilter && <Td className="meta whitespace-nowrap">{r.branchName || "—"}</Td>}
                <Td className="whitespace-nowrap">{!discount ? "-" : discount.kind === "percent" ? L("نسبة", "Percent") : L("مبلغ", "Amount")}</Td>
                <Td className="whitespace-nowrap tabular-nums">
                  {!discount ? "-" : discount.kind === "percent" ? <Ltr>{discount.percent}%</Ltr> : <><Ltr>{piastresText(discount.amount)}</Ltr> <span className="meta">{L("ج.م", "EGP")}</span></>}
                </Td>
                <Td className="whitespace-nowrap font-semibold tabular-nums"><Ltr>{piastresText(r.totals?.total ?? 0)}</Ltr> <span className="meta">{L("ج.م", "EGP")}</span></Td>
                <Td><span className="flex flex-col items-start gap-1 whitespace-nowrap">{status(r)}{holding(r) && !(r.priceStage === "accountant" && r.sentLocked) && <HoldChip row={r} now={now} lengths={ppLengths} L={L} />}</span></Td>
                <Td className="meta whitespace-nowrap"><Ltr>{dateText(r.createdDay)}</Ltr></Td>
                {anyConfirm && <Td className="whitespace-nowrap">
                  {/* A click on «تأكيد الحجز» or in its dialog never opens the draft. */}
                  {canConfirmReservation(me, r) && <div onClick={(e) => e.stopPropagation()}><RowConfirm row={r} tr={tr} cfgId={cfgId} /></div>}
                </Td>}
              </TableRow>
            );
          })}
        </Table>
      )}

      {answer && rows.length > 0 && (pages > 1 || vs.page > 1) && (
        <div className="flex items-center justify-center gap-2" id="pager">
          <Button size="sm" variant="soft" id="prev" disabled={vs.page <= 1} icon={<Icons.ChevronLeft aria-hidden className="rtl:rotate-180" />} onClick={() => set({ page: vs.page - 1 })}>{L("اللي قبلها", "Previous")}</Button>
          <Chip>{L("صفحة", "Page")} {intText(vs.page)} {L("من", "of")} {intText(pages)}</Chip>
          <Button size="sm" variant="soft" id="next" disabled={vs.page >= pages} onClick={() => set({ page: vs.page + 1 })}>{L("اللي بعدها", "Next")}<Icons.ChevronRight aria-hidden className="rtl:rotate-180" /></Button>
        </div>
      )}
    </div>
  );
}
