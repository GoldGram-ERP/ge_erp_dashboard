import { describe, expect, it } from "vitest";
import {
  ALL_REQUEST_KINDS, SELL_REQUEST_KINDS, OUTCOMES, PICKABLE_OUTCOMES, pickableFor, REQUEST_KINDS, REQUEST_QUANTITY_MAX, REQUEST_STATUSES, blankRequestLine, boardTabs, cancelReasonText, customerOrderHref, draftHrefOf, draftTypeOfRequest, effectiveKind, expiresText, isRequestDecider, outOfStockIds, outcomeText, readFulfilForm, readOutcomeForm, remainingOf,
  readRequestForm, readRequestLines, requestKindText, requestStatusText, requestStatusTone, subStatusOf, tabFromAddress, latestAttemptText,
} from "./price-requests-rules";

// Price requests (owner, 2026-11-25, backend #228): who decides and sees the tabs, the words of a status, and the send form.
const L = (_ar: string, en: string) => en;
const item = "00000000-0000-4000-8000-000000000001";
const item2 = "00000000-0000-4000-8000-000000000002";

describe("the link to the customer order of a request", () => {
  const me = { userType: "user", businessRole: "accountant", screens: ["gold-sales/customer-orders"] };
  it("opens the order for a person with the Customer orders screen", () => {
    expect(customerOrderHref(me, item)).toBe(`/sales/customer-orders?open=${item}`);
  });
  it("is absent without the screen or without an order", () => {
    expect(customerOrderHref({ ...me, screens: ["gold-sales/price-board"] }, item)).toBeNull();
    expect(customerOrderHref(me, null)).toBeNull();
    expect(customerOrderHref(undefined, item)).toBeNull();
  });
});

describe("who decides and who gets the tabs", () => {
  it("an Admin, the Super admin and an accountant decide", () => {
    for (const me of [{ userType: "admin" }, { userType: "super_admin" }, { userType: "user", businessRole: "accountant", screens: [] }]) {
      expect(isRequestDecider(me), JSON.stringify(me)).toBe(true);
      expect(boardTabs()).toEqual(["board", "send", "requests"]);
    }
  });
  it("a normal user gets the same three tabs with no extra tick, and never decides", () => {
    const seller = { userType: "user", businessRole: null, screens: ["gold-sales/price-board"] };
    expect(boardTabs()).toEqual(["board", "send", "requests"]);
    expect(boardTabs()).toEqual(["board", "send", "requests"]);
    for (const role of ["call_center_admin", "branch_sales_manager", "call_center", null]) expect(isRequestDecider({ userType: "user", businessRole: role }), String(role)).toBe(false);
  });
  it("an address names one of the tabs, or falls back to the board", () => {
    const seller = { userType: "user", screens: [] };
    expect(tabFromAddress("requests")).toBe("requests");
    expect(tabFromAddress("send")).toBe("send");
    expect(tabFromAddress("nonsense")).toBe("board");
    expect(tabFromAddress(null)).toBe("board");
  });
});

describe("the status", () => {
  it("in words and a tone, in the order of the tabs", () => {
    expect(REQUEST_STATUSES).toEqual(["pending", "preliminary", "accepted", "rejected", "cancelled"]);
    expect(REQUEST_STATUSES.map((s) => requestStatusText(L, s))).toEqual(["Pending", "Preliminary confirmation", "Accepted", "Rejected", "Cancelled"]);
    expect(REQUEST_STATUSES.map(requestStatusTone)).toEqual(["warn", "info", "good", "off", "off"]);
  });
  it("a waiting attempt of a cancelled request is cancelled with it", () => {
    expect(subStatusOf("pending", "cancelled")).toBe("cancelled");
    expect(subStatusOf("pending", "rejected")).toBe("pending");
    expect(subStatusOf("rejected", "cancelled")).toBe("rejected");
  });
  it("why a request was cancelled", () => {
    // by hand (owner, 2026-12-20: «اتلغى يدوي»): with the sender's name when known; by itself: the 15 minutes; with its customer order
    expect(cancelReasonText(L, "requester")).toBe("Cancelled by hand");
    expect(cancelReasonText(L, "requester", "Sara")).toBe("Cancelled by hand by Sara");
    expect(cancelReasonText((ar) => ar, "requester")).toBe("اتلغى يدوي");
    expect(cancelReasonText(L, "expired")).toBe("Cancelled by itself: 15 minutes with no action");
    expect(cancelReasonText(L, "expired", "nobody")).toBe("Cancelled by itself: 15 minutes with no action");
    expect(cancelReasonText(L, "order_cancelled")).toBe("Cancelled with its customer order");
  });
  it("tells when a request is cancelled by itself if nothing happens", () => {
    expect(expiresText(L, "3:40 PM")).toBe("Cancelled by itself at 3:40 PM if nothing happens");
  });
});

