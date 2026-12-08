"use client";
// Price protection on the Hallmark kit (docs/price-protection/price-protection.md): the held price and its countdown, the price history,
// the money that actually arrived (accountant) and the settlement. Every number comes from the server; this file only shows it.
// The countdown runs on the server's clock: offset = serverNow − the screen clock at the read, so a skewed screen never shows a wrong time.
import type { ConfirmGate } from "@/lib/confirm-payment";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import { Banner, Button, Chip, Group, Icons, Row, Skeleton } from "@/components/hallmark";
import { absorbedText } from "@/lib/price-difference";
export { absorbedText };
import { api } from "@/lib/api";
import { piastresText, timeText } from "@/lib/format";

export type PpPrice = { sell21: number; buy21: number | null; sell24: number; buy24: number | null; silverSell: number | null; silverBuy: number | null };
export type PpWindow = { windowNumber: number; role: "sales" | "accountant"; startsAt: string; endsAt: string; price: PpPrice; totalPiastres: number; differencePiastres: number; paidAgainst: boolean };
export type PpOutcome = "absorbed" | "balance_due" | "refund_due";
export type PpSettlement = { totalPiastres: number; receivedPiastres: number; tolerancePiastres: number; differencePiastres: number; outcome: PpOutcome; amountDuePiastres: number };
export type Protection = {
  stage: "sales" | "accountant" | null; state?: "running" | "expired" | "ended" | null; serverNow: string; current: PpWindow | null; history: PpWindow[];
  customerSentAt: string | null; received: { method: string; amountPiastres: number }[] | null; settlement: PpSettlement | null;
  /** In the sales stage of a sale: what «تأكيد الدفع» compares. Missing from an older backend: nothing is blocked. */
  sentGate?: SentGate | null;
  /** A draft paid in full at its save, before «تأكيد الدفع» (owner, 2026-12-08): the window's numbers. */
  confirmGate?: ConfirmGate | null;
  /** The running loop's protection is off (a 0-minute window, owner 2026-12-02): the draft follows the live price, no countdown. */
  off?: boolean;
};
export type SentGate = { totalPiastres: number; paidPiastres: number; tolerancePiastres: number };
export type HeldFromBoard = { takenAt: string; sell21: number; buy21: number | null; silverSell: number | null; silverBuy: number | null };
type L = (ar: string, en: string) => string;

export const METHODS = ["cash", "instapay", "bank_transfer", "visa"] as const;
const egp = (p: number) => `${piastresText(p)} EGP`;
const mmss = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

/** The draft's price protection, re-read when its window ends (the server works out the next window by the clock). */
export function useProtection(draftId: string | undefined) {
  const query = useQuery<Protection>({ queryKey: ["price-protection", draftId], enabled: Boolean(draftId), queryFn: () => api(`/sales-drafts/${draftId}/price-protection`), refetchOnWindowFocus: true,
    // protection off: no window ends to trigger a read, so the live price is read again every 30 s
    refetchInterval: (q) => (q.state.data?.off ? 30_000 : false) });
  const offset = useRef(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (query.data) offset.current = Date.parse(query.data.serverNow) - Date.now(); }, [query.dataUpdatedAt]);   // eslint-disable-line react-hooks/exhaustive-deps
  // only a running window counts down; a stopped loop stays still (no refetch loop)
  const live = Boolean(query.data?.current && query.data.stage && !query.data.off && (query.data.state ?? "running") === "running");
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [live]);
  const left = live && query.data?.current ? Date.parse(query.data.current.endsAt) - (now + offset.current) : null;
  // the window ended: read the next one. If the server still answers with the same window (its clock had not reached the end, or the
  // read failed), ask again every 2 s instead of freezing at 0:00 (owner, 2026-11-26 bug).
  const asked = useRef<{ n: number | null; at: number }>({ n: null, at: 0 });
  useEffect(() => {
    const n = query.data?.current?.windowNumber ?? null;
    const again = asked.current.n !== n || Date.now() - asked.current.at >= 2000;
    if (left !== null && left <= 0 && again && !query.isFetching) { asked.current = { n, at: Date.now() }; void query.refetch(); }
  }, [left, query]);
  return { ...query, left };
}

