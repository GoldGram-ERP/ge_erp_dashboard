import { describe, expect, it } from "vitest";
import { remainingTone } from "./remaining-tone";

describe("«المتبقي للدفع» colour (owner, 2026-12-09)", () => {
  it("nothing left, or inside the allowance either way, is yellow", () => {
    expect(remainingTone(0, 1500, 8000)).toBe("yellow");
    expect(remainingTone(1500, 1500, 8000)).toBe("yellow");
    expect(remainingTone(-8000, 1500, 8000)).toBe("yellow");
    expect(remainingTone(1, 0, 0)).toBe("red");
  });
  it("owing more than allowed is red, having paid over by more than allowed is green", () => {
    expect(remainingTone(1501, 1500, 8000)).toBe("red");
    expect(remainingTone(10_000, 1500, 8000)).toBe("red");
    expect(remainingTone(-8001, 1500, 8000)).toBe("green");
    expect(remainingTone(-17_100, 1500, 8000)).toBe("green");
  });
});