describe("the request type", () => {
  it("a new request confirms a weight or a reservation, or the cash of a buy; the earlier types are still worded", () => {
    expect(REQUEST_KINDS).toEqual(["confirm_weight", "confirm_reservation", "confirm_cash"]);
    expect(SELL_REQUEST_KINDS).toEqual(["confirm_weight", "confirm_reservation"]);
    expect(ALL_REQUEST_KINDS.map((k) => requestKindText(L, k))).toEqual(["Confirm weight", "Confirm reservation", "Confirm cash", "Sale", "Reservation", "Handover", "Delivery"]);
    expect(requestKindText((_ar, en) => en, "confirm_cash")).toBe("Confirm cash");
    expect(requestKindText(L, "")).toBe("Sale");
  });
  it("the form needs one of the new types, and sends it", () => {
    const lines = [{ itemId: item, quantity: "1" }];
    for (const kind of ["", "refund", "sale"]) expect(Object.keys(readRequestForm(L, kind, lines).errors), kind).toEqual(["kind"]);
    expect(readRequestForm(L, "confirm_weight", lines).payload).toEqual({ kind: "confirm_weight", lines: [{ itemId: item, quantity: 1 }] });
  });
});

describe("the outcome", () => {
  const tr: any = { L, t: (_ns: string, key: string) => key };
  const blank = { outcome: "", customerName: "", customerPhone: "", note: "" };
  it("a weight request picks three (sale, handover, customer order), a reservation request three too (owner, 2026-12-20), a buy none; an old delivery keeps its words", () => {
    expect(pickableFor("confirm_weight").map((o) => outcomeText(L, o))).toEqual(["Sale", "Handover", "Customer order"]);
    expect(pickableFor("confirm_reservation").map((o) => outcomeText(L, o))).toEqual(["Reservation", "Reservation with delivery", "Customer order"]);
    expect(pickableFor("confirm_cash")).toEqual([]);
    expect(PICKABLE_OUTCOMES).toHaveLength(5);
    expect(OUTCOMES.map((o) => outcomeText(L, o))).toContain("Delivery");
    expect(OUTCOMES.map((o) => outcomeText(L, o))).toContain("Reservation");
    expect(Object.keys(readOutcomeForm(tr, blank).errors)).toEqual(["outcome"]);
    expect(Object.keys(readOutcomeForm(tr, { ...blank, outcome: "refund" }).errors)).toEqual(["outcome"]);
  });
  it("the first four send only the choice, whatever was typed", () => {
    expect(readOutcomeForm(tr, { ...blank, outcome: "sale", customerName: "x" }).payload).toEqual({ outcome: "sale" });
  });
  it("a customer order needs the name and the phone, and may carry a note", () => {
    expect(Object.keys(readOutcomeForm(tr, { ...blank, outcome: "customer_order" }).errors).sort()).toEqual(["customerName", "customerPhone"]);
    expect(readOutcomeForm(tr, { outcome: "customer_order", customerName: " Mona ", customerPhone: "٠١٠١٢٣٤٥٦٧٨", note: " at five " }).payload)
      .toEqual({ outcome: "customer_order", customerName: "Mona", customerPhone: "01012345678", note: "at five" });
  });
});

describe("the lines of a new attempt", () => {
  it("items and counts", () => {
    expect(readRequestLines(L, [{ itemId: item, quantity: "3" }]).lines).toEqual([{ itemId: item, quantity: 3 }]);
    expect(Object.keys(readRequestLines(L, [blankRequestLine()]).errors)).toEqual(["line0Item"]);
  });
});

describe("readRequestForm", () => {
  it("items and counts make the payload, with Latin digits", () => {
    expect(readRequestForm(L, "confirm_weight", [{ itemId: item, quantity: "٢" }, { itemId: item2, quantity: "1" }])).toEqual({ errors: {}, payload: { kind: "confirm_weight", lines: [{ itemId: item, quantity: 2 }, { itemId: item2, quantity: 1 }] } });
  });
  it("every line needs an item, an item once, a count 1 to 100", () => {
    expect(Object.keys(readRequestForm(L, "confirm_weight", [blankRequestLine()]).errors)).toEqual(["line0Item"]);
    expect(Object.keys(readRequestForm(L, "confirm_weight", [{ itemId: item, quantity: "1" }, { itemId: item, quantity: "1" }]).errors)).toEqual(["line1Item"]);
    for (const quantity of ["0", "", String(REQUEST_QUANTITY_MAX + 1), "x"]) expect(Object.keys(readRequestForm(L, "confirm_weight", [{ itemId: item, quantity }]).errors), quantity).toEqual(["line0Quantity"]);
    expect(readRequestForm(L, "confirm_weight", []).errors.lines).toBeTruthy();
  });
});

