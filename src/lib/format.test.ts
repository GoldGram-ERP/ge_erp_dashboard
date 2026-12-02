import { describe, expect, it } from "vitest";
import { labelGramsText, latinNumber, milligramsInput, milligramsText, piastresInput, piastresText, typedMilligrams, typedPiastres } from "./format";

describe("money is whole piastres", () => {
  it("types to piastres", () => {
    expect(typedPiastres("5125.50")).toBe(512550);
    expect(typedPiastres("5125.5")).toBe(512550);
    expect(typedPiastres("0.07")).toBe(7);
    expect(typedPiastres("١٢٣٫٤٥")).toBe(12345);        // Arabic-Indic digits and decimal mark
    expect(typedPiastres("19.99")).toBe(1999);           // a float would give 1998.9999
    expect(typedPiastres("1.234")).toBeUndefined();      // three decimals refused
    expect(typedPiastres("abc")).toBeUndefined();
    expect(typedPiastres("")).toBeUndefined();
  });
  it("shows with thousands marks and two decimals", () => {
    expect(piastresText(512550)).toBe("5,125.50");
    expect(piastresText(5)).toBe("0.05");
    expect(piastresText(-100050)).toBe("-1,000.50");
    expect(piastresText(null)).toBe("—");
  });
  it("drops the .00 of a whole amount, keeps real piastres (owner, 2026-12-02)", () => {
    expect(piastresText(590000)).toBe("5,900");
    expect(piastresText(674286)).toBe("6,742.86");
    expect(piastresText(674280)).toBe("6,742.80");
    expect(piastresText(0)).toBe("0");
    expect(piastresText(-10000)).toBe("-100");
    expect(piastresInput(590000)).toBe("5900.00");   // a form field still starts from the full form
  });
});

describe("gold weight is whole milligrams", () => {
  it("types to milligrams", () => {
    expect(typedMilligrams("12.345")).toBe(12345);
    expect(typedMilligrams("12.3")).toBe(12300);
    expect(typedMilligrams("0.001")).toBe(1);
    expect(typedMilligrams("12.3456")).toBeUndefined();
  });
  it("shows three decimals", () => {
    expect(milligramsText(12345)).toBe("12.345");
    expect(milligramsText(1234567)).toBe("1,234.567");
    expect(milligramsText(undefined)).toBe("—");
  });
  it("drops the .000 of whole grams only (owner, 2026-12-02)", () => {
    expect(milligramsText(12000)).toBe("12");
    expect(milligramsText(12500)).toBe("12.500");
    expect(milligramsInput(12000)).toBe("12.000");
  });
  it("latinNumber maps digits", () => { expect(latinNumber("٠١٢٫٥")).toBe("012.5"); });
});

import { milligramsShort, piastresShort } from "./format";
describe("the short forms", () => {
  it("drop the piastres only when there are none", () => {
    expect(piastresShort(550000)).toBe("5,500");
    expect(piastresShort(550050)).toBe("5,500.50");
    expect(piastresShort(550005)).toBe("5,500.05");
    expect(piastresShort(0)).toBe("0");
    expect(piastresShort(null)).toBe("—");
  });
  it("drop the zeros a weight does not need", () => {
    expect(milligramsShort(100000)).toBe("100");
    expect(milligramsShort(1000000)).toBe("1,000");
    expect(milligramsShort(2500)).toBe("2.5");
    expect(milligramsShort(31104)).toBe("31.104");
    expect(milligramsShort(0)).toBe("0");
    expect(milligramsShort(undefined)).toBe("—");
  });
});

import { dateTimeText as dtt, timeText as tt } from "./format";
describe("12-hour time", () => {
  it("shows the Cairo clock with AM/PM, never 24 hours", () => {
    expect(tt("2026-11-02T11:51:00Z", "en")).toBe("1:51 PM");
    expect(tt("2026-11-03T10:09:00Z", "en")).toBe("12:09 PM");
    expect(tt("2026-11-03T22:05:00Z", "ar")).toBe("12:05 AM");
    expect(dtt("2026-11-02T11:51:00Z", "en")).toBe("2026-11-02 1:51 PM");
  });
});

describe("the weight on a label", () => {
  it("is grams to 2 decimals, the third digit rounded half up", () => {
    expect(labelGramsText(3000)).toBe("3.00");
    expect(labelGramsText(3005)).toBe("3.01");
    expect(labelGramsText(3004)).toBe("3.00");
    expect(labelGramsText(125)).toBe("0.13");
    expect(labelGramsText(0)).toBe("0.00");
    expect(labelGramsText(1234567)).toBe("1,234.57");
    expect(labelGramsText(undefined)).toBe("—");
  });
});
