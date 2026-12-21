import { describe, expect, it } from "vitest";
import { categoriesOf, sortBoardItems, differencesFromBest, winnerOf, filterItems, isFiltering, noFilter, weightBounds, clampCount, compareCandidates, differenceOf, entriesOf, netOf, rowOf, times, toggleId, totalsOf, winner, stockStateOf, canDraft, type BoardBrand, type BoardItem } from "./price-board-rules";

const item = (id: string, karat: string, weightMg: number, extra: Partial<BoardItem> = {}): BoardItem => ({
  id, itemCode: 1, itemName: id, nickname: null, karat, weightMg, categoryId: "c1", categoryName: "Ingots", isCoin: false, workmanshipPerGram: 0, cashbackPerGram: 0,
  goldValue: 100, workmanship: 10, cashback: 4, total: 110, buyTotal: 94, stockCount: 1, stockAvailable: true, sellable: true, ...extra,
});

describe("what a card says about stock", () => {
  it("names the pieces left only at 1 to 3", () => {
    expect(stockStateOf({ sellable: true, stockCount: 1 })).toEqual({ kind: "low", left: 1 });
    expect(stockStateOf({ sellable: true, stockCount: 3 })).toEqual({ kind: "low", left: 3 });
    expect(stockStateOf({ sellable: true, stockCount: 4 })).toEqual({ kind: "in" });
  });
  it("is out when the item cannot be sold, whatever its count", () => {
    expect(stockStateOf({ sellable: false, stockCount: 0 })).toEqual({ kind: "out" });
    expect(stockStateOf({ sellable: false, stockCount: 2 })).toEqual({ kind: "out" });   // switched off by hand
  });
});
const brands: BoardBrand[] = [
  { id: "b1", name: "Gold Era", items: [item("a", "21", 4000), item("a2", "21", 8000)] },
  { id: "b2", name: "BTC", items: [item("b", "21", 4000), item("c", "24", 4000), item("d", "21", 8000)] },
  { id: "b3", name: "SAM", items: [item("e", "21", 4000), item("f", "21", 4001)] },
];
const all = entriesOf(brands);
const first = (id: string) => all.find((e) => e.id === id);

describe("the second item of the comparison", () => {
  it("is of another brand, with the same karat and the same weight", () => {
    expect(compareCandidates(all, first("a")).map((e) => e.id)).toEqual(["b", "e"]);
    expect(compareCandidates(all, first("a2")).map((e) => e.id)).toEqual(["d"]);
  });
  it("never offers an item of the first one's own brand, nor another karat or weight", () => {
    const ids = compareCandidates(all, first("b")).map((e) => e.id);
    expect(ids).toEqual(["a", "e"]);
    expect(ids).not.toContain("c");
    expect(ids).not.toContain("f");
  });
  it("offers nothing before the first item is chosen, nor when nothing matches", () => {
    expect(compareCandidates(all, undefined)).toEqual([]);
    expect(compareCandidates(all, first("c"))).toEqual([]);
  });
});

describe("the numbers of the table", () => {
  it("net is the total less the cashback, null without a price", () => {
    expect(netOf({ total: 110, cashback: 4 })).toBe(106);
    expect(netOf({ total: null, cashback: null })).toBeNull();
  });
  it("the difference is the second less the first", () => {
    expect(differenceOf(100, 90)).toBe(-10);
    expect(differenceOf(null, 90)).toBeNull();
  });
  it("the winner of a row is the lower price or the higher cashback, none on a tie", () => {
    expect(winner(100, 90, "lower")).toBe("b");
    expect(winner(100, 90, "higher")).toBe("a");
    expect(winner(5, 5, "lower")).toBeNull();
    expect(winner(null, 5, "lower")).toBeNull();
  });
});

