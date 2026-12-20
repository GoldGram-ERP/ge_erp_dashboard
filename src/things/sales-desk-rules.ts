// The Sales desk's pure rules (issue #6): customer fields, item + count lines, planned payment against the total, the lock note.
// The phone and national ID rules are the ones of every sales form (customerRules); the payment rules are the payment block's.
import { hasAction, isDeskWideRole } from "@/lib/actions";
import { latinNumber } from "@/lib/format";
import { passportText } from "@/lib/phone";
import type { Tr } from "@/lib/t";
import { customerRules } from "./sales-form-parts";
import { LINES_MAX, bankPaid, cashPaid, paymentErrors, type Bank } from "./sales-invoices-math";
import type { Operation } from "./sales-desk-quote";

export { LINES_MAX };

/** The types the desk's type choice offers (owner, 2026-11-18): Sale, Hand over, Shipping (توصيل, owner 2026-11-26), and Reservation on a new draft.
 *  A saved draft keeps its own type: a reservation draft (owner, 2026-11-26), or "delivery" from before Hand over replaced it. */
export const deskTypes = (current: string, isNew: boolean, noSale = false): string[] =>
  // Without Sale (the call center, owner 2026-12-01); a draft already saved as a sale still shows its own type.
  [...(!noSale || (!isNew && current === "sale") ? ["sale"] : []), ...(current === "delivery" ? ["delivery"] : []), "handover", "shipping", ...(isNew || current === "reservation" ? ["reservation"] : [])];

/** A reservation draft shows one main button at a time (owner, 2026-11-26), so saving and confirming are never mixed up: a new one is saved;
 *  a saved one is confirmed until something on it changes, then the changes are saved. Every other draft always offers its save. */
export const draftButtons = (x: { saved: boolean; reservation: boolean; dirty: boolean }): { save: boolean; confirm: boolean } =>
  ({ save: !x.saved || !x.reservation || x.dirty, confirm: !x.dirty });

/** The type every row of the drafts list shows (owner, 2026-11-26): a Buy, else the draft's type; the old "delivery" reads as Hand over (تسليم). */
export type DraftTag = "buy" | "sale" | "handover" | "shipping" | "reservation";
export const draftTag = (d: { operation?: string | null; invoiceType?: string | null }): DraftTag => {
  if (d.operation === "buy") return "buy";
  if (d.invoiceType === "delivery" || d.invoiceType === "handover") return "handover";
  return d.invoiceType === "shipping" || d.invoiceType === "reservation" ? d.invoiceType : "sale";
};

export type DeskCustomer = { customerName: string; customerPhone: string; nationalId: string; passportNumber?: string };
/** The customer fields: error texts by field, and (when none) what is sent: trimmed, digits in Latin. Name and phone are required, and a National ID
 *  (exactly 14 digits) or a passport / residence number, at least one (owner, 2026-12-02). An empty one is not sent. */
export function readCustomer(tr: Tr, f: DeskCustomer): { errors: Record<string, string>; payload?: { customerName: string; customerPhone: string; nationalId?: string; passportNumber?: string } } {
  const rules = customerRules(tr), name = f.customerName.trim(), phone = f.customerPhone.trim(), id = f.nationalId.trim(), passport = (f.passportNumber ?? "").trim();
  const all = { nationalId: id, passportNumber: passport };
  const errors: Record<string, string> = {};
  for (const [k, v] of [["customerName", name], ["customerPhone", phone], ["nationalId", id], ["passportNumber", passport]] as const) { const e = rules[k](v, all); if (e) errors[k] = e; }
  if (Object.keys(errors).length) return { errors };
  return { errors, payload: { customerName: name, customerPhone: latinNumber(phone), ...(id ? { nationalId: latinNumber(id) } : {}), ...(passport ? { passportNumber: passportText(passport) } : {}) } };
}

export type DeskLine = { itemId: string; count: string };
/** Item + count lines. Errors by key (fieldErrors codes): lines (none / too many), line<i>Item (required, duplicateItem), line<i>Count (required, invalid). */
export function readLines(lines: DeskLine[]): { errors: Record<string, string>; payload?: { itemId: string; quantity: number }[] } {
  const errors: Record<string, string> = {}, seen = new Set<string>();
  if (lines.length === 0) errors.lines = "required";
  else if (lines.length > LINES_MAX) errors.lines = "invalid";
  lines.forEach((l, i) => {
    if (!l.itemId) errors[`line${i}Item`] = "required";
    else if (seen.has(l.itemId)) errors[`line${i}Item`] = "duplicateItem";
    seen.add(l.itemId);
    const typed = latinNumber(l.count);
    if (typed === "") errors[`line${i}Count`] = "required";
    else if (!/^\d{1,3}$/.test(typed) || +typed < 1 || +typed > LINES_MAX) errors[`line${i}Count`] = "invalid";
  });
  if (Object.keys(errors).length) return { errors };
  return { errors, payload: lines.map((l) => ({ itemId: l.itemId, quantity: Number(latinNumber(l.count)) })) };
}

