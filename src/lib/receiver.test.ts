import { describe, expect, it } from "vitest";
import { checkReceiver, receiverBody, receiverStateOf } from "./receiver";

// Another receiver (owner, 2026-12-01): who collects the gold instead of the customer. Since 2026-12-02 a name and a National ID, no phone.
const tr = { t: (_ns: string, key: string) => key } as never;
const on = { on: true, name: " Omar ", nationalId: "٢٩٩٠١٠١١٢٣٤٥٦٧" };

describe("the receiver switch", () => {
  it("starts on only for a document that holds a receiver", () => {
    expect(receiverStateOf(null)).toEqual({ on: false, name: "", nationalId: "" });
    expect(receiverStateOf({ receiverName: null, receiverNationalId: null }).on).toBe(false);
    expect(receiverStateOf({ receiverName: "Omar", receiverNationalId: "29901011234567" })).toEqual({ on: true, name: "Omar", nationalId: "29901011234567" });
    // A receiver saved before has a phone and no National ID: on, with an empty box to fill.
    expect(receiverStateOf({ receiverName: "Omar" })).toEqual({ on: true, name: "Omar", nationalId: "" });
  });
  it("needs a name and a right National ID while on, nothing while off", () => {
    expect(checkReceiver(tr, on)).toEqual({});
    expect(checkReceiver(tr, { on: true, name: "", nationalId: "" })).toEqual({ name: "fieldErrors.required", nationalId: "fieldErrors.required" });
    expect(checkReceiver(tr, { on: true, name: "x".repeat(101), nationalId: "123" })).toEqual({ name: "fieldErrors.tooLong", nationalId: "fieldErrors.nationalId" });
    expect(checkReceiver(tr, { on: false, name: "", nationalId: "1" })).toEqual({});
  });
  it("sends the receiver when on, none when switched off from a saved one, and otherwise nothing", () => {
    expect(receiverBody(on, false)).toEqual({ hasReceiver: true, receiverName: "Omar", receiverNationalId: "29901011234567" });
    expect(receiverBody({ ...on, on: false }, true)).toEqual({ hasReceiver: false });
    expect(receiverBody({ ...on, on: false }, false)).toEqual({});
  });
});