describe("the newest attempt beside a list row's status", () => {
  it("names the round and its status", () => {
    expect(latestAttemptText(L, { round: 1, status: "pending" }, "rejected")).toBe("Attempt 1 · Pending");
    expect(latestAttemptText(L, { round: 2, status: "accepted" }, "preliminary")).toBe("Attempt 2 · Accepted");
    expect(latestAttemptText(L, { round: 3, status: "rejected" }, "rejected")).toBe("Attempt 3 · Rejected");
  });
  it("a waiting attempt of a cancelled request reads cancelled", () => {
    expect(latestAttemptText(L, { round: 1, status: "pending" }, "cancelled")).toBe("Attempt 1 · Cancelled");
  });
  it("nothing when the request has no attempt", () => {
    expect(latestAttemptText(L, null, "rejected")).toBeNull();
    expect(latestAttemptText(L, undefined, "rejected")).toBeNull();
  });
});

describe("the type of a request with an item out of stock (owner, 2026-12-07)", () => {
  const stock = new Map([["a", true], ["b", false]]);
  it("names the picked items that are not in stock, or are not on the board at all", () => {
    expect(outOfStockIds(["a"], stock)).toEqual([]);
    expect(outOfStockIds(["a", "b", "c"], stock)).toEqual(["b", "c"]);
  });
  it("names none before the board has answered, so nothing is forced early", () => {
    expect(outOfStockIds(["a", "b"], undefined)).toEqual([]);
  });
  it("any item out of stock makes it a reservation confirmation, whatever was chosen; otherwise the choice stays", () => {
    expect(effectiveKind("confirm_weight", true)).toBe("confirm_reservation");
    expect(effectiveKind("", true)).toBe("confirm_reservation");
    expect(effectiveKind("confirm_weight", false)).toBe("confirm_weight");
    expect(effectiveKind("", false)).toBe("");
  });
  it("the form sends the forced type without a choice", () => {
    const r = readRequestForm(L, effectiveKind("", true), [{ itemId: item, quantity: "1" }]);
    expect(r.payload?.kind).toBe("confirm_reservation");
  });
});

describe("the draft an accepted request opens (owner, 2026-12-07)", () => {
  it("a reservation confirmation is a reservation; a weight confirmation follows the outcome", () => {
    expect(draftTypeOfRequest("confirm_reservation", null)).toBe("reservation");
    expect(draftTypeOfRequest("confirm_reservation", "reservation")).toBe("reservation");
    expect(draftTypeOfRequest("confirm_reservation", "reservation_delivery")).toBe("shipping");
    expect(draftTypeOfRequest("confirm_weight", "sale")).toBe("sale");
    expect(draftTypeOfRequest("confirm_weight", "handover")).toBe("handover");
    expect(draftTypeOfRequest("confirm_weight", "delivery")).toBe("shipping");
  });
  it("an accepted buy (confirm cash) opens a Buy draft: a plain sale type, op=buy (owner, 2026-12-20)", () => {
    expect(draftTypeOfRequest("confirm_cash", null)).toBe("sale");
    const url = new URL(draftHrefOf({ branchId: "b1", kind: "confirm_cash", acceptedLines: [{ itemId: item, quantity: 2 }] })!, "https://erp.test");
    expect(url.searchParams.get("op")).toBe("buy");
    expect(url.searchParams.get("type")).toBe("sale");
    expect(url.searchParams.get("items")).toBe(`${item}:2`);
  });
  it("a customer order, no outcome, an old type or a retired outcome opens no draft", () => {
    expect(draftTypeOfRequest("confirm_weight", "customer_order")).toBeNull();
    expect(draftTypeOfRequest("confirm_weight", null)).toBeNull();
    expect(draftTypeOfRequest("confirm_weight", "reservation")).toBeNull();
    for (const kind of ["sale", "reservation", "handover", "delivery"]) expect(draftTypeOfRequest(kind, "sale"), kind).toBeNull();
  });
  const accepted = { branchId: "b1", kind: "confirm_weight", outcome: "sale", acceptedLines: [{ itemId: item, quantity: 4, fulfilledQuantity: 1 }, { itemId: item2, quantity: 2 }] };
  it("the address carries the pieces still left, the branch and the type", () => {
    const href = draftHrefOf(accepted)!;
    const url = new URL(href, "https://erp.test");
    expect(url.pathname).toBe("/sales/desk");
    expect(url.searchParams.get("new")).toBe("draft");
    expect(url.searchParams.get("op")).toBe("sell");
    expect(url.searchParams.get("branch")).toBe("b1");
    expect(url.searchParams.get("type")).toBe("sale");
    expect(url.searchParams.get("items")).toBe(`${item}:3,${item2}:2`);
  });
  it("an item done in full is left out, and with nothing left there is no address", () => {
    const some = draftHrefOf({ ...accepted, acceptedLines: [{ itemId: item, quantity: 4, fulfilledQuantity: 4 }, { itemId: item2, quantity: 2 }] })!;
    expect(new URL(some, "https://erp.test").searchParams.get("items")).toBe(`${item2}:2`);
    expect(draftHrefOf({ ...accepted, acceptedLines: [{ itemId: item, quantity: 4, fulfilledQuantity: 4 }] })).toBeNull();
  });
  it("uses the first lines when none were accepted separately, and no address for a customer order", () => {
    expect(draftHrefOf({ branchId: "b1", kind: "confirm_reservation", lines: [{ itemId: item, quantity: 2 }] })).toContain(`items=${item}%3A2`);
    expect(draftHrefOf({ ...accepted, outcome: "customer_order" })).toBeNull();
  });
});

