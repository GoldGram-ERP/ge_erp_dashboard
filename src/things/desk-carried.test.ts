import { describe, expect, it } from "vitest";
import { readCarried } from "./sales-desk-rules";

// What the desk reads from its address for a new draft (the Price board, and an accepted price request: owner, 2026-12-07).
describe("the new draft carried in the address", () => {
  it("the board's items, branch and side", () => {
    expect(readCarried("?new=draft&items=a:2,b:1&branch=b1&op=buy")).toEqual({ lines: [{ itemId: "a", count: "2" }, { itemId: "b", count: "1" }], branchId: "b1", operation: "buy", type: null });
  });
  it("an accepted request also names the type the draft opens on", () => {
    for (const type of ["sale", "handover", "shipping", "reservation"]) expect(readCarried(`?new=draft&items=a:2&type=${type}`).type, type).toBe(type);
  });
  it("a type the desk does not know is ignored, and so is a bad count", () => {
    expect(readCarried("?type=delivery").type).toBeNull();
    expect(readCarried("?type=").type).toBeNull();
    expect(readCarried("?type=buy").type).toBeNull();
    expect(readCarried("?items=a:0,b:1000,c:x,d:3").lines).toEqual([{ itemId: "d", count: "3" }]);
  });
  it("nothing carried is nothing", () => {
    expect(readCarried("")).toEqual({ lines: [], branchId: "", operation: null, type: null });
  });
});
