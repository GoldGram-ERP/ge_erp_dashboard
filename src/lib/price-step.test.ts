import { describe, expect, it } from "vitest";
import { buyFromDifference, differenceText, prefillFromLatest, stepAmount } from "./price-step";

describe("stepAmount (exact piastres, no float)", () => {
  it.each([
    ["4050.00", 500, "4055.00"], ["0.00", -500, "0.00"], ["", 500, "5.00"], ["", -500, "0.00"],
    ["4050.5", -500, "4045.50"], ["3", -500, "0.00"], ["0.10", 500, "5.10"],
    ["٤٠٥٠٫٥", 500, "4055.50"], ["99999999999.99", -500, "99999999994.99"], ["0.07", 500, "5.07"],
  ])("%s %i -> %s", (typed, d, want) => expect(stepAmount(typed, d)).toBe(want));
  it("keeps unreadable text and over-large text as typed", () => {
    expect(stepAmount("abc", 500)).toBe("abc");
    expect(stepAmount("123456789012", 500)).toBe("123456789012");
  });
  it("20 presses of +5 add exactly 100.00 (a float sum would drift)", () => {
    let v = "0.10"; for (let i = 0; i < 20; i++) v = stepAmount(v, 500);
    expect(v).toBe("100.10");
  });
});

describe("prefillFromLatest", () => {
  const names = ["sellPrice", "buyPrice", "silverSellPrice", "silverBuyPrice"];
  const latest = { sellPrice: 405000, buyPrice: 400050, silverSellPrice: 5, silverBuyPrice: 4 };
  it("fills every empty field from the last set", () => {
    expect(prefillFromLatest(latest, {}, names)).toEqual({ sellPrice: "4050.00", buyPrice: "4000.50", silverSellPrice: "0.05", silverBuyPrice: "0.04" });
  });
  it("does not overwrite what the person already typed", () => {
    expect(prefillFromLatest(latest, { sellPrice: "4100" }, names)).toEqual({ buyPrice: "4000.50", silverSellPrice: "0.05", silverBuyPrice: "0.04" });
  });
  it("no last set means nothing to fill", () => {
    expect(prefillFromLatest(null, {}, names)).toEqual({});
    expect(prefillFromLatest({ sellPrice: null }, {}, names)).toEqual({});
  });
});

describe("the buy price from the sell price and the difference (owner, 2026-12-21)", () => {
  it("is the sell price less the difference, in piastres", () => {
    expect(buyFromDifference(100_000, 5_000)).toBe(95_000);   // 1000.00 - 50.00 = 950.00
    expect(buyFromDifference(578_000, 5_000)).toBe(573_000);
    expect(buyFromDifference(8_100, 400)).toBe(7_700);        // silver: 81.00 - 4.00
  });
  it("a difference of zero keeps the sell price", () => {
    expect(buyFromDifference(100_000, 0)).toBe(100_000);
  });
  it("nothing while either is missing, below zero, or not under the sell price (the buy price must stay above zero)", () => {
    expect(buyFromDifference(undefined, 5_000)).toBeUndefined();
    expect(buyFromDifference(100_000, undefined)).toBeUndefined();
    expect(buyFromDifference(100_000, -1)).toBeUndefined();
    expect(buyFromDifference(100_000, 100_000)).toBeUndefined();
    expect(buyFromDifference(100_000, 100_001)).toBeUndefined();
    expect(buyFromDifference(100_000, 99_999)).toBe(1);
  });
});

describe("the difference a new set starts with", () => {
  it("is the last set's sell price less its buy price, as typed text", () => {
    expect(differenceText(578_000, 573_000)).toBe("50.00");
    expect(differenceText(405_000, 400_050)).toBe("49.50");
    expect(differenceText(5_000, 5_000)).toBe("0.00");
  });
  it("is empty when a price is missing or the buy price is above the sell price", () => {
    expect(differenceText(578_000, null)).toBe("");
    expect(differenceText(undefined, 573_000)).toBe("");
    expect(differenceText(573_000, 578_000)).toBe("");
    expect(differenceText("", "")).toBe("");
  });
});