describe('"Done, invoice made for this request" (owner, 2026-12-07)', () => {
  const lines = [{ itemId: "a", itemName: "A", quantity: 4 }, { itemId: "b", itemName: "B", quantity: 2, fulfilledQuantity: 1 }];
  it("what is left of a line", () => {
    expect(remainingOf({ quantity: 4 })).toBe(4);
    expect(remainingOf({ quantity: 4, fulfilledQuantity: 1 })).toBe(3);
    expect(remainingOf({ quantity: 4, fulfilledQuantity: 9 })).toBe(0);
  });
  it("all: just all", () => {
    expect(readFulfilForm(L, lines, { mode: "all", counts: {} })).toEqual({ errors: {}, payload: { all: true } });
  });
  it("not all: the counts typed, an empty or zero one left out, Arabic digits read", () => {
    expect(readFulfilForm(L, lines, { mode: "some", counts: { a: "3", b: "" } }).payload).toEqual({ lines: [{ itemId: "a", quantity: 3 }] });
    expect(readFulfilForm(L, lines, { mode: "some", counts: { a: "٢", b: "0" } }).payload).toEqual({ lines: [{ itemId: "a", quantity: 2 }] });
    expect(readFulfilForm(L, lines, { mode: "some", counts: { a: "4", b: "1" } }).payload).toEqual({ lines: [{ itemId: "a", quantity: 4 }, { itemId: "b", quantity: 1 }] });
  });
  it("never above what is left of the item, naming the item", () => {
    expect(readFulfilForm(L, lines, { mode: "some", counts: { a: "5" } }).errors).toEqual({ "count:a": "Only 4 left." });
    expect(readFulfilForm(L, lines, { mode: "some", counts: { b: "2" } }).errors).toEqual({ "count:b": "Only 1 left." });
  });
  it("a bad count, or no count at all, is refused with nothing to send", () => {
    expect(readFulfilForm(L, lines, { mode: "some", counts: { a: "1.5" } })).toEqual({ errors: { "count:a": "Type a whole number." } });
    expect(readFulfilForm(L, lines, { mode: "some", counts: { a: "-1" } }).payload).toBeUndefined();
    const none = readFulfilForm(L, lines, { mode: "some", counts: {} });
    expect(none.payload).toBeUndefined();
    expect(Object.keys(none.errors)).toEqual(["lines"]);
  });
});

describe("a buy request (owner, 2026-12-20)", () => {
  it("is always «تأكيد كاش», whatever was chosen and whatever the stock says; a sale still follows the stock", () => {
    expect(effectiveKind("", false, true)).toBe("confirm_cash");
    expect(effectiveKind("confirm_weight", true, true)).toBe("confirm_cash");
    expect(effectiveKind("confirm_weight", true)).toBe("confirm_reservation");
    expect(effectiveKind("confirm_weight", false)).toBe("confirm_weight");
  });
  it("the form sends it as a request type of its own", () => {
    const lines = [{ itemId: item, quantity: "2" }];
    expect(readRequestForm(L, "confirm_cash", lines).payload).toEqual({ kind: "confirm_cash", lines: [{ itemId: item, quantity: 2 }] });
  });
});
