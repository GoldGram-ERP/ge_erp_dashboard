import { describe, expect, it } from "vitest";
import { piastresText } from "./format";
import { errorValuesOf } from "./t";

// The branch cash check (owner, 2026-11-29): the money a safe holds arrives in piastres and the message words it as pounds.
describe("error values", () => {
  it("words the held cash as money, and keeps the other values", () => {
    expect(errorValuesOf({ availablePiastres: "1250050", reason: "karat" })).toMatchObject({ available: piastresText(1250050), reason: "karat" });
  });
  it("a safe already below zero keeps its sign", () => {
    expect(errorValuesOf({ availablePiastres: "-500" }).available).toBe(piastresText(-500));
  });
  it("says — when no amount came", () => {
    expect(errorValuesOf(undefined).available).toBe("—");
  });
});
