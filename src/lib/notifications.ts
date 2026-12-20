"use client";
// Notifications (owner, 2026-11-25, backend #227): the words of each kind, which open lists a live refresh reloads, and the two hooks the shell uses: the live stream
// (Server-Sent Events from /api/notifications/stream) and the unread count. The stream is the fast path; the count is also read every minute, so the bell stays
// right even where a proxy holds the stream back.
import { useEffect, useRef } from "react";
import { useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { code6 } from "@/lib/code6";
import { piastresText } from "@/lib/format";
import { outcomeText, requestKindText } from "@/things/price-requests-rules";

export type NotificationRow = { id: string; kind: string; values: Record<string, unknown>; link: string | null; createdAt: string; readAt: string | null };
type L = (ar: string, en: string) => string;

/** One notification in words, in the screen's language. A kind this screen does not know yet still says something. */
export function notificationText(L: L, n: Pick<NotificationRow, "kind" | "values">): string {
  const v = n.values ?? {};
  const num = code6(v.number);
  if (n.kind === "price-request.created") {
    const who = String(v.requesterName ?? ""), branch = String(v.branchName ?? "");
    // The type names the request; an old one without it reads as a sale.
    const kind = String(v.kind ?? "sale");
    if (kind === "confirm_weight" || kind === "confirm_reservation" || kind === "confirm_cash") {
      const type = requestKindText(L, kind);
      return L(`طلب ${type} جديد رقم ${num} من ${who}${branch ? ` (${branch})` : ""}`, `New ${type.toLowerCase()} request ${num} from ${who}${branch ? ` (${branch})` : ""}`);
    }
    const ar = kind === "reservation" ? "طلب حجز" : kind === "handover" ? "طلب تسليم" : kind === "delivery" ? "طلب توصيل" : "طلب بيع";
    const en = kind === "reservation" ? "reservation" : kind === "handover" ? "handover" : kind === "delivery" ? "delivery" : "sales";
    return L(`${ar} جديد رقم ${num} من ${who}${branch ? ` (${branch})` : ""}`, `New ${en} request ${num} from ${who}${branch ? ` (${branch})` : ""}`);
  }
  if (n.kind === "price-request.decided") {
    const by = String(v.deciderName ?? "");
    return v.status === "accepted"
      ? L(`تمت الموافقة على طلبك رقم ${num}${by ? ` (${by})` : ""}`, `Your request ${num} was accepted${by ? ` (${by})` : ""}`)
      : L(`تم رفض طلبك رقم ${num}${by ? ` (${by})` : ""}`, `Your request ${num} was rejected${by ? ` (${by})` : ""}`);
  }
  if (n.kind === "price-request.decided-staff") {
    const by = String(v.deciderName ?? ""), who = String(v.requesterName ?? "");
    return v.status === "accepted"
      ? L(`تمت الموافقة على الطلب رقم ${num} من ${who}${by ? ` (بواسطة ${by})` : ""}`, `Request ${num} from ${who} was accepted${by ? ` by ${by}` : ""}`)
      : L(`تم رفض الطلب رقم ${num} من ${who}${by ? ` (بواسطة ${by})` : ""}`, `Request ${num} from ${who} was rejected${by ? ` by ${by}` : ""}`);
  }
  if (n.kind === "price-request.updated") return updatedText(L, num, v);
  if (n.kind === "sales-draft.sent") {
    // A seller confirmed the payment of a draft and it went to the accountant (owner, 2026-12-09).
    const who = String(v.senderName ?? ""), branch = String(v.branchName ?? ""), type = String(v.type ?? "sale");
    const ar = type === "reservation" ? "حجز" : type === "shipping" ? "توصيل" : type === "handover" || type === "delivery" ? "تسليم" : type === "buy" ? "شراء" : "بيع";
    const en = type === "reservation" ? "Reservation" : type === "shipping" ? "Shipping" : type === "handover" || type === "delivery" ? "Hand over" : type === "buy" ? "Buy" : "Sale";
    const total = v.total === undefined || v.total === null ? "" : piastresText(Number(v.total));
    return L(`تم تأكيد الدفع للمسودة رقم ${num} (${ar}) من ${who}${branch ? ` (${branch})` : ""} وبعتتها للمحاسب${total ? ` · الإجمالي ${total}` : ""}`,
      `Payment confirmed on draft ${num} (${en}) by ${who}${branch ? ` (${branch})` : ""}: sent to the accountant${total ? ` · total ${total}` : ""}`);
  }
  return L("إشعار جديد", "New notification");
}

/** One action on a price request (backend "price-request.updated"): what happened, to whose request, and by whom. */
function updatedText(L: L, num: string, v: Record<string, unknown>): string {
  const who = String(v.requesterName ?? ""), by = String(v.actorName ?? "");
  const ar = `الطلب رقم ${num} من ${who}`, en = `request ${num} from ${who}`;
  const byAr = by ? ` (بواسطة ${by})` : "", byEn = by ? ` by ${by}` : "";
  switch (String(v.action ?? "")) {
    case "preliminary": return L(`تأكيد مبدئي على ${ar}${byAr}`, `Preliminary confirmation of ${en}${byEn}`);
    case "accepted": return L(`تمت الموافقة على ${ar}${byAr}`, `Accepted: ${en}${byEn}`);
    case "rejected": return L(`تم رفض ${ar}${byAr}`, `Rejected: ${en}${byEn}`);
    case "outcome": {
      const outcome = outcomeText(L, String(v.outcome ?? ""));
      return L(`تم اختيار «${outcome}» في ${ar}${byAr}`, `“${outcome}” chosen on ${en}${byEn}`);
    }
    case "sub-request": return L(`طلب فرعي جديد على ${ar}`, `New attempt on ${en}`);
    case "sub-accepted": return L(`تمت الموافقة على الطلب الفرعي في ${ar}${byAr}`, `New attempt accepted on ${en}${byEn}`);
    case "sub-preliminary": return L(`تأكيد مبدئي على المحاولة الجديدة في ${ar}${byAr}`, `New attempt confirmed preliminarily on ${en}${byEn}`);
    case "sub-rejected": return L(`تم رفض الطلب الفرعي في ${ar}${byAr}`, `New attempt rejected on ${en}${byEn}`);
    case "cancelled": return L(`تم إلغاء ${ar} يدويًا${byAr}`, `Cancelled by hand: ${en}${byEn}`);
    case "expired": return L(`تم إلغاء ${ar} تلقائيًا لانتهاء المهلة`, `Cancelled by itself, the time ran out: ${en}`);
    case "order-cancelled": return L(`تم إلغاء طلب العميل المرتبط ب${ar}${byAr}`, `Customer order cancelled for ${en}${byEn}`);
    case "order-edited": return L(`تم تعديل طلب العميل، ورجع ${ar} لقيد الانتظار${byAr}`, `The customer order was edited${byEn}: pending again, ${en}`);
    case "note": return L(`ملاحظة جديدة على ${ar}${byAr}`, `New note on ${en}${byEn}`);
    default: return L(`تحديث على ${ar}`, `Update on ${en}`);
  }
}

/** The cached lists a live `refresh` topic reloads (the keys the screens use). An unknown topic reloads nothing. */
export function refreshKeysOf(topic: string): QueryKey[] {
  if (topic === "price-requests") return [["thing", "price-requests"]];
  if (topic === "customer-orders") return [["thing", "customer-orders"]];
  if (topic === "notifications") return [["notifications"]];
  return [];
}

/** Fired on the window when a new gold price was saved (the live `gold-price` topic), and each time the stream connects, since one may have been missed. */
export const GOLD_PRICE_EVENT = "ge:gold-price";
const goldPriceChanged = () => window.dispatchEvent(new Event(GOLD_PRICE_EVENT));

export const UNREAD_KEY: QueryKey = ["notifications", "unread"];
// "pages": the list is read page after page; a different key from the one page of before, whose saved answer has another shape.
export const LIST_KEY: QueryKey = ["notifications", "list", "pages"];

export type NotificationPage = { items: NotificationRow[]; page: number; pageSize: number; total: number; unreadCount: number };

/** The page to read after this one, or undefined at the end of the list. */
export const nextNotificationsPage = (last: Pick<NotificationPage, "items" | "page" | "pageSize" | "total">): number | undefined =>
  last.items.length > 0 && last.page * last.pageSize < last.total ? last.page + 1 : undefined;

/** The pages as one list, each notification once: a new one arriving pushes the others down a place, so a page can repeat the last of the one before. */
export function listedNotifications(pages: readonly Pick<NotificationPage, "items">[]): NotificationRow[] {
  const seen = new Set<string>();
  return pages.flatMap((p) => p.items).filter((n) => !seen.has(n.id) && Boolean(seen.add(n.id)));
}

/** The unread count for the bell. Read every minute too, so it is right even when the live stream is held back by a proxy. */
export function useUnreadNotifications(enabled: boolean): number {
  const q = useQuery({
    queryKey: UNREAD_KEY,
    enabled,
    queryFn: () => api<{ unreadCount: number }>("/notifications", { query: { unread: "true", page: 1 } }),
    refetchInterval: 60_000,
    staleTime: 20_000,
  });
  return q.data?.unreadCount ?? 0;
}

/** The live stream, open while someone is signed in. A new notification reloads the bell and calls `onNotification`; a refresh reloads the open lists of its topic.
 *  The browser reconnects by itself (and resumes after the last notification); if the stream ends for good it is opened again after a pause, up to a minute. */
export function useNotificationStream(userId: string | undefined, onNotification: (n: NotificationRow) => void): void {
  const qc = useQueryClient();
  const latest = useRef(onNotification);
  useEffect(() => { latest.current = onNotification; });
  useEffect(() => {
    if (!userId || typeof window === "undefined" || typeof EventSource === "undefined") return;
    let source: EventSource | null = null;
    let wait = 2_000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const open = () => {
      if (stopped) return;
      source = new EventSource("/api/notifications/stream", { withCredentials: true });
      source.addEventListener("open", () => { wait = 2_000; goldPriceChanged(); });
      source.addEventListener("notification", (e) => {
        void qc.invalidateQueries({ queryKey: ["notifications"] });
        try { latest.current(JSON.parse((e as MessageEvent).data) as NotificationRow); } catch { /* a frame we cannot read: the bell still reloads */ }
      });
      source.addEventListener("refresh", (e) => {
        try {
          const { topic } = JSON.parse((e as MessageEvent).data) as { topic: string };
          if (topic === "gold-price") goldPriceChanged();
          for (const queryKey of refreshKeysOf(topic)) void qc.invalidateQueries({ queryKey });
        } catch { /* ignore a frame we cannot read */ }
      });
      source.addEventListener("error", () => {
        // CONNECTING: the browser retries by itself. CLOSED (a refusal, the session ended): open again later, slower each time.
        if (source && source.readyState === EventSource.CLOSED) {
          source.close();
          timer = setTimeout(open, wait);
          wait = Math.min(wait * 2, 60_000);
        }
      });
    };
    open();
    return () => { stopped = true; clearTimeout(timer); source?.close(); };
  }, [userId, qc]);
}
