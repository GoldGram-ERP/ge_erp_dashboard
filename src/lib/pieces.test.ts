import { describe, expect, it, vi } from "vitest";

const pages: string[][] = [];
const calls: Record<string, unknown>[] = [];
vi.mock("@/lib/api", () => ({
  api: async (_path: string, o: { query: { page: number } }) => {
    calls.push(o.query);
    return { items: (pages[o.query.page - 1] ?? []).map((pieceCode) => ({ pieceCode })), pageSize: 2, total: pages.flat().length };
  },
}));
import { firstAvailablePiece } from "./pieces";

describe("the first available piece", () => {
  it("is the first one the form does not hold, whatever the letter case, reading on to the next page", async () => {
    pages.splice(0, pages.length, ["A1", "A2"], ["A3"]);
    expect(await firstAvailablePiece("item", "branch", [])).toBe("A1");
    expect(await firstAvailablePiece("item", "branch", ["a1", "A2"])).toBe("A3");
    expect(calls.at(-1)).toMatchObject({ itemId: "item", branchId: "branch", state: "available", page: 2 });
  });
  it("is none when every free piece is on the form, or there is none", async () => {
    pages.splice(0, pages.length, ["A1"]);
    expect(await firstAvailablePiece("item", "branch", ["A1"])).toBeNull();
    pages.splice(0, pages.length);
    expect(await firstAvailablePiece("item", "branch", [])).toBeNull();
  });
});
