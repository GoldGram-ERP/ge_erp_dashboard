// The Sales desk's link to the backend quote (docs/specs/sales-desk-reference.md sections 4 and 6): the request body from the form, and the
// WhatsApp builder's input from the answer. No price arithmetic here: every number shown comes from POST /sales-desk/quote.
import { latinNumber, piastresInput, typedPiastres } from "@/lib/format";
import { cashPaid, filledBanks, type Bank } from "./sales-invoices-math";
import type { DeskMessageInput } from "./sales-desk-whatsapp";

export type Operation = "sell" | "buy";
export type Metal = "gold" | "silver";
export type Payment = "cash" | "instapay" | "bank_transfer" | "visa";
export type Wrapping = "wrapped" | "unwrapped";

/** The reference's method names, as the WhatsApp text writes them (Arabic always). */
export const PAYMENT_NAMES: Record<Payment, string> = { cash: "كاش", instapay: "انستا باي", bank_transfer: "تحويل بنكي", visa: "فيزا" };
/** Same as the backend's DESK_VISA_PERCENT (a constant there today; shortcut: when it becomes a setting the quote must return it). */
export const VISA_PERCENT = 2;
const MANUAL_PRICE = /^\d{1,10}(\.\d{1,2})?$/;

// One payment list (issue #35): the cash box, then rows of a bank account, an amount and the way it is paid. The ways are the labels of the rows,
// never a second plan beside the money: they travel as `paymentMethods`, the cash row first, then each filled bank row, as the backend checks.
/** A bank row is paid by instapay, a bank transfer or Visa (a buy: a bank transfer only); cash is the cash box. */
export type BankMethod = "instapay" | "bank_transfer" | "visa";
export type DeskBank = Bank & { method: BankMethod };
export const bankMethodChoices = (op: Operation): BankMethod[] => (op === "buy" ? ["bank_transfer"] : ["instapay", "bank_transfer", "visa"]);
export const blankDeskBank = (op: Operation): DeskBank => ({ bankAccountId: "", amount: "", method: op === "buy" ? "bank_transfer" : "instapay" });
/** Visa is chosen on a sale: it adds the Visa percent to the total, and it is the only way to pay (the backend refuses Visa with cash or another row). */
export const visaChosen = (op: Operation, banks: readonly DeskBank[]) => op === "sell" && banks.some((b) => b.method === "visa");
/** The payment as the quote prices it: Visa or not. */
export const quotePayment = (op: Operation, banks: readonly DeskBank[]): Payment => (visaChosen(op, banks) ? "visa" : "cash");
export type PayRow = { method: Payment; amountPiastres: number };
/** The lines that are a payment: an amount typed and the bank account picked, whatever the method (owner, 2026-12-07). */
const paidLines = <T extends DeskBank>(banks: readonly T[]): T[] => banks.filter((b) => String(b.amount ?? "").trim() !== "" && Boolean(b.bankAccountId));
/** The payment as one list of rows: the cash row first (when there is cash), then each filled bank row, in order. */
export function payRows(cash: string, banks: readonly DeskBank[]): PayRow[] {
  const c = cashPaid(cash);
  return [...(c > 0 ? [{ method: "cash" as const, amountPiastres: c }] : []), ...paidLines(banks).map((b) => ({ method: b.method as Payment, amountPiastres: typedPiastres(String(b.amount).trim()) ?? 0 }))];
}
/** The karats an item may have for a metal (the backend refuses others). */
export const karatFits = (metal: Metal, karat: string) => (metal === "silver" ? karat === "999" : karat === "21" || karat === "24");

export type QuoteForm = {
  operation: Operation; metal: Metal; payment: Payment; discount?: { kind: string; value: number }; manualSell: string; manualBuy: string; wrapping: Wrapping;
  lines: { itemId: string; count: string }[];
};
export type QuoteBody = { operation: Operation; metal: Metal; payment: Payment; cashDiscount?: { kind: string; value: number }; manualSellPrice?: string; manualBuyPrice?: string; lines: { itemId: string; quantity: number; wrapping?: Wrapping }[] };
export type Quote = {
  totalPiastres: number; beforeDiscountPiastres: number; feeTotalPiastres: number; units: number; weightMg: number; pricePerGram21: number; goldPriceUsed: number; manualPriceUsed: boolean;
  lines: { itemId: string; itemName: string; karat: string; weightMg: number; quantity: number; feePerGram: number; pricePiastres: number }[];
};