/** The held-price strip: the held 21 price, «السعر ثابت لحد ٣:٥٢», the live countdown and the window chip. */
export function HeldStrip({ pp, left, locale, L, silver, onRetry, error, refreshing }: { pp: Protection | undefined; left: number | null; locale: string; L: L; silver?: boolean; onRetry: () => void; error: boolean; refreshing: boolean }) {
  if (error && !pp) return <Banner tone="error" icon={<Icons.TriangleAlert aria-hidden />} live action={<Button size="sm" variant="soft" onClick={onRetry}>{L("حاول تاني", "Try again")}</Button>}>{L("مش قادر أقرا السعر المثبّت", "Could not read the held price")}</Banner>;
  if (!pp) return <Group><div className="p-3"><Skeleton lines={2} /></div></Group>;
  const c = pp.current;
  if (!c || !pp.stage) return null;
  const until = timeText(c.endsAt, locale);
  const held = silver ? c.price.silverSell : c.price.sell21;
  const ending = left !== null && left <= 30_000;
  return (
    <Group title={<span className="flex flex-wrap items-center gap-1.5">
      <Chip tone={pp.stage === "accountant" ? "lapis" : "gold"}>{pp.stage === "accountant" ? L("مع المحاسب", "With the accountant") : L("السعر ثابت", "Price held")}</Chip>
      <Chip>{L("فترة", "Window")} <span dir="ltr">{c.windowNumber}</span></Chip>
      {refreshing && <Chip>{L("بيتحدّث…", "Updating…")}</Chip>}
      {error && <Chip tone="amber">{L("مش قادر أحدّث", "Can't update")}</Chip>}
    </span>}>
      <div className="flex flex-wrap items-center justify-between gap-3 p-3" id="pp-strip" aria-live="off">
        <span className="grid gap-0.5">
          <span className="text-body font-semibold text-label">{L(`السعر ثابت لحد ${until}`, `Price held until ${until}`)}</span>
          <span className="meta">{silver ? L("فضة · بيع", "Silver · sell") : L("عيار 21 · بيع", "Karat 21 · sell")} <span dir="ltr" className="tabular-nums">{held === null ? "—" : piastresText(held)}</span></span>
        </span>
        <b dir="ltr" role="timer" aria-label={L("الوقت الباقي", "Time left")} className={`text-[1.5rem] font-bold leading-none tabular-nums ${ending ? "text-[var(--amber)]" : "text-label"}`}>{left === null ? "—" : mmss(left)}</b>
      </div>
    </Group>
  );
}

/** The window's total, re-animated when a new window brings a new total (no layout jump: the box keeps its size). */
export function RollingTotal({ pp, children }: { pp: Protection | undefined; children: React.ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <motion.span key={pp?.current?.windowNumber ?? 0} className="inline-block" initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", bounce: 0, duration: 0.35 }}>
      {children}
    </motion.span>
  );
}

/** Every window of the draft: time, held price, total, the difference from the window before, the paid-against mark and who held it. */
export function PriceHistory({ pp, locale, L, silver }: { pp: Protection | undefined; locale: string; L: L; silver?: boolean }) {
  if (!pp || pp.history.length === 0) return null;
  const rows = [...pp.history].reverse();
  return (
    // a window every 2.5 / 5 min grows without end: the list scrolls inside its own short box (newest first), never the page
    <Group className="[&>.hm-grp]:max-h-64 [&>.hm-grp]:overflow-y-auto [&>.hm-grp]:overscroll-contain" title={L("تاريخ السعر", "Price history")} action={<Chip><span dir="ltr">{pp.history.length}</span></Chip>}>
      {rows.map((w) => {
        const d = w.differencePiastres, p = silver ? w.price.silverSell : w.price.sell21;
        return (
          <Row key={w.windowNumber} label={<span className="flex flex-wrap items-center gap-1.5">
            <span dir="ltr" className="tabular-nums">{timeText(w.startsAt, locale)}</span>
            <Chip tone={w.role === "accountant" ? "lapis" : "neutral"}>{w.role === "accountant" ? L("محاسب", "Accountant") : L("مبيعات", "Sales")}</Chip>
            {w.paidAgainst && <Chip tone="gold">{L("اتدفع على السعر ده", "Paid at this price")}</Chip>}
          </span>}>
            <span className="flex flex-col items-end gap-0.5">
              <b dir="ltr" className="tabular-nums text-label">{piastresText(w.totalPiastres)}</b>
              <span className="flex items-center gap-1.5">
                <span dir="ltr" className="meta tabular-nums">{p === null ? "—" : piastresText(p)}</span>
                {d !== 0 && <Chip tone={d < 0 ? "malachite" : "amber"}><span dir="ltr">{d > 0 ? "+" : "−"}{piastresText(Math.abs(d))}</span></Chip>}
              </span>
            </span>
          </Row>
        );
      })}
    </Group>
  );
}