export type ChannelOption = { id: string; name: string };
/** The desk does not sell wholesale (owner, 2026-11-18): the channel named جملة is never offered here, whoever is allowed it. */
const offered = (allowed: ChannelOption[] | undefined): ChannelOption[] => (allowed ?? []).filter((c) => c.name.trim() !== "جملة");
/** The lines a Sale or a Hand over keeps when the type leaves Reservation: only the items in stock and not switched off by hand (a reservation may hold any item). Stock not heard: all stay. */
export const linesInStock = <T extends { itemId: string }>(lines: T[], stock: ReadonlyMap<string, number> | undefined, switchedOff?: ReadonlySet<string>): T[] =>
  (stock ? lines.filter((l) => (stock.get(l.itemId) ?? 0) > 0 && !switchedOff?.has(l.itemId)) : lines);
/** The channels the picker offers: the ones /access/me allows, plus the draft's own stored channel (shown even when it is no longer allowed or was deleted). */
export function channelOptions(allowed: ChannelOption[] | undefined, stored?: ChannelOption | null): [string, string][] {
  const out: [string, string][] = offered(allowed).map((c) => [c.id, c.name]);
  if (stored && !out.some(([id]) => id === stored.id)) out.push([stored.id, stored.name]);
  return out;
}
/** A new draft starts on the only channel the person may use; with several or none it starts empty (the person must choose). */
export const defaultChannel = (allowed: ChannelOption[] | undefined): string => (offered(allowed).length === 1 ? offered(allowed)[0].id : "");
/** The picker's error code (fieldErrors): a channel is required and must be one of the offered ones. */
export const channelError = (id: string, options: [string, string][]): "required" | "invalid" | null => (id === "" ? "required" : options.some(([o]) => o === id) ? null : "invalid");

/** The planned payment against the draft's total (piastres): the payment block's own errors, what is planned, what is left (negative: more than the total). */
export function plannedAgainst(total: number, cash: string, banks: (Bank & { method: string })[]) {
  const planned = cashPaid(cash) + bankPaid(banks);
  return { errors: paymentErrors(cash, banks, "none", true), planned, left: total - planned, over: planned > total };
}

/** The pieces are read only (owner, 2026-12-07): on a form that cannot be edited, and for everyone once the payment is confirmed. `stage` is the price timer's
 *  (GET /sales-drafts/:id/price-protection): a single draft does not carry it. */
export const linesLockedOf = (readonly: boolean, stage: string | null | undefined): boolean => readonly || stage === "accountant";

export type LockDraft = { status: string; locked: boolean; createdDay: string; operation?: string; sentLocked?: boolean };
/** What the screen says about a draft's edit state, from the server's own `locked`, `sentLocked` and `createdDay` (the client never works out midnight).
 *  `sentLocked` (owner, 2026-12-06): sent to the accountant, so this person may no longer edit or delete it; Complete is not affected. */
export function lockNote(d: LockDraft, tr: Tr): { state: "editable" | "locked" | "completed" | "reserved" | "deleted"; text: string } {
  const t = (k: string, v?: Record<string, string | number>) => tr.t("gold-sales", `salesDesk.lock.${k}`, v);
  if (d.status === "completed") return { state: "completed", text: t(d.operation === "buy" ? "bought" : "completed") };
  if (d.status === "reserved") return { state: "reserved", text: t("reserved") };
  if (d.status === "deleted") return { state: "deleted", text: t("deleted") };
  if (d.sentLocked) return { state: "locked", text: t("withAccountant") };
  return d.locked ? { state: "locked", text: t("reason", { day: d.createdDay }) } : { state: "editable", text: t("editable") };
}

/** Who starts a NEW draft (owner, 2026-12-20): an Admin and a Super admin, or a plain user holding the action `create-sales-draft`, whatever the business role.
 *  Nobody while the person is unknown. Seeing, editing and completing existing drafts are other rules. The backend refuses the rest (403 notAllowed). */
