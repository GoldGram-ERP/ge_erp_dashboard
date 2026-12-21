import { describe, expect, it } from "vitest";
import { listedNotifications, nextNotificationsPage, notificationText, refreshKeysOf, type NotificationRow } from "./notifications";

// Notifications (owner, 2026-11-25, backend #227): the words of each kind, in both languages, and which lists a live refresh reloads.
const ar = (a: string) => a;
const en = (_a: string, e: string) => e;

describe("notificationText", () => {
  const created = { kind: "price-request.created", values: { number: 7, requesterName: "Mona", branchName: "Main", items: 3 } };
  it("a new request names its number, the sender and the branch", () => {
    expect(notificationText(en, created)).toBe("New sales request 000007 from Mona (Main)");
    expect(notificationText(ar, created)).toBe("طلب بيع جديد رقم 000007 من Mona (Main)");
  });
  it("a new request names its type", () => {
    const of = (kind: string) => ({ ...created, values: { ...created.values, kind } });
    expect(notificationText(en, of("reservation"))).toBe("New reservation request 000007 from Mona (Main)");
    expect(notificationText(ar, of("handover"))).toBe("طلب تسليم جديد رقم 000007 من Mona (Main)");
    expect(notificationText(ar, of("delivery"))).toBe("طلب توصيل جديد رقم 000007 من Mona (Main)");
    expect(notificationText(en, of("sale"))).toBe("New sales request 000007 from Mona (Main)");
  });
  it("a decision says accepted or rejected, and by whom", () => {
    expect(notificationText(en, { kind: "price-request.decided", values: { number: 7, status: "accepted", deciderName: "Ali" } })).toBe("Your request 000007 was accepted (Ali)");
    expect(notificationText(en, { kind: "price-request.decided", values: { number: 7, status: "rejected" } })).toBe("Your request 000007 was rejected");
    expect(notificationText(ar, { kind: "price-request.decided", values: { number: 7, status: "rejected", deciderName: "Ali" } })).toBe("تم رفض طلبك رقم 000007 (Ali)");
  });
  it("a decision seen by the other deciders names the requester and who decided", () => {
    const n = { kind: "price-request.decided-staff", values: { number: 7, status: "accepted", deciderName: "Ali", requesterName: "Mona" } };
    expect(notificationText(en, n)).toBe("Request 000007 from Mona was accepted by Ali");
    expect(notificationText(en, { ...n, values: { ...n.values, status: "rejected" } })).toBe("Request 000007 from Mona was rejected by Ali");
    expect(notificationText(ar, n)).toBe("تمت الموافقة على الطلب رقم 000007 من Mona (بواسطة Ali)");
  });
  it("the new request types", () => {
    const of = (kind: string) => ({ ...created, values: { ...created.values, kind } });
    expect(notificationText(en, of("confirm_weight"))).toBe("New confirm weight request 000007 from Mona (Main)");
    expect(notificationText(ar, of("confirm_reservation"))).toBe("طلب تأكيد حجز جديد رقم 000007 من Mona (Main)");
  });
  it("every action of the flow has its own words", () => {
    const of = (action: string, extra: Record<string, unknown> = {}) => ({ kind: "price-request.updated", values: { number: 7, requesterName: "Mona", actorName: "Ali", action, ...extra } });
    expect(notificationText(en, of("preliminary"))).toBe("Preliminary confirmation of request 000007 from Mona by Ali");
    expect(notificationText(en, of("outcome", { outcome: "customer_order" }))).toBe("“Customer order” chosen on request 000007 from Mona by Ali");
    expect(notificationText(en, of("cancelled"))).toBe("Cancelled by hand: request 000007 from Mona by Ali");
    expect(notificationText(ar, of("cancelled"))).toBe("تم إلغاء الطلب رقم 000007 من Mona يدويًا (بواسطة Ali)");
    expect(notificationText(en, of("expired", { actorName: "" }))).toBe("Cancelled by itself, the time ran out: request 000007 from Mona");
    expect(notificationText(ar, of("order-cancelled"))).toBe("تم إلغاء طلب العميل المرتبط بالطلب رقم 000007 من Mona (بواسطة Ali)");
    const actions = ["preliminary", "accepted", "rejected", "outcome", "sub-request", "sub-accepted", "sub-preliminary", "sub-rejected", "cancelled", "expired", "order-cancelled", "order-edited", "note"];
    expect(new Set(actions.map((a) => notificationText(en, of(a)))).size).toBe(actions.length);
  });
  it("a draft sent to the accountant says its number, type, who confirmed, the branch and the total", () => {
    const n = { kind: "sales-draft.sent", values: { number: 70, type: "reservation", senderName: "rawan.nasser", branchName: "New Cairo", total: 235_600 } };
    expect(notificationText(ar, n)).toBe("تم تأكيد الدفع للمسودة رقم 000070 (حجز) من rawan.nasser (New Cairo) وبعتتها للمحاسب · الإجمالي 2,356");
    expect(notificationText(en, n)).toBe("Payment confirmed on draft 000070 (Reservation) by rawan.nasser (New Cairo): sent to the accountant · total 2,356");
    expect(notificationText(ar, { ...n, values: { ...n.values, type: "sale" } })).toContain("(بيع)");
    expect(notificationText(ar, { ...n, values: { ...n.values, type: "shipping" } })).toContain("(توصيل)");
    expect(notificationText(ar, { ...n, values: { number: 70, senderName: "A" } })).toBe("تم تأكيد الدفع للمسودة رقم 000070 (بيع) من A وبعتتها للمحاسب");
  });
  it("a kind this screen does not know still says something", () => {
    expect(notificationText(en, { kind: "something.new", values: {} })).toBe("New notification");
  });
});

describe("the list, page after page", () => {
  const row = (id: string): NotificationRow => ({ id, kind: "x", values: {}, link: null, createdAt: "", readAt: null });
  const page = (n: number, total: number, ids: string[]) => ({ page: n, pageSize: 2, total, items: ids.map(row) });
  it("asks for the next page while more are left", () => {
    expect(nextNotificationsPage(page(1, 5, ["a", "b"]))).toBe(2);
    expect(nextNotificationsPage(page(3, 5, ["e"]))).toBeUndefined();
    expect(nextNotificationsPage(page(2, 4, ["c", "d"]))).toBeUndefined();
    expect(nextNotificationsPage(page(4, 99, []))).toBeUndefined();
  });
  it("lists each notification once, in order", () => {
    expect(listedNotifications([page(1, 4, ["new", "a"]), page(2, 4, ["a", "b"])]).map((n) => n.id)).toEqual(["new", "a", "b"]);
    expect(listedNotifications([])).toEqual([]);
  });
});

describe("refreshKeysOf", () => {
  it("the price requests topic reloads the requests list; the notifications topic the bell", () => {
    expect(refreshKeysOf("price-requests")).toEqual([["thing", "price-requests"]]);
    expect(refreshKeysOf("notifications")).toEqual([["notifications"]]);
  });
  it("the customer orders topic reloads the orders list", () => {
    expect(refreshKeysOf("customer-orders")).toEqual([["thing", "customer-orders"]]);
  });
  it("an unknown topic reloads nothing", () => {
    expect(refreshKeysOf("whatever")).toEqual([]);
  });
});