// On a Buy the shop pays out: refund_due is the rest the shop still pays the customer, balance_due what the customer owes back.
const outcomeChip = (s: PpSettlement, L: L, buy?: boolean) => s.outcome === "absorbed"
  ? <Chip tone="malachite">{L("اتشال عن العميل", "Absorbed")}</Chip>
  : s.outcome === "balance_due" ? <Chip tone="carnelian">{L(`باقي على العميل ${piastresText(s.amountDuePiastres)}`, `Customer owes ${piastresText(s.amountDuePiastres)}`)}</Chip>
  : buy ? <Chip tone="amber">{L(`لسه هندفع للعميل ${piastresText(s.amountDuePiastres)}`, `Still to pay the customer ${piastresText(s.amountDuePiastres)}`)}</Chip>
  : <Chip tone="amber">{L(`نرجّع للعميل ${piastresText(s.amountDuePiastres)}`, `Refund ${piastresText(s.amountDuePiastres)}`)}</Chip>;

/** The settlement of a protected draft with the accountant (worked out by the server against the payment on the draft). The separate
 *  "money that arrived" list is gone (owner, 2026-12-03): the accountant corrects «الدفع المتوقع» to what actually arrived and saves. */
export function Settlement({ pp, L, buy, refund = 0 }: { pp: Protection; L: L; buy?: boolean; /** Money to give back to the customer (the "paid" row is already less it). */ refund?: number }) {
  const s = pp.settlement;
  if (!s) return null;
  return (
    <Group title={L("التسوية", "Settlement")} action={outcomeChip(s, L, buy)}>
      <p className="meta px-3 pt-3" id="pp-settle-note">{buy ? L("لو المدفوع للعميل غير المكتوب، صحّحه في «الدفع المتوقع» واحفظ.", "If the money paid differs, correct it in “Planned payment” and save.")
        : L("لو الفلوس اللي وصلت غير المكتوب، صحّحها في «الدفع المتوقع» واحفظ.", "If the money that arrived differs, correct it in “Planned payment” and save.")}</p>
      <Row label={L("الإجمالي بالسعر المثبّت", "Total at the held price")}><span dir="ltr" className="block text-end font-semibold tabular-nums">{egp(s.totalPiastres)}</span></Row>
      <Row label={buy ? L("اللي اتدفع للعميل", "Paid to the customer") : L("المدفوع", "Paid")}><span dir="ltr" className="block text-end tabular-nums">{egp(s.receivedPiastres)}</span></Row>
      {refund > 0 && <Row label={L("يترجع للعميل كاش", "Cash back to the customer")}><span dir="ltr" id="pp-refund" className="block text-end font-semibold tabular-nums">{egp(refund)}</span></Row>}
      <Row label={L("الفرق", "Difference")}><span dir="ltr" className="block text-end tabular-nums">{s.differencePiastres > 0 ? "+" : s.differencePiastres < 0 ? "−" : ""}{egp(Math.abs(s.differencePiastres))}</span></Row>
      <Row label={L("المسموح", "Tolerance")}><span dir="ltr" className="block text-end text-secondary tabular-nums">{egp(s.tolerancePiastres)}</span></Row>
      {absorbedText(s, L, buy) && <div className="p-3" id="pp-absorbed"><Banner tone="warn">{absorbedText(s, L, buy)}</Banner></div>}
    </Group>
  );
}