export const mayCreateDraft = (me: { userType?: string; actions?: string[] } | null | undefined): boolean => hasAction(me, "create-sales-draft");

type Completer = { userType?: string; actions?: string[]; businessRole?: string | null } | undefined;
const mayComplete = (me: Completer): boolean => hasAction(me, "complete-sales-draft") || (me?.userType === "user" && isDeskWideRole(me.businessRole));

/** Who completes a draft into an invoice (owner, 2026-11-25): Admin and Super admin, a plain user with a desk-wide business role (the accountant, the call center
 *  admin, the branch sales manager) by the role alone, or any other plain user holding the action `complete-sales-draft`; on an open sell draft.
 *  Nobody while the person is unknown (the page is loading). A Buy draft is never an invoice (canCompleteBuyDraft), and a reservation draft is
 *  confirmed, never completed; a shipping draft is confirmed into a delivery (owner, 2026-12-13). The backend refuses the rest (403 notAllowed). */
export const canCompleteDraft = (me: Completer, status: string | undefined, buy: boolean, invoiceType?: string): boolean =>
  mayComplete(me) && status === "open" && !buy && invoiceType !== "reservation" && invoiceType !== "shipping";

/** Who completes a Buy draft (owner, 2026-11-26): the same people as a sale, on an open Buy draft that is not locked for them (the server's
 *  `locked`: past midnight only an Admin or the accountant, or any day for a bank transfer). It pays the customer and puts the pieces in stock. */
export const canCompleteBuyDraft = (me: Completer, draft: { status?: string; operation?: string; locked?: boolean } | null | undefined): boolean =>
  mayComplete(me) && draft?.status === "open" && draft.operation === "buy" && !draft.locked;

/** Who confirms a reservation draft into a real reservation (owner, 2026-11-26): an Admin, the Super admin and a plain user with the accountant role,
 *  on an open reservation draft that is not locked for them (the server's `locked`: past midnight only an Admin or the accountant, or any day for a bank transfer). The backend refuses the rest. */
export const canConfirmReservation = (me: { userType?: string; businessRole?: string | null } | null | undefined, draft: { status?: string; invoiceType?: string; locked?: boolean } | null | undefined): boolean =>
  (me?.userType === "admin" || me?.userType === "super_admin" || (me?.userType === "user" && me.businessRole === "accountant")) &&
  draft?.status === "open" && (draft.invoiceType === "reservation" || draft.invoiceType === "shipping") && !draft.locked;

/** One channel per payment line (owner, 2026-11-09): a line is Instapay, Visa or Bank transfer, never two at once, and the backend takes each method once per
 *  sale. The methods row `i` may offer: every one not already used by another line ("cash" never counts), plus the row's own value. */
export function methodsLeftFor(i: number, rows: readonly { method: string }[], all: readonly string[]): string[] {
  const taken = new Set(rows.filter((r, j) => j !== i && r.method !== "cash").map((r) => r.method));
  const own = rows[i]?.method;
  return all.filter((m) => m === "cash" || m === own || !taken.has(m));
}
/** Every bank line (Bank transfer, Instapay, Visa) picks its bank account on the line, and needs it (owner, 2026-12-07; before, only a Bank transfer did and the
 *  others were asked at Complete). Cash is its own box. */
export const lineTakesAccount = (method: string): boolean => method !== "cash";

/** A plain user opening a draft that someone else made. */
export const isForeignDraft = (me: { id?: string; userType?: string } | null | undefined, draft: { employeeId?: string } | null | undefined): boolean =>
  Boolean(draft?.employeeId && me?.id && me.userType === "user" && draft.employeeId !== me.id);
/** A plain user with a desk-wide business role (the accountant, the call center admin, the branch sales manager) may edit another person's draft, of any branch (owner, 2026-11-25); no other plain user may. Complete and Delete have their own rules. */
export const mayEditForeignDraft = (me: { userType?: string; businessRole?: string | null } | null | undefined): boolean => me?.userType === "user" && isDeskWideRole(me.businessRole);
/** Delete on a draft (owner, 2026-11-25): no role matters. Anyone who has the action `delete-records` (an Admin and the Super admin always have it) deletes an open, saved
 *  draft they have opened; the backend lets them open only the drafts they may see, so opening it is the proof. Never a completed or deleted draft. The backend refuses the rest. */
