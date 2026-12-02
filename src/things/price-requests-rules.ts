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

/** What a new request asks (backend NEW_REQUEST_KINDS). */
export const REQUEST_KINDS = ["confirm_weight", "confirm_reservation"] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];
/** Every type a listed request may have: the new ones, then the ones of the requests made before (read only). */
export const ALL_REQUEST_KINDS = [...REQUEST_KINDS, "sale", "reservation", "handover", "delivery"] as const;
export const requestKindText = (L: L, kind: string): string =>
  kind === "confirm_weight" ? L("تأكيد وزن", "Confirm weight")
    : kind === "confirm_reservation" ? L("تأكيد حجز", "Confirm reservation")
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
export const OUTCOMES = ["sale", "reservation", "handover", "delivery", "customer_order"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const outcomeText = (L: L, outcome: string): string => (outcome === "customer_order" ? L("طلب عميل", "Customer order") : requestKindText(L, outcome));
/** What may be picked now: not a reservation (owner, 2026-12-01). A request saved with it before keeps its words. */
export const PICKABLE_OUTCOMES = ["sale", "handover", "delivery", "customer_order"] as const satisfies readonly Outcome[];
export const isOutcome = (v: string): v is Outcome => (PICKABLE_OUTCOMES as readonly string[]).includes(v);

/** The page of the customer order a request became, for a person with the Customer orders screen; otherwise none (the number alone is shown). */
export const customerOrderHref = (me: Person, orderId: unknown): string | null =>
  typeof orderId === "string" && orderId !== "" && me?.screens?.includes("gold-sales/customer-orders") ? `/sales/customer-orders?open=${encodeURIComponent(orderId)}` : null;

export const cancelReasonText = (L: L, reason: string): string =>
  reason === "expired" ? L("انتهت مهلة الـ10 دقائق من غير محاولة جديدة", "The 10 minutes ran out with no new attempt")
    : reason === "order_cancelled" ? L("تم إلغاء طلب العميل", "The customer order was cancelled")
      : L("ألغاه صاحب الطلب", "Cancelled by the sender");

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