/** Whether the price held on screen is the one the shown total was priced at (owner, 2026-12-07: a reservation shows its timer before the save). A reservation is
 *  paid exactly, so it is saved at the held price only then; if the price moved inside the window, it is saved at the live price, which the total shows. */
export const heldMatchesQuote = (held: { sell21: number; silverSell?: number | null }, q: Pick<Quote, "goldPriceUsed">, metal: Metal): boolean =>
  q.goldPriceUsed === (metal === "silver" ? held.silverSell : held.sell21);

// ── The held price on screen (owner, 2026-12-07): while the timer runs, the price list, the total and the message are at it, not at the live price ──

export type HeldPrices = { sell21: number; buy21?: number | null; silverSell?: number | null; silverBuy?: number | null };
export type Held = { at: string; price: HeldPrices };

/** The price the desk's timer holds now, or null (no timer: the live price). A saved draft: the server's running window. A new one: the board snapshot of its
 *  own countdown (not on a Buy, which has none). Protection switched off, or a window that stopped at day end, holds nothing. */
export function heldNow(x: {
  saved: boolean;
  protection?: { stage?: string | null; off?: boolean; state?: string | null; current?: { startsAt: string; price: HeldPrices } | null } | null;
  local: ({ takenAt: string } & HeldPrices) | null;
  buy: boolean;
}): Held | null {
  if (x.saved) {
    const p = x.protection;
    return p?.stage && !p.off && (p.state ?? "running") === "running" && p.current ? { at: p.current.startsAt, price: p.current.price } : null;
  }
  return !x.buy && x.local ? { at: x.local.takenAt, price: x.local } : null;
}

/** The held price in the shape of a list price, for the price card. */
export const listOfHeld = (h: Held) => ({ sellPrice: h.price.sell21, buyPrice: h.price.buy21 ?? null, silverSellPrice: h.price.silverSell ?? null, silverBuyPrice: h.price.silverBuy ?? null });

/** The live price is no longer the held one, for the metal on screen: said under the price card. */
export function priceMoved(live: { sellPrice?: unknown; buyPrice?: unknown; silverSellPrice?: unknown; silverBuyPrice?: unknown } | null | undefined, held: Held | null, metal: Metal): boolean {
  if (!live || !held) return false;
  const list = listOfHeld(held);
  const keys = metal === "silver" ? (["silverSellPrice", "silverBuyPrice"] as const) : (["sellPrice", "buyPrice"] as const);
  return keys.some((k) => list[k] !== null && live[k] !== undefined && live[k] !== null && Number(live[k]) !== Number(list[k]));
}

/** A typed price: "" is none, a valid one is sent as typed (Latin digits), anything else is `invalid`. */
export const manualPrice = (typed: string): { value?: string; invalid: boolean } => {
  const t = latinNumber(typed.trim());
  return t === "" ? { invalid: false } : MANUAL_PRICE.test(t) && Number(t) > 0 ? { value: t, invalid: false } : { invalid: true };
};

/** The body of the quote, or null while a line has no item or a count the backend would refuse, or a typed price is invalid. */
export function quoteBody(f: QuoteForm, payment: Payment = f.payment): QuoteBody | null {
  const sell = f.operation === "sell", typed = manualPrice(sell ? f.manualSell : f.manualBuy);
  if (typed.invalid || f.lines.length === 0) return null;
  const lines: QuoteBody["lines"] = [];
  for (const l of f.lines) {
    const n = latinNumber(l.count);
    if (!l.itemId || !/^\d{1,3}$/.test(n) || +n < 1 || +n > 999) return null;
    lines.push({ itemId: l.itemId, quantity: +n, ...(f.metal === "silver" ? { wrapping: f.wrapping } : {}) });
  }
  return { operation: f.operation, metal: f.metal, payment, ...(sell && f.discount && f.discount.value > 0 ? { cashDiscount: f.discount } : {}),
    ...(typed.value ? { [sell ? "manualSellPrice" : "manualBuyPrice"]: typed.value } : {}), lines };
}

/** Which price a new draft's money pays exactly (owner, 2026-12-08): the latest, else the first (the page-open one), else neither. */
export function paidPrice(paid: number, first: number | undefined, latest: number | undefined): "latest" | "first" | null {
  if (latest !== undefined && paid === latest) return "latest";
  return first !== undefined && paid === first ? "first" : null;
}

/** The money of a saved draft as the save takes it (owner, 2026-12-08): while it is fixed, an edit of the customer or the note sends back exactly
 *  what was saved, never what the screen rebuilt. */
