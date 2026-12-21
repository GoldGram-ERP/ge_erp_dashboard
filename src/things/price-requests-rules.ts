// Price requests (owner, 2026-11-25, backend #228; the approval flow, owner 2026-11-29): a salesperson asks the accountant to confirm a weight or a reservation,
// from the price board. The pure rules: who sees the tabs and decides, the words, and the checks and payloads of the forms. The backend enforces the flow and
// says what the caller may do now (the can* flags); nothing here guesses beyond showing the right words.
import { latinNumber } from "@/lib/format";
import type { Tr } from "@/lib/t";
import { customerRules } from "./sales-form-parts";

export const REQUEST_QUANTITY_MAX = 100;
export const REQUEST_LINES_MAX = 50;
export const REQUEST_NOTE_MAX = 1000;

type L = (ar: string, en: string) => string;
type Person = { userType?: string; businessRole?: string | null; screens?: string[] } | null | undefined;

/** The deciders: an Admin, the Super admin and a plain user with the business role accountant. They see every request and decide. */
export const isRequestDecider = (me: Person): boolean => me?.userType === "admin" || me?.userType === "super_admin" || (me?.userType === "user" && me.businessRole === "accountant");

/** What a new request asks (backend NEW_REQUEST_KINDS): a weight or a reservation to sell, or (owner, 2026-12-20) the cash of a BUY from a customer (تأكيد كاش). */
export const REQUEST_KINDS = ["confirm_weight", "confirm_reservation", "confirm_cash"] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];
/** The types a SELL request offers; a buy request is only «تأكيد كاش». */
export const SELL_REQUEST_KINDS = ["confirm_weight", "confirm_reservation"] as const;
/** Every type a listed request may have: the new ones, then the ones of the requests made before (read only). */
export const ALL_REQUEST_KINDS = [...REQUEST_KINDS, "sale", "reservation", "handover", "delivery"] as const;
export const requestKindText = (L: L, kind: string): string =>
  kind === "confirm_weight" ? L("تأكيد وزن", "Confirm weight")
    : kind === "confirm_reservation" ? L("تأكيد حجز", "Confirm reservation")
      : kind === "confirm_cash" ? L("تأكيد كاش", "Confirm cash")
      : kind === "reservation" ? L("حجز", "Reservation")
        : kind === "handover" ? L("تسليم", "Handover")
          : kind === "delivery" ? L("توصيل", "Delivery")
            : L("بيع", "Sale");
export const isRequestKind = (v: string): v is RequestKind => (REQUEST_KINDS as readonly string[]).includes(v);

