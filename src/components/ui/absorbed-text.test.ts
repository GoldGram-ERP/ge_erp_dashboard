import { describe, expect, it } from "vitest";
import { absorbedText, differenceLine } from "@/lib/price-difference";

// What the person completing is told when the price differs within the allowed amount (owner, 2026-12-07).
const L = (_ar: string, en: string) => en;
const s = (differencePiastres: number, outcome = "absorbed") => ({ outcome, differencePiastres, totalPiastres: 600_500, receivedPiastres: 600_500 - differencePiastres });

describe("the price difference told at Complete", () => {
  it("a price above the money: the customer is not charged", () => {
    expect(absorbedText(s(500), L)).toContain("NOT charged");
    expect(absorbedText(s(500), L)).toContain("price difference of 5");
  });
  it("a price below the money: the extra is not refunded", () => {
    expect(absorbedText(s(-200), L)).toContain("NOT refunded");
  });
  it("a buy says it from the shop's side", () => {
    expect(absorbedText(s(500), L, true)).toContain("not paid this difference");
    expect(absorbedText(s(-200), L, true)).toContain("paid this difference extra");
  });
  it("says nothing with no difference, no settlement, or a difference that stops Complete", () => {
    expect(absorbedText(s(0), L)).toBeNull();
    expect(absorbedText(null, L)).toBeNull();
    expect(absorbedText(s(2_000, "balance_due"), L)).toBeNull();
    expect(absorbedText(s(-9_000, "refund_due"), L)).toBeNull();
  });
});

describe("the difference on the invoice's record", () => {
  it("says who carried it, and nothing when there is none", () => {
    expect(differenceLine(500, L)).toContain("shop covered 5");
    expect(differenceLine(-200, L)).toContain("paid 2 EGP extra");
    expect(differenceLine(0, L)).toBeNull();
    expect(differenceLine(undefined, L)).toBeNull();
  });
});
