import { describe, expect, it } from "vitest";
import { brandsOf, inBrand, itemOption, itemSearchText, itemSubText, stockMapOf, stockTone, inStockPick } from "./items";

const ring = { id: "i1", itemCode: 5, itemName: "Ring", nickname: "Khatem", karat: "21", categoryName: "Rings", brandId: "b1", brandName: "Gold Era" };
const chain = { id: "i2", itemCode: 7, itemName: "Chain", nickname: null, karat: "18", categoryName: "Chains", brandId: "b2", brandName: "Aya" };
const old = { id: "i3", itemCode: 9, itemName: "Old", nickname: null, karat: "24", categoryName: "Bars", brandId: null, brandName: null };

describe("the stock of the Sales desk", () => {
  const stock = stockMapOf({ items: [{ itemId: "i1", count: 3 }] });

  it("colours an item green when it has pieces and red when it has none", () => {
    expect(stockTone(stock, "i1")).toBe("good");
    expect(stockTone(stock, "i2")).toBe("bad");
  });

  it("colours nothing when the desk has no stock map (every other page, and the desk before it hears)", () => {
    expect(stockTone(undefined, "i1")).toBeUndefined();
    expect(stockMapOf(null)).toBeUndefined();
    expect(stockMapOf({})).toBeUndefined();
  });

  it("cannot pick an item without stock, and can pick every item when there is no stock map", () => {
    expect(itemOption(ring, { stock })[2]).toBe(false);
    expect(itemOption(chain, { stock })[2]).toBe(true);
    expect(itemOption(chain)[2]).toBe(false);
    expect(itemOption(chain)[3]?.tone).toBeUndefined();
    expect(itemOption(chain, { stock })[3]?.tone).toBe("bad");
  });
});

describe("a row of the picker", () => {
  it("is the name and the karat, with the code, the group and the brand under it", () => {
    const o = itemOption(ring);
    expect(o[0]).toBe("i1");
    expect(o[1]).toBe("Ring · 21");
    expect(o[3]?.sub).toBe("000005 · Rings · Gold Era");
    expect(itemSubText(old)).toBe("000009 · Bars");
  });

  it("is found by code, name, nickname, group or brand", () => {
    const text = itemSearchText(ring).toLowerCase();
    for (const q of ["5", "000005", "ring", "khatem", "rings", "gold era"]) expect(text).toContain(q);
    expect(itemSearchText(old)).not.toContain("null");
  });
});

describe("the brand filter", () => {
  const options = [ring, chain, old].map((it) => itemOption(it));

  it("offers each brand the items carry, once, by name", () => {
    expect(brandsOf([ring, chain, old, { ...ring, id: "i4" }])).toEqual([{ id: "b2", name: "Aya" }, { id: "b1", name: "Gold Era" }]);
    expect(brandsOf([old])).toEqual([]);
  });

  it("keeps the options of the chosen brand, and every option when none is chosen", () => {
    expect(inBrand(options, "").length).toBe(3);
    expect(inBrand(options, "b1").map((o) => o[0])).toEqual(["i1"]);
    expect(inBrand(options, "b2").map((o) => o[0])).toEqual(["i2"]);
  });

  it("keeps the picked option even when it is of another brand, so the box can still name it", () => {
    expect(inBrand(options, "b1", "i3").map((o) => o[0])).toEqual(["i1", "i3"]);
  });
});

describe("the desk picker on a buy, the few left, and the hand switch (owner, 2026-11-22)", () => {
  const stock = stockMapOf({ items: [{ itemId: "i1", count: 2 }, { itemId: "i2", count: 3 }, { itemId: "i3", count: 4 }] });

  it("a sale blocks an item without stock; a buy picks it and shows no colour", () => {
    expect(itemOption(chain, { stock: stockMapOf({ items: [{ itemId: "i1", count: 1 }] }), mode: "sell" })[2]).toBe(true);
    const buy = itemOption(chain, { stock: stockMapOf({ items: [{ itemId: "i1", count: 1 }] }), mode: "buy" });
    expect(buy[2]).toBe(false);
    expect(buy[3]?.tone).toBeUndefined();
  });

  // Display changed by the owner on 2026-11-29 (no tinted rows): the stock is a count at the row's end, amber when 1 to 3.
  it("shows the stock as a count, amber only when 1 to 3 are left, and «none» when it cannot be sold", () => {
    const o = { stock, count: (n: number) => `${n} in stock`, none: "None" };
    expect(itemOption(ring, o)[3]).toMatchObject({ badge: "2 in stock", badgeTone: "warn" });
    expect(itemOption(chain, o)[3]).toMatchObject({ badge: "3 in stock", badgeTone: "warn" });
    expect(itemOption(old, o)[3]?.badge).toBe("4 in stock");
    expect(itemOption(old, o)[3]?.badgeTone).toBe("good");
    // More than 3 shows only "in stock", no number (owner, 2026-12-02)
    expect(itemOption(old, { ...o, inStock: "In stock" })[3]).toMatchObject({ badge: "In stock" });
    expect(itemOption(ring, { ...o, inStock: "In stock" })[3]).toMatchObject({ badge: "2 in stock", badgeTone: "warn" });
    expect(itemOption({ ...ring, id: "none" }, o)[3]).toMatchObject({ badge: "None", badgeTone: "bad" });
    expect(itemOption(ring)[3]?.badge).toBeUndefined(); // no stock map: nothing
    expect(itemOption(ring, { ...o, mode: "buy" })[3]?.badge).toBeUndefined(); // a buy shows no stock
  });

  it("an item with pieces but switched off by hand is red and cannot be picked on a sale, yet can on a buy", () => {
    const off = { ...ring, stockAvailable: false };
    expect(itemOption(off, { stock, mode: "sell" })[2]).toBe(true);
    expect(itemOption(off, { stock, mode: "sell" })[3]?.tone).toBe("bad");
    expect(itemOption(off, { stock, mode: "buy" })[2]).toBe(false);
    expect(itemOption(off, { stock, none: "None" })[3]?.badge).toBe("None");
    expect(itemOption({ ...ring, stockAvailable: true }, { stock })[3]?.tone).toBe("good");
  });
});

describe("the stock filter of the picker (owner, 2026-12-07)", () => {
  const options = [["a", "A", false, { tone: "good" as const }], ["b", "B", true, { tone: "bad" as const }], ["c", "C", false, {}]] as Parameters<typeof inStockPick>[0];
  const ids = (o: ReturnType<typeof inStockPick>) => o.map((x) => x[0]);
  it("all, only in stock, or only out of stock", () => {
    expect(ids(inStockPick(options, ""))).toEqual(["a", "b", "c"]);
    expect(ids(inStockPick(options, "in"))).toEqual(["a"]);
    expect(ids(inStockPick(options, "out"))).toEqual(["b"]);
  });
  it("keeps the picked option, so the box can still name it", () => {
    expect(ids(inStockPick(options, "in", "b"))).toEqual(["a", "b"]);
  });
});