export function savedMoney(x: {
  invoiceType?: string; deliveryGovernorate?: string | null; operation?: string; metal?: string; payByVisa?: boolean; cash?: number | null;
  bankPayments?: { bankAccountId: string; amount: number }[] | null; paymentMethods?: PayRow[] | null; manualSellPrice?: string | null; manualBuyPrice?: string | null;
  cashDiscountPercent?: number | null; totals?: { discount?: number | null } | null; lines?: { itemId: string; quantity: number; wrapping?: Wrapping | null }[];
}) {
  const percent = Number(x.cashDiscountPercent ?? 0), amount = Number(x.totals?.discount ?? 0);
  return {
    invoiceType: x.invoiceType, operation: x.operation, metal: x.metal,
    ...(x.deliveryGovernorate ? { deliveryGovernorate: x.deliveryGovernorate } : {}),
    lines: (x.lines ?? []).map((l) => ({ itemId: l.itemId, quantity: l.quantity, ...(l.wrapping ? { wrapping: l.wrapping } : {}) })),
    ...(x.payByVisa ? { payByVisa: true } : {}),
    ...(Number(x.cash ?? 0) > 0 ? { cash: Number(x.cash) } : {}),
    bankPayments: (x.bankPayments ?? []).map((b) => ({ bankAccountId: b.bankAccountId, amount: b.amount })),
    ...(x.paymentMethods?.length ? { paymentMethods: x.paymentMethods.map((m) => ({ method: m.method, amountPiastres: m.amountPiastres })) } : {}),
    ...(x.manualSellPrice ? { manualSellPrice: x.manualSellPrice } : {}), ...(x.manualBuyPrice ? { manualBuyPrice: x.manualBuyPrice } : {}),
    ...(percent > 0 ? { cashDiscount: { kind: "percent", value: percent } } : amount > 0 ? { cashDiscount: { kind: "amount", value: amount } } : {}),
  };
}

export type MessageParts = { date: string; branch: string; channel: string; seller: string; customer: string; nationalId: string; passport?: string; phone: string; receiverName?: string; receiverNationalId?: string; type?: string; refund?: number; rows: PayRow[]; delivery?: { name: string; amount: number } };
/** The WhatsApp builder's input from the form and the quote (`cash`: the same quote paid in cash, the "before Visa" total). */
/** The message as shown and copied: the reference text, then the desk's note (owner, 2026-12-01). The «السعر ثابت لحد ...» line is gone (owner, 2026-12-07). */
export function shownMessage(text: string, note: string): string {
  if (!text) return text;
  return [text, note.trim() ? `ملاحظة: ${note.trim()}` : ""].filter(Boolean).join("\n");
}

export function messageInput(f: QuoteForm, q: Quote, cash: Quote | null, p: MessageParts): DeskMessageInput {
  const sell = f.operation === "sell", visa = sell && f.payment === "visa";
  return {
    date: p.date, branch: p.branch, channel: p.channel, seller: p.seller, customer: p.customer, nationalId: p.nationalId, passport: p.passport, phone: p.phone, receiverName: p.receiverName, receiverNationalId: p.receiverNationalId, type: p.type, ...(p.refund ? { refund: p.refund } : {}), operation: f.operation, metal: f.metal,
    payment1: PAYMENT_NAMES[p.rows[0]?.method ?? f.payment], ...(p.rows.length > 1 ? { payments: p.rows.map((r) => ({ name: PAYMENT_NAMES[r.method], amount: r.amountPiastres })) } : {}),
    discount: sell && f.discount?.kind === "percent" ? f.discount.value : 0, ...(sell && f.discount?.kind === "amount" ? { discountAmount: f.discount.value } : {}), visa, visaPercent: VISA_PERCENT, basePrice21: q.goldPriceUsed / 100, finalPrice21: q.pricePerGram21 / 100, manual: q.manualPriceUsed,
    lines: q.lines.map((l) => ({ productName: l.itemName, quantity: l.quantity, feePerGram: l.feePerGram / 100, wrapping: f.metal === "silver" ? f.wrapping : undefined })),
    totals: { before: q.beforeDiscountPiastres, final: q.totalPiastres, cashTotal: cash?.totalPiastres },
    ...(p.delivery ? { delivery: p.delivery } : {}),
  };
}

export type Chosen = PayRow;
/** The desk's choices a draft keeps, from the desk state: `rows` is the one payment list (see payRows), `lines` the item + count lines to send.
 *  The discount does not travel here: it is the draft's `cashDiscount`, an amount or a percent, the same one the quote is asked with. */
