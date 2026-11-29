import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";

// Sales desk drafts say "مرتجع" / "Return" where they said "شراء" / "Buy" (owner, 2026-11-29). The words about a price keep "buy".
const PRICE_KEYS = ["desk.buyPrice", "desk.manualBuy"];

const words = (node: unknown, path = ""): [string, string][] =>
  typeof node === "string" ? [[path, node]] : Object.entries(node as Record<string, unknown>).flatMap(([k, v]) => words(v, path ? `${path}.${k}` : k));

describe("the draft that was a Buy", () => {
  const arabic = words(ar["gold-sales"].salesDesk);
  const english = Object.fromEntries(words(en["gold-sales"].salesDesk));

  it("is named مرتجع and Return", () => {
    expect(ar["gold-sales"].salesDesk.desk.buy).toBe("مرتجع");
    expect(en["gold-sales"].salesDesk.desk.buy).toBe("Return");
  });
  it("says شراء in no draft message but the price ones", () => {
    expect(arabic.filter(([k, v]) => v.includes("شراء") && !PRICE_KEYS.includes(k))).toEqual([]);
  });
  it("says Buy in no draft message but the price ones", () => {
    expect(arabic.filter(([k]) => /\b(buy|bought)\b/i.test(english[k] ?? "") && !PRICE_KEYS.includes(k)).map(([k]) => k)).toEqual([]);
  });
});
