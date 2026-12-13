import { describe, expect, it } from "vitest";
import { completeBlock } from "./complete-block";
import type { Protection } from "@/components/ui/HmPriceProtection";

const L = (ar: string) => ar;
const gate = { totalPiastres: 1, paidPiastres: 1, cashPiastres: 1, toleranceMorePiastres: 0, toleranceLessPiastres: 0, case: "same" as const };
const accountant = (over: Partial<Protection>) => ({ stage: "accountant", serverNow: "", current: null, history: [], customerSentAt: null, received: null, settlement: null, ...over }) as Protection;

describe("what stops «كمّل الفاتورة» in the accountant step (owner, 2026-12-13)", () => {
  it("nothing, once the window can settle the money (the server sent its gate)", () => {
    expect(completeBlock(accountant({ confirmGate: gate }), L)).toBe("");
  });
  it("the price stopped at day end still blocks", () => {
    expect(completeBlock(accountant({ confirmGate: gate, state: "expired" }), L)).not.toBe("");
  });
  it("an older draft with no gate keeps the old blocks", () => {
    expect(completeBlock(accountant({}), L)).not.toBe("");
  });
  it("the sales step is still told to confirm the payment first", () => {
    expect(completeBlock({ ...accountant({}), stage: "sales" } as Protection, L)).not.toBe("");
  });
});
