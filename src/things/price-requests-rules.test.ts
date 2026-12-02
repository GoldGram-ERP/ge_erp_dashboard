import { describe, expect, it } from "vitest";
import {
  ALL_REQUEST_KINDS, OUTCOMES, PICKABLE_OUTCOMES, REQUEST_KINDS, REQUEST_QUANTITY_MAX, REQUEST_STATUSES, blankRequestLine, boardTabs, cancelReasonText, customerOrderHref, isRequestDecider, outcomeText, readOutcomeForm,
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
    expect(cancelReasonText(L, "requester")).toBe("Cancelled by the sender");
    expect(cancelReasonText(L, "expired")).toContain("10 minutes");
    expect(cancelReasonText(L, "order_cancelled")).toBe("The customer order was cancelled");
  });
});

describe("the request type", () => {
  it("a new request confirms a weight or a reservation; the earlier types are still worded", () => {
    expect(REQUEST_KINDS).toEqual(["confirm_weight", "confirm_reservation"]);
    expect(ALL_REQUEST_KINDS.map((k) => requestKindText(L, k))).toEqual(["Confirm weight", "Confirm reservation", "Sale", "Reservation", "Handover", "Delivery"]);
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
  it("four choices: a reservation is no longer one, though an old request keeps its words", () => {
    expect(PICKABLE_OUTCOMES.map((o) => outcomeText(L, o))).toEqual(["Sale", "Handover", "Delivery", "Customer order"]);
    expect(OUTCOMES.map((o) => outcomeText(L, o))).toContain("Reservation");
    expect(Object.keys(readOutcomeForm(tr, blank).errors)).toEqual(["outcome"]);
    expect(Object.keys(readOutcomeForm(tr, { ...blank, outcome: "reservation" }).errors)).toEqual(["outcome"]);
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