const priceExpiredText = (L: L) => L("السعر وقف آخر اليوم: احفظ المسودة تاني عشان يبدأ من جديد.", "The price stopped at day end: save the draft again to start it.");

/** How much the typed payments are short of the price beyond the tolerance; 0 when «تأكيد الدفع» may be pressed. */
export const sentShort = (gate: SentGate | null | undefined): number => (gate && gate.totalPiastres - gate.paidPiastres > gate.tolerancePiastres ? gate.totalPiastres - gate.paidPiastres : 0);
export const sentShortText = (short: number, L: L): string => L(`المدفوع أقل من السعر بـ ${piastresText(short)} جنيه: خلّي العميل يدفع الفرق، واكتبه في الدفع واحفظ.`, `The money paid is ${piastresText(short)} below the price: collect the difference, type it in the payment and save.`);

/** Why Complete is refused (409 of the complete call, or the settlement shown now), in masri. */
export function completeBlock(pp: Protection | undefined, L: L, buy?: boolean): string {
  if (!pp || !pp.stage) return "";
  if (pp.stage === "sales") return L("لسه الدفع ماتأكدش: دوس «تأكيد الدفع» الأول.", "The payment is not confirmed yet: press “Payment confirmation” first.");
  if (pp.state === "expired") return priceExpiredText(L);
  if (!pp.settlement) return L("احفظ الدفع المتوقع الأول.", "Save the planned payment first.");
  if (pp.settlement.outcome === "balance_due") return L(`باقي على العميل ${piastresText(pp.settlement.amountDuePiastres)} جنيه: حصّلهم الأول.`, `The customer still owes ${piastresText(pp.settlement.amountDuePiastres)}: collect it first.`);
  if (pp.settlement.outcome === "refund_due") return buy ? L(`لسه هندفع للعميل ${piastresText(pp.settlement.amountDuePiastres)} جنيه.`, `The shop still pays the customer ${piastresText(pp.settlement.amountDuePiastres)}.`) : L(`لازم نرجّع للعميل ${piastresText(pp.settlement.amountDuePiastres)} جنيه الأول.`, `Refund ${piastresText(pp.settlement.amountDuePiastres)} to the customer first.`);
  return "";
}
/** The 409 of Complete, Confirm reservation or Complete buy on a protected draft, in masri; null for any other refusal. */
export function completeRefusal(message: string, values: Record<string, unknown> | undefined, L: L, buy?: boolean): string | null {
  const due = piastresText(Number(values?.amountDue ?? 0));
  if (message === "notEnoughCash") return L("مفيش كاش كفاية في خزنة الفرع عشان نرجّع للعميل فلوسه.", "The branch safe does not hold enough cash to give the customer back their money.");
  if (message === "priceExpired") return priceExpiredText(L);
  if (message === "customerNotSent") return L("لسه الدفع ماتأكدش.", "The payment is not confirmed yet.");
  if (message === "nothingReceived") return L("احفظ الدفع المتوقع الأول.", "Save the planned payment first.");   // an older server
  if (message === "balanceDue") return L(`باقي على العميل ${due} جنيه.`, `The customer still owes ${due}.`);
  if (message === "refundDue") return buy ? L(`لسه هندفع للعميل ${due} جنيه.`, `The shop still pays the customer ${due}.`) : L(`نرجّع للعميل ${due} جنيه.`, `Refund ${due} to the customer first.`);
  return null;
}

/** The Price board's snapshot carried in the address (?held=), for a new draft's first save. `search`: the page's query as the router
 *  has it (useSearchParams), which is the new page's at once; window.location still shows the board's while the desk first draws. */
export function readHeld(search?: string): HeldFromBoard | null {
  if (search === undefined && typeof window === "undefined") return null;
  try {
    const h = JSON.parse(new URLSearchParams(search ?? window.location.search).get("held") ?? "null");
    return h && typeof h.takenAt === "string" && Number.isFinite(h.sell21) ? h : null;
  } catch { return null; }
}