/** The statuses, in the order of the list's tabs. */
export const REQUEST_STATUSES = ["pending", "preliminary", "accepted", "rejected", "cancelled"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export const requestStatusText = (L: L, status: string): string =>
  status === "accepted" ? L("مقبول", "Accepted")
    : status === "rejected" ? L("مرفوض", "Rejected")
      : status === "preliminary" ? L("تأكيد مبدئي", "Preliminary confirmation")
        : status === "cancelled" ? L("ملغي", "Cancelled")
          : L("قيد الانتظار", "Pending");
export const requestStatusTone = (status: string): "good" | "warn" | "off" | "info" =>
  status === "accepted" ? "good" : status === "pending" ? "warn" : status === "preliminary" ? "info" : "off";

/** What the requester makes of a preliminarily confirmed request; customer_order also makes a customer order. */
export const OUTCOMES = ["sale", "reservation", "reservation_delivery", "handover", "delivery", "customer_order"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const outcomeText = (L: L, outcome: string): string => (outcome === "customer_order" ? L("طلب عميل", "Customer order") : outcome === "reservation_delivery" ? L("حجز - توصيل", "Reservation with delivery") : requestKindText(L, outcome));
/** What may be picked now (owner, 2026-12-14; the backend's pickableFor): a confirm weight picks a sale, a handover (تسليم) or a customer order; a confirm reservation picks a
 *  reservation (حجز), a reservation with delivery (حجز - توصيل) or, since 2026-12-20, a customer order too; a confirm cash (a buy) picks nothing: the accountant accepts it.
 *  A request saved with a delivery outcome before keeps its words. */
export const WEIGHT_OUTCOMES = ["sale", "handover", "customer_order"] as const satisfies readonly Outcome[];
export const RESERVATION_OUTCOMES = ["reservation", "reservation_delivery", "customer_order"] as const satisfies readonly Outcome[];
export const PICKABLE_OUTCOMES = ["sale", "handover", "customer_order", "reservation", "reservation_delivery"] as const satisfies readonly Outcome[];
export const pickableFor = (kind: unknown): readonly Outcome[] => (kind === "confirm_reservation" ? RESERVATION_OUTCOMES : kind === "confirm_cash" ? [] : WEIGHT_OUTCOMES);
export const isOutcome = (v: string): v is Outcome => (PICKABLE_OUTCOMES as readonly string[]).includes(v);

/** The page of the customer order a request became, for a person with the Customer orders screen; otherwise none (the number alone is shown). */
export const customerOrderHref = (me: Person, orderId: unknown): string | null =>
  typeof orderId === "string" && orderId !== "" && me?.screens?.includes("gold-sales/customer-orders") ? `/sales/customer-orders?open=${encodeURIComponent(orderId)}` : null;

/** After the first decision a request with no real action by anyone for this long is cancelled by itself (owner, 2026-12-07; the backend's INACTIVITY_WINDOW_MS). */
export const INACTIVITY_MINUTES = 15;

/** Why a request was cancelled (owner, 2026-12-07): by itself for the time, by its sender by hand (owner, 2026-12-20: «اتلغى يدوي», with their name), or with its customer order. */
export const cancelReasonText = (L: L, reason: string, by?: string | null): string =>
  reason === "expired" ? L(`اتلغى تلقائي: ${INACTIVITY_MINUTES} دقيقة من غير أي حركة`, `Cancelled by itself: ${INACTIVITY_MINUTES} minutes with no action`)
    : reason === "order_cancelled" ? L("اتلغى مع طلب العميل", "Cancelled with its customer order")
      : by ? L(`اتلغى يدوي بواسطة ${by}`, `Cancelled by hand by ${by}`) : L("اتلغى يدوي", "Cancelled by hand");

/** The warning on a preliminary or refused request: when it is cancelled by itself if nothing happens (the backend's expiresAt). */
export const expiresText = (L: L, time: string): string => L(`هيتلغي تلقائي الساعة ${time} لو مفيش أي حركة`, `Cancelled by itself at ${time} if nothing happens`);

/** The status of one new attempt: a waiting one inside a cancelled request is cancelled with it. */
export const subStatusOf = (subStatus: string, requestStatus: string): string => (subStatus === "pending" && requestStatus === "cancelled" ? "cancelled" : subStatus);

/** The tag beside a list row's status (owner, 2026-12-02): the newest attempt and its status, e.g. «محاولة 2 · قيد الانتظار». Null when the request has none. */
export const latestAttemptText = (L: L, latest: unknown, requestStatus: string): string | null => {
  if (!latest || typeof latest !== "object") return null;
  const { round, status } = latest as { round?: unknown; status?: unknown };
  if (typeof round !== "number" || typeof status !== "string") return null;
  return `${L(`محاولة ${round}`, `Attempt ${round}`)} · ${requestStatusText(L, subStatusOf(status, requestStatus))}`;
};

/** The tabs of the price board, in order: the board, Send a request and Requests, for everyone who can open the price board (owner, 2026-11-25: no second tick). A person
 *  sees only their own requests; the deciders see all. An address naming a tab that does not exist falls back to the board. */
export type BoardTab = "board" | "send" | "requests";
export const boardTabs = (): BoardTab[] => ["board", "send", "requests"];
export const tabFromAddress = (tab: string | null | undefined): BoardTab => {
  const tabs = boardTabs();
  return tabs.includes(tab as BoardTab) ? (tab as BoardTab) : "board";
};

export type RequestLineForm = { itemId: string; quantity: string };
export const blankRequestLine = (): RequestLineForm => ({ itemId: "", quantity: "1" });
export type RequestLinePayload = { itemId: string; quantity: number };

const quantityOf = (typed: string): number | undefined => {
  const digits = latinNumber(typed.trim());
  const n = /^\d{1,3}$/.test(digits) ? Number(digits) : 0;
  return n >= 1 && n <= REQUEST_QUANTITY_MAX ? n : undefined;
};

/** The item lines -> the errors by field (`line<N>Item`, `line<N>Quantity`, `lines`), or the lines to send. Every line needs an item; an item once; counts 1 to 100. */
export function readRequestLines(L: L, lines: readonly RequestLineForm[]): { errors: Record<string, string>; lines?: RequestLinePayload[] } {
  const errors: Record<string, string> = {};
  if (lines.length === 0 || lines.length > REQUEST_LINES_MAX) errors.lines = L("أضف صنفًا واحدًا على الأقل.", "Add at least one item.");
  const seen = new Set<string>();
  lines.forEach((line, i) => {
    if (!line.itemId) errors[`line${i}Item`] = L("اختر الصنف.", "Pick the item.");
    else if (seen.has(line.itemId)) errors[`line${i}Item`] = L("هذا الصنف مضاف بالفعل.", "This item is already added.");
    if (line.itemId) seen.add(line.itemId);
    if (quantityOf(line.quantity) === undefined) errors[`line${i}Quantity`] = L(`العدد من 1 إلى ${REQUEST_QUANTITY_MAX}.`, `The count is 1 to ${REQUEST_QUANTITY_MAX}.`);
  });
  if (Object.keys(errors).length > 0) return { errors };
  return { errors, lines: lines.map((l) => ({ itemId: l.itemId, quantity: quantityOf(l.quantity) as number })) };
}

/** Which of the picked items have no stock in the form's branch (owner, 2026-12-07). `sellable`: item id -> in stock and switched on, from the price board of that branch.
 *  Not heard yet (undefined): none, so nothing is forced before the board answers; the backend still refuses a confirm weight with an item out of stock. */
export const outOfStockIds = (ids: readonly string[], sellable: ReadonlyMap<string, boolean> | undefined): string[] => (sellable === undefined ? [] : ids.filter((id) => sellable.get(id) !== true));

/** The type a send form really sends (owner, 2026-12-07): with any picked item out of stock it can only be a reservation confirmation, whatever was chosen before.
 *  A BUY request (the board on «شراء», owner 2026-12-20) is always «تأكيد كاش» and stock does not matter. */
export const effectiveKind = (kind: string, anyOutOfStock: boolean, buying = false): string => (buying ? "confirm_cash" : anyOutOfStock ? "confirm_reservation" : kind);

/** The send form -> the errors by field (`kind` and the lines'), or the payload. The type is required. */
export function readRequestForm(L: L, kind: string, lines: readonly RequestLineForm[]): { errors: Record<string, string>; payload?: { kind: RequestKind; lines: RequestLinePayload[] } } {
  const read = readRequestLines(L, lines);
  const errors = { ...(isRequestKind(kind) ? {} : { kind: L("اختر نوع الطلب.", "Pick the request type.") }), ...read.errors };
  if (!read.lines || Object.keys(errors).length > 0) return { errors };
  return { errors, payload: { kind: kind as RequestKind, lines: read.lines } };
}

export type OutcomeForm = { outcome: string; customerName: string; customerPhone: string; note: string };
export type OutcomePayload = { outcome: Outcome; customerName?: string; customerPhone?: string; note?: string };

/** The outcome form -> the errors by field (`outcome`, `customerName`, `customerPhone`), or the payload. The customer is asked for a customer order only, with the
 *  rules of every sales form. */
export function readOutcomeForm(tr: Tr, form: OutcomeForm): { errors: Record<string, string>; payload?: OutcomePayload } {
  if (!isOutcome(form.outcome)) return { errors: { outcome: tr.L("اختر نتيجة الطلب.", "Pick what the request becomes.") } };
  if (form.outcome !== "customer_order") return { errors: {}, payload: { outcome: form.outcome } };
  const rules = customerRules(tr);
  const name = form.customerName.trim();
  const phone = latinNumber(form.customerPhone.trim());
  const note = form.note.trim();
  const errors: Record<string, string> = {};
  const nameError = rules.customerName(name);
  const phoneError = rules.customerPhone(phone);
  if (nameError) errors.customerName = nameError;
  if (phoneError) errors.customerPhone = phoneError;
  if (Object.keys(errors).length > 0) return { errors };
  return { errors, payload: { outcome: form.outcome, customerName: name, customerPhone: phone, ...(note ? { note } : {}) } };
}

// ── After a request is accepted (owner, 2026-12-07) ──

/** The type of the desk draft an accepted request opens (the desk's own names): a reservation confirmation is a reservation; a weight confirmation follows the outcome the
 *  sender picked (sale, handover, delivery = shipping). A customer order, or no outcome, opens no draft: null. */
export type DraftType = "sale" | "handover" | "shipping" | "reservation";
export const draftTypeOfRequest = (kind: string, outcome: string | null | undefined): DraftType | null => {
  // An accepted buy (confirm cash, owner 2026-12-20) opens a Buy draft: a plain sale type on the desk, bought with op=buy.
  if (kind === "confirm_cash") return "sale";
  // The outcome the sender picked (owner, 2026-12-14): حجز opens a reservation draft, حجز - توصيل a shipping draft; an older accepted one with none is a reservation.
  if (kind === "confirm_reservation") return outcome === "reservation_delivery" ? "shipping" : "reservation";
  if (kind !== "confirm_weight") return null;
  return ({ sale: "sale", handover: "handover", delivery: "shipping" } as Record<string, DraftType>)[String(outcome ?? "")] ?? null;
};

export type AcceptedLine = { itemId: string; itemName?: string; quantity: number; fulfilledQuantity?: number };
/** What is left of an accepted line: its pieces less the ones said sold (the backend's remainingOf). */
export const remainingOf = (line: { quantity: number; fulfilledQuantity?: number | null }): number => Math.max(0, Number(line.quantity) - Number(line.fulfilledQuantity ?? 0));

/** The address of the new desk draft for an accepted request: the pieces still left of each accepted item, the request's branch and the draft type (locked on the desk).
 *  null when there is no type for it, or nothing is left. */
export function draftHrefOf(request: { branchId?: unknown; kind?: unknown; outcome?: unknown; acceptedLines?: unknown; lines?: unknown }): string | null {
  const type = draftTypeOfRequest(String(request.kind ?? ""), request.outcome as string | null | undefined);
  const lines = (Array.isArray(request.acceptedLines) ? request.acceptedLines : Array.isArray(request.lines) ? request.lines : []) as AcceptedLine[];
  const items = lines.flatMap((l) => (remainingOf(l) > 0 ? [`${l.itemId}:${remainingOf(l)}`] : []));
  if (!type || items.length === 0) return null;
  const q = new URLSearchParams({ new: "draft", op: request.kind === "confirm_cash" ? "buy" : "sell", ...(request.branchId ? { branch: String(request.branchId) } : {}), type, items: items.join(",") });
  return `/sales/desk?${q.toString()}`;
}

export type FulfilForm = { mode: "all" | "some"; counts: Record<string, string> };
export type FulfilPayload = { all: true } | { lines: { itemId: string; quantity: number }[] };
/** "Done, invoice made for this request": all that is left, or a count per item, each from 1 up to what is left of it; an empty or 0 count leaves the item out, and
 *  at least one item must have a count. Errors by `count:<itemId>` and `lines`. */
export function readFulfilForm(L: L, lines: readonly AcceptedLine[], form: FulfilForm): { errors: Record<string, string>; payload?: FulfilPayload } {
  if (form.mode === "all") return { errors: {}, payload: { all: true } };
  const errors: Record<string, string> = {};
  const sent: { itemId: string; quantity: number }[] = [];
  for (const line of lines) {
    const left = remainingOf(line);
    const typed = latinNumber((form.counts[line.itemId] ?? "").trim());
    if (typed === "" || /^0+$/.test(typed)) continue;
    const n = /^\d{1,3}$/.test(typed) ? Number(typed) : 0;
    if (n < 1) errors[`count:${line.itemId}`] = L("اكتب عدد صحيح.", "Type a whole number.");
    else if (n > left) errors[`count:${line.itemId}`] = L(`الباقي ${left} بس.`, `Only ${left} left.`);
    else sent.push({ itemId: line.itemId, quantity: n });
  }
  if (Object.keys(errors).length === 0 && sent.length === 0) errors.lines = L("اكتب عدد القطع اللي اتباعت من صنف واحد على الأقل.", "Type how many pieces were sold, for at least one item.");
  if (Object.keys(errors).length > 0) return { errors };
  return { errors, payload: { lines: sent } };
}
