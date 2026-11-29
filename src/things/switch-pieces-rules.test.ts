import { describe, expect, it } from "vitest";
import { changesPrice, codesAfter, differenceOf, freeChoices, switchesOf, type SwitchChoice } from "./switch-pieces-rules";

// Switch pieces (owner, 2026-11-29): what the screen sends and when it says the price changes.
const choice = (pieceCode: string, sameWorkmanship = true): SwitchChoice => ({ pieceCode, itemName: "Bar", brandName: "BTC", makingChargePerGram: 100, sameWorkmanship });
const lines = [{ pieceCode: "1" }, { pieceCode: "2" }];

describe("switch pieces", () => {
  it("sends each switch, and the invoice's codes with them in place", () => {
    const picked = { "2": choice("9") };
    expect(switchesOf(picked)).toEqual([{ fromPieceCode: "2", toPieceCode: "9" }]);
    expect(codesAfter(lines, picked)).toEqual(["1", "9"]);
    expect(switchesOf({})).toEqual([]);
  });
  it("the price changes when any new piece has another workmanship", () => {
    expect(changesPrice({ "1": choice("8"), "2": choice("9") })).toBe(false);
    expect(changesPrice({ "1": choice("8"), "2": choice("9", false) })).toBe(true);
    expect(changesPrice({})).toBe(false);
  });
  it("a piece taken by one line is not offered to another", () => {
    const all = [choice("8"), choice("9")];
    expect(freeChoices(all, { "1": choice("8") }, "2").map((c) => c.pieceCode)).toEqual(["9"]);
    expect(freeChoices(all, { "1": choice("8") }, "1").map((c) => c.pieceCode)).toEqual(["8", "9"]);
  });
  it("says what is paid more or given back", () => {
    expect(differenceOf(500_000, 510_000)).toBe(10_000);
    expect(differenceOf(500_000, 490_000)).toBe(-10_000);
  });
});