export function deskChoices(f: QuoteForm, rows: PayRow[], lines: { itemId: string; quantity: number }[]) {
  const sellPrice = manualPrice(f.manualSell).value, buyPrice = manualPrice(f.manualBuy).value;
  return {
    operation: f.operation, metal: f.metal,
    ...(sellPrice ? { manualSellPrice: sellPrice } : {}), ...(buyPrice ? { manualBuyPrice: buyPrice } : {}), ...(rows.length ? { paymentMethods: rows } : {}),
    lines: lines.map((l) => (f.metal === "silver" ? { ...l, wrapping: f.wrapping } : l)),
  };
}

export type DraftChoices = { operation?: Operation; metal?: Metal; discountPercent?: number; cashDiscountPercent?: number; manualSellPrice?: string | null; manualBuyPrice?: string | null; payByVisa?: boolean;
  cash?: number; bankPayments?: { bankAccountId: string; amount: number }[]; paymentMethods?: Chosen[] | null;
  totals?: { discount?: number }; lines?: { wrapping?: Wrapping | null }[] };
/** The desk state a saved draft is rebuilt from; an older draft (no desk fields) is a gold sell paid in cash.
 *  The ways of the bank rows come from the draft's methods when they name its rows (cash first, then each bank row); an older draft's methods were a plan
 *  beside the money, so its bank rows are bank transfers (Visa when it was priced by Visa). A Visa draft with no money rows keeps a Visa row, so the total stays. */
export function restoreChoices(x: DraftChoices) {
  const pct = x.discountPercent || x.cashDiscountPercent || 0, discount = x.totals?.discount ?? 0, methods = x.paymentMethods ?? [], money = x.bankPayments ?? [];
  const cashRow = Number(x.cash ?? 0) > 0 ? 1 : 0, tags = methods.slice(cashRow);
  // The methods are the rows only when each one is the row's own way and amount (the cash row first); anything else is an older plan.
  const aligned = methods.length === cashRow + money.length && (cashRow === 0 || (methods[0].method === "cash" && methods[0].amountPiastres === Number(x.cash))) &&
    tags.every((t, i) => t.method !== "cash" && t.amountPiastres === money[i].amount);
  let banks: DeskBank[] = money.map((b, i) => ({ bankAccountId: b.bankAccountId, amount: piastresInput(b.amount), method: aligned ? (tags[i].method as BankMethod) : x.payByVisa ? "visa" : "bank_transfer" }));
  // A draft saved since "one channel per line" keeps an Instapay or Visa line as a method and an amount with no account: its methods name more rows than
  // its money rows. Rebuild the lines in the order of the methods: a bank transfer takes the next money row, an Instapay or Visa line is the method alone.
  if (!aligned && methods.length > 0 && (cashRow === 0 || (methods[0].method === "cash" && methods[0].amountPiastres === Number(x.cash)))) {
    let next = 0, ok = true;
    const rebuilt: DeskBank[] = [];
    for (const t of tags) {
      if (t.method === "cash") { ok = false; break; }
      if (t.method === "bank_transfer") {
        const m = money[next++];
        if (!m || m.amount !== t.amountPiastres) { ok = false; break; }
        rebuilt.push({ bankAccountId: m.bankAccountId, amount: piastresInput(m.amount), method: "bank_transfer" });
      } else rebuilt.push({ bankAccountId: "", amount: piastresInput(t.amountPiastres), method: t.method as BankMethod });
    }
    if (ok && next === money.length) banks = rebuilt;
  }
  if (x.payByVisa && !banks.some((b) => b.method === "visa") && banks.length === 0) banks.push({ bankAccountId: "", amount: "", method: "visa" });
  return {
    operation: x.operation ?? "sell", metal: x.metal ?? "gold", wrapping: x.lines?.[0]?.wrapping ?? "wrapped",
    cash: cashRow ? piastresInput(x.cash) : "", banks,
    kind: pct > 0 ? "percent" : "amount", disc: pct > 0 ? String(pct) : discount > 0 ? piastresInput(discount) : "",
    manual: { sell: x.manualSellPrice ?? "", buy: x.manualBuyPrice ?? "" },
  } as { operation: Operation; metal: Metal; wrapping: Wrapping; cash: string; banks: DeskBank[]; kind: "amount" | "percent"; disc: string; manual: { sell: string; buy: string } };
}
