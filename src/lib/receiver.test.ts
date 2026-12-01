import { describe, expect, it } from "vitest";
import { checkReceiver, receiverBody, receiverStateOf } from "./receiver";

// Another receiver (owner, 2026-12-01): who collects the gold instead of the customer.
const tr = { t: (_ns: string, key: string) => key } as never;
const on = { on: true, name: " Omar ", phone: "٠١٠١٢٣٤٥٦٧٨" };

describe("the receiver switch", () => {
  it("starts on only for a document that holds a receiver", () => {
    expect(receiverStateOf(null)).toEqual({ on: false, name: "", phone: "" });
    expect(receiverStateOf({ receiverName: null, receiverPhone: null }).on).toBe(false);
    expect(receiverStateOf({ receiverName: "Omar", receiverPhone: "01012345678" })).toEqual({ on: true, name: "Omar", phone: "01012345678" });
  });
  it("needs a name and a right phone while on, nothing while off", () => {
    expect(checkReceiver(tr, on)).toEqual({});
    expect(checkReceiver(tr, { on: true, name: "", phone: "" })).toEqual({ name: "fieldErrors.required", phone: "fieldErrors.required" });
    expect(checkReceiver(tr, { on: true, name: "x".repeat(101), phone: "123" })).toEqual({ name: "fieldErrors.tooLong", phone: "fieldErrors.phone" });
    expect(checkReceiver(tr, { on: false, name: "", phone: "1" })).toEqual({});
  });
  it("sends the receiver when on, none when switched off from a saved one, and otherwise nothing", () => {
    expect(receiverBody(on, false)).toEqual({ hasReceiver: true, receiverName: "Omar", receiverPhone: "01012345678" });
    expect(receiverBody({ ...on, on: false }, true)).toEqual({ hasReceiver: false });
    expect(receiverBody({ ...on, on: false }, false)).toEqual({});
  });
});