describe("the pieces of one item", () => {
  it("multiplies a price by the count, and no price stays no price", () => {
    expect(times(110, 1)).toBe(110);
    expect(times(110, 3)).toBe(330);
    expect(times(null, 3)).toBeNull();
  });
  it("keeps the count between 1 and 99", () => {
    expect(clampCount(0)).toBe(1);
    expect(clampCount(-4)).toBe(1);
    expect(clampCount(5.9)).toBe(5);
    expect(clampCount(100)).toBe(99);
    expect(clampCount(Number.NaN)).toBe(1);
  });
});

describe("the selected cards", () => {
  it("selects a card at the end of the selection and frees it on the second click", () => {
    expect(toggleId([], "a")).toEqual(["a"]);
    expect(toggleId(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleId(["a", "b"], "a")).toEqual(["b"]);
  });
  const none = { total: null, workmanship: null, cashback: null, buyTotal: null };
  it("prices a row: one piece's price, and gold, workmanship, cashback and total for n pieces", () => {
    expect(rowOf({ total: 1_659_00, workmanship: 43, cashback: 28, buyTotal: 1_500_00 }, 3)).toEqual({ price: 1_659_00, goldValue: 4_975_71, workmanship: 129, cashback: 84, total: 4_977_00 });
    expect(rowOf(none, 3)).toEqual({ price: null, goldValue: null, workmanship: null, cashback: null, total: null });
  });
  it("adds the rows for the foot, and flags a row without a price", () => {
    const rows = [rowOf({ total: 100, workmanship: 10, cashback: 4, buyTotal: 90 }, 2), rowOf({ total: 50, workmanship: 5, cashback: 1, buyTotal: 41 }, 1)];
    expect(totalsOf(rows)).toEqual({ workmanship: 25, cashback: 9, total: 250, goldValue: 225, incomplete: false });
    expect(totalsOf([...rows, rowOf(none, 1)]).incomplete).toBe(true);
    expect(totalsOf([])).toEqual({ workmanship: 0, cashback: 0, total: 0, goldValue: 0, incomplete: false });
  });
  it("on a buy, uses the buy price, counts no workmanship, and takes the cashback out of the gold value", () => {
    const e = { total: 100, workmanship: 10, cashback: 4, buyTotal: 90 };
    expect(rowOf(e, 2, "buy")).toEqual({ price: 90, goldValue: 172, workmanship: 0, cashback: 8, total: 180 });
    const rows = [rowOf(e, 2, "buy"), rowOf({ total: 50, workmanship: 5, cashback: 1, buyTotal: 41 }, 1, "buy")];
    expect(totalsOf(rows)).toEqual({ workmanship: 0, cashback: 9, total: 221, goldValue: 212, incomplete: false });
  });
  it("flags a buy row without a buy price, though the sale is priced", () => {
    expect(totalsOf([rowOf({ total: 100, workmanship: 10, cashback: 4, buyTotal: null }, 1, "buy")]).incomplete).toBe(true);
  });
});

describe("a brand card's search and weight range", () => {
  const w = (name: string, mg: number, nickname: string | null = null) => ({ itemName: name, nickname, weightMg: mg });
  const items = [w("سبيكة ربع جرام", 250), w("Bar 7", 7_999), w("Bar 8", 8_000), w("Bar 10.5", 10_500, "Half bar"), w("Bar 12", 12_000), w("Bar 12.001", 12_001)];
  const names = (f: Partial<typeof noFilter>) => filterItems(items, { ...noFilter, ...f }).map((i) => i.itemName);

  it("keeps both ends and everything between, fractions included: 8 to 12", () => {
    expect(names({ from: "8", to: "12" })).toEqual(["Bar 8", "Bar 10.5", "Bar 12"]);
  });
  it("counts fractions of a gram: 0.25 to 0.5", () => {
    expect(names({ from: "0.25", to: "0.5" })).toEqual(["سبيكة ربع جرام"]);
    expect(names({ from: "0.251", to: "0.5" })).toEqual([]);
  });
  it("works with only a from or only a to", () => {
    expect(names({ from: "12" })).toEqual(["Bar 12", "Bar 12.001"]);
    expect(names({ to: "0.25" })).toEqual(["سبيكة ربع جرام"]);
  });
  it("reads Arabic digits and the Arabic decimal mark", () => {
    expect(names({ from: "٨", to: "١٠٫٥" })).toEqual(["Bar 8", "Bar 10.5"]);
  });
  it("shows nothing and flags the range when from is more than to", () => {
    expect(weightBounds({ from: "12", to: "8" }).invalid).toBe(true);
    expect(names({ from: "12", to: "8" })).toEqual([]);
  });
  it("ignores a bound that is empty or not a weight", () => {
    expect(names({ from: "abc", to: "" }).length).toBe(items.length);
    expect(weightBounds({ from: " ", to: "x" })).toEqual({ from: undefined, to: undefined, invalid: false });
  });
  it("searches the name and the nickname, in any letter case, and combines with the weight", () => {
    expect(names({ q: "bar 1" })).toEqual(["Bar 10.5", "Bar 12", "Bar 12.001"]);
    expect(names({ q: "HALF" })).toEqual(["Bar 10.5"]);
    expect(names({ q: "ربع" })).toEqual(["سبيكة ربع جرام"]);
    expect(names({ q: "bar", from: "8", to: "10.5" })).toEqual(["Bar 8", "Bar 10.5"]);
  });
  it("knows when a card is being filtered", () => {
    expect(isFiltering(noFilter)).toBe(false);
    expect(isFiltering({ ...noFilter, from: "1" })).toBe(true);
    expect(isFiltering({ ...noFilter, q: "  " })).toBe(false);
    expect(isFiltering({ ...noFilter, stock: "in" })).toBe(true);
    expect(isFiltering({ ...noFilter, stock: "out" })).toBe(true);
    expect(isFiltering({ ...noFilter, category: "c1" })).toBe(true);
  });
});

// The stock switch of a brand card (owner, 2026-11-25): all, only the green cards (sellable now), only the red ones.
describe("a brand card's stock switch", () => {
  const s = (name: string, sellable: boolean, mg = 1_000) => ({ itemName: name, nickname: null, weightMg: mg, sellable });
  const items = [s("Green 1", true, 1_000), s("Red 1", false, 1_000), s("Green 2", true, 5_000), s("Red 2", false, 5_000)];
  const names = (f: Partial<typeof noFilter>) => filterItems(items, { ...noFilter, ...f }).map((i) => i.itemName);

  it("starts on all: nothing is hidden", () => {
    expect(noFilter.stock).toBe("all");
    expect(names({})).toEqual(["Green 1", "Red 1", "Green 2", "Red 2"]);
  });
  it("in shows only the items that can be sold now, out only the ones that cannot", () => {
    expect(names({ stock: "in" })).toEqual(["Green 1", "Green 2"]);
    expect(names({ stock: "out" })).toEqual(["Red 1", "Red 2"]);
  });
  it("combines with the name and the weight range", () => {
    expect(names({ stock: "in", q: "2" })).toEqual(["Green 2"]);
    expect(names({ stock: "out", from: "2" })).toEqual(["Red 2"]);
    expect(names({ stock: "in", from: "1", to: "1" })).toEqual(["Green 1"]);
    expect(names({ stock: "out", q: "green" })).toEqual([]);
  });
  it("an invalid weight range still shows nothing, whatever the switch", () => {
    expect(names({ stock: "in", from: "9", to: "1" })).toEqual([]);
  });
  it("an item with no stock fact counts as not sellable", () => {
    const bare = [{ itemName: "Bare", nickname: null, weightMg: 1 }];
    expect(filterItems(bare, { ...noFilter, stock: "out" }).length).toBe(1);
    expect(filterItems(bare, { ...noFilter, stock: "in" }).length).toBe(0);
  });
  it("the reset (noFilter) brings every item back", () => {
    expect(isFiltering(noFilter)).toBe(false);
    expect(filterItems(items, noFilter).length).toBe(items.length);
  });
});

// «اعمل مسودة بالسعر ده» (owner, 2026-12-03): selling needs stock for every pick; buying needs none.
describe("canDraft", () => {
  const stock = (sellable: boolean, stockCount: number) => ({ sellable, stockCount });
  it("selling: every picked item in stock for its count", () => {
    expect(canDraft("sell", [{ item: stock(true, 3), count: 2 }, { item: stock(true, 1), count: 1 }])).toBe(true);
    expect(canDraft("sell", [{ item: stock(true, 3), count: 2 }, { item: stock(false, 0), count: 1 }])).toBe(false);
    expect(canDraft("sell", [{ item: stock(true, 1), count: 2 }])).toBe(false);
    expect(canDraft("sell", [])).toBe(true);
  });
  it("buying from the customer: no stock asked", () => {
    expect(canDraft("buy", [{ item: stock(false, 0), count: 5 }])).toBe(true);
  });
});

describe("the category filter (owner, 2026-12-20)", () => {
  const items = [item("Bar 1", "24", 1000, { categoryId: "c1", categoryName: "Ingots" }), item("Coin 8", "21", 8000, { categoryId: "c2", categoryName: "Coins" }), item("Bar 5", "24", 5000, { categoryId: "c1", categoryName: "Ingots", sellable: false })];
  const names = (f: Partial<typeof noFilter>) => filterItems(items, { ...noFilter, ...f }).map((i) => i.itemName);
  it("no category shows every item; a category shows only its items", () => {
    expect(noFilter.category).toBe("");
    expect(names({})).toEqual(["Bar 1", "Coin 8", "Bar 5"]);
    expect(names({ category: "c1" })).toEqual(["Bar 1", "Bar 5"]);
    expect(names({ category: "c2" })).toEqual(["Coin 8"]);
    expect(names({ category: "nope" })).toEqual([]);
  });
  it("combines with the name, the weight and the stock", () => {
    expect(names({ category: "c1", q: "5" })).toEqual(["Bar 5"]);
    expect(names({ category: "c1", from: "2" })).toEqual(["Bar 5"]);
    expect(names({ category: "c1", stock: "in" })).toEqual(["Bar 1"]);
    expect(names({ category: "c2", stock: "out" })).toEqual([]);
  });
  it("the reset brings every item back", () => {
    expect(filterItems(items, { ...noFilter, category: "c2" }).length).toBe(1);
    expect(filterItems(items, noFilter).length).toBe(3);
  });
  it("lists each category of the board once, by name", () => {
    expect(categoriesOf(items)).toEqual([{ id: "c2", name: "Coins" }, { id: "c1", name: "Ingots" }]);
    expect(categoriesOf([])).toEqual([]);
  });
});

describe("the order of a card (owner, 2026-12-20)", () => {
  const coin = (id: string, mg: number) => item(id, "21", mg, { isCoin: true });
  const ingot = (id: string, mg: number) => item(id, "24", mg);
  const items = [ingot("Ingot 50", 50_000), coin("Coin 8", 8_000), ingot("Ingot 2.5", 2_500), coin("Coin 2", 2_000), ingot("Ingot 5", 5_000), coin("Coin 31", 31_100)];
  const names = (dir?: "asc" | "desc") => sortBoardItems(items, dir).map((i) => i.itemName);
  it("lightest first by default, the coins first, then every other item, each group by weight", () => {
    expect(names()).toEqual(["Coin 2", "Coin 8", "Coin 31", "Ingot 2.5", "Ingot 5", "Ingot 50"]);
    expect(names("asc")).toEqual(names());
  });
  it("reversed: the heaviest first inside each group, the coins still first", () => {
    expect(names("desc")).toEqual(["Coin 31", "Coin 8", "Coin 2", "Ingot 50", "Ingot 5", "Ingot 2.5"]);
  });
  it("a card without coins is just by weight; equal weights keep their incoming order; the input is not changed", () => {
    const same = [ingot("B", 1_000), ingot("A", 1_000), ingot("C", 500)];
    expect(sortBoardItems(same).map((i) => i.itemName)).toEqual(["C", "B", "A"]);
    expect(sortBoardItems(same, "desc").map((i) => i.itemName)).toEqual(["B", "A", "C"]);
    expect(same.map((i) => i.itemName)).toEqual(["B", "A", "C"]);
    expect(sortBoardItems([])).toEqual([]);
  });
  it("a fractional weight sorts exactly (milligrams)", () => {
    expect(sortBoardItems([ingot("b", 2_501), ingot("a", 2_500)]).map((i) => i.itemName)).toEqual(["a", "b"]);
  });
});

describe("the third item of the comparison (owner, 2026-12-21)", () => {
  it("is of a brand different from the first AND the second, with the same karat and weight", () => {
    // first a (Gold Era), second b (BTC): the third can only be e (SAM)
    expect(compareCandidates(all, first("a"), first("b")).map((e) => e.id)).toEqual(["e"]);
    expect(compareCandidates(all, first("a"), first("e")).map((e) => e.id)).toEqual(["b"]);
    expect(compareCandidates(all, first("b"), first("a")).map((e) => e.id)).toEqual(["e"]);
  });
  it("offers nothing when no third brand matches, nor before the first is chosen", () => {
    expect(compareCandidates(all, first("a2"), first("d"))).toEqual([]);   // a2 and d are the only 8 g ones
    expect(compareCandidates(all, undefined, first("b"))).toEqual([]);
  });
  it("with no second item given it is the second item's list, as before", () => {
    expect(compareCandidates(all, first("a"), undefined).map((e) => e.id)).toEqual(["b", "e"]);
    expect(compareCandidates(all, first("a")).map((e) => e.id)).toEqual(["b", "e"]);
  });
});

describe("the winner of two or three items", () => {
  it("is the index of the single best value; null on a tie for the best", () => {
    expect(winnerOf([100, 90, 120], "lower")).toBe(1);
    expect(winnerOf([100, 90, 120], "higher")).toBe(2);
    expect(winnerOf([90, 90, 120], "lower")).toBeNull();
    expect(winnerOf([100, 100, 100], "lower")).toBeNull();
  });
  it("ignores an item with no number, and says nothing when fewer than two have one", () => {
    expect(winnerOf([null, 90, 120], "lower")).toBe(1);
    expect(winnerOf([100, null, null], "lower")).toBeNull();
    expect(winnerOf([null, null, null], "lower")).toBeNull();
  });
  it("for two items it says what `winner` says", () => {
    for (const [x, y] of [[100, 90], [90, 100], [90, 90], [null, 90], [90, null], [null, null]] as [number | null, number | null][]) {
      for (const better of ["lower", "higher"] as const) {
        const w = winner(x, y, better);
        expect(winnerOf([x, y], better), `${x} ${y} ${better}`).toBe(w === "a" ? 0 : w === "b" ? 1 : null);
      }
    }
  });
});

describe("each item's difference against the best", () => {
  it("is zero for the best, positive for a dearer item (lower is better), negative for less cashback (higher is better)", () => {
    expect(differencesFromBest([100, 90, 120], "lower")).toEqual([10, 0, 30]);
    expect(differencesFromBest([10, 25, 20], "higher")).toEqual([-15, 0, -5]);
  });
  it("is null for an item with no number, and for all when fewer than two have one", () => {
    expect(differencesFromBest([100, null, 90], "lower")).toEqual([10, null, 0]);
    expect(differencesFromBest([100, null, null], "lower")).toEqual([null, null, null]);
  });
});