export const mayDeleteDraft = (me: { userType?: string; actions?: string[] } | null | undefined, draft: { status?: string } | null | undefined): boolean =>
  Boolean(draft) && draft?.status === "open" && hasAction(me, "delete-records");
/** Who sees the drafts of every branch, so the list shows the branch and a branch filter: an Admin, the Super admin, and a plain user with a desk-wide business role. */
export const seesEveryBranchDrafts = (me: { userType?: string; businessRole?: string | null } | null | undefined): boolean =>
  me?.userType === "admin" || me?.userType === "super_admin" || mayEditForeignDraft(me);

// ── The drafts list (dashboard #97): the discount and payment columns. Pure, from what GET /sales-drafts already answers. ──

/** A payment method of the desk, in the order the list shows them. */
export type DeskPayMethod = "cash" | "instapay" | "bank_transfer" | "visa";
export const DESK_PAY_METHODS: readonly DeskPayMethod[] = ["cash", "instapay", "bank_transfer", "visa"];

type DraftMoney = {
  operation?: string | null;
  discountPercent?: number | null;
  cashDiscountPercent?: number | null;
  totals?: { discount?: number | null } | null;
  paymentMethods?: { method: string; amountPiastres?: number }[] | null;
  cash?: number | null;
  bankPayments?: unknown[] | null;
  payByVisa?: boolean | null;
};

/** The discount columns: null ("-") when the draft has none; a percent of the workmanship (typed, or an older 5 or 10) with its amount; or a typed cash discount.
 *  A Buy draft never has one. The amount is whole piastres (totals.discount). */
export function discountCell(d: DraftMoney): { kind: "percent"; percent: number; amount: number } | { kind: "cash"; amount: number } | null {
  if (d.operation === "buy") return null;
  const amount = Number(d.totals?.discount ?? 0);
  const percent = Number(d.discountPercent || d.cashDiscountPercent || 0);
  if (percent > 0) return { kind: "percent", percent, amount };
  return amount > 0 ? { kind: "cash", amount } : null;
}

/** The payment column: every method the draft plans, each once, in the desk's order; [] ("-") when nothing is planned.
 *  A draft saved before the methods list (paymentMethods null) is read from what it holds: Visa alone, else cash and bank transfer. */
export function paymentMethodsOf(d: DraftMoney): DeskPayMethod[] {
  const named = (d.paymentMethods ?? []).map((p) => p.method).filter((m): m is DeskPayMethod => (DESK_PAY_METHODS as readonly string[]).includes(m));
  if (d.paymentMethods && named.length) return DESK_PAY_METHODS.filter((m) => named.includes(m));
  if (d.payByVisa) return ["visa"];
  return [
    ...(Number(d.cash ?? 0) > 0 ? (["cash"] as const) : []),
    ...((d.bankPayments ?? []).length > 0 ? (["bank_transfer"] as const) : []),
  ];
}

/** A completed Buy that made new pieces: they have codes and labels to look at and print (owner, 2026-11-29). */
export const madeLabels = (draft: { boughtPieces?: unknown } | null | undefined): boolean => Array.isArray(draft?.boughtPieces) && draft.boughtPieces.length > 0;

/** The draft types an accepted price request may open (owner, 2026-12-07): the desk's own names. */
export const CARRIED_TYPES = ["sale", "handover", "shipping", "reservation"] as const;
export type CarriedType = (typeof CARRIED_TYPES)[number];

/** The Price board's picked items (?items=id:n,id:n, counts 1..999), its branch (?branch=) and its side (?op=buy|sell, owner 2026-12-03)
 *  for a new draft. An accepted price request also names the draft type (?type=, owner 2026-12-07): the new draft opens on it, and it cannot be changed. */
export function readCarried(search = typeof window === "undefined" ? "" : window.location.search): { lines: DeskLine[]; branchId: string; operation: Operation | null; type: CarriedType | null } {
  const q = new URLSearchParams(search);
  const lines = (q.get("items") ?? "").split(",").flatMap((part) => {
    const [itemId, n] = part.split(":"), count = Number(n);
    return itemId && Number.isInteger(count) && count >= 1 && count <= 999 ? [{ itemId, count: String(count) }] : [];
  });
  const op = q.get("op");
  const type = q.get("type");
  return { lines, branchId: q.get("branch") ?? "", operation: op === "buy" || op === "sell" ? op : null, type: (CARRIED_TYPES as readonly string[]).includes(type ?? "") ? (type as CarriedType) : null };
}
