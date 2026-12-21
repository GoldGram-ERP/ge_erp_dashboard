import { typedMilligrams } from "@/lib/format";
import { sortRows } from "@/lib/sort";
import { lowStockOf } from "@/lib/items";
// The Price board's pure rules (owner, 2026-11-22): what the comparison offers as the second item, and the numbers of its table.
// Money is whole piastres, weight whole milligrams, as the API sends them.
export type BoardItem = {
  id: string; itemCode: number; itemName: string; nickname: string | null; karat: string; weightMg: number;
  /** The item's category (owner, 2026-12-20): the board filters by it. */
  categoryId: string; categoryName: string;
  /** The item's category is a coin one (owner, 2026-12-20): the board lists coins first. */
  isCoin: boolean;
  workmanshipPerGram: number; cashbackPerGram: number;
  goldValue: number | null; workmanship: number | null; cashback: number | null; total: number | null;
  /** What the shop pays the customer for one piece: gold at the buy price + cashback. */
  buyTotal: number | null;
  stockCount: number; stockAvailable: boolean; sellable: boolean;
};
export type BoardBrand = { id: string; name: string; items: BoardItem[] };
export type BoardPrice = { date: string; sell21: number; buy21: number | null; sell24: number; buy24: number | null; silverSell: number | null; silverBuy: number | null };
export type Board = { price: BoardPrice | null; brands: BoardBrand[] };

export type Entry = BoardItem & { brandId: string; brandName: string };


/** What a card says about stock (owner, 2026-12-01): out when it cannot be sold now; low, with the pieces left, at 1 to 3; plain in stock above that. */
export type StockState = { kind: "in" } | { kind: "low"; left: number } | { kind: "out" };
export function stockStateOf(e: Pick<BoardItem, "sellable" | "stockCount">): StockState {
  if (!e.sellable) return { kind: "out" };
  const left = lowStockOf(e.stockCount);
  return left === null ? { kind: "in" } : { kind: "low", left };
}

/** Which prices the cards show (owner, 2026-12-01): a sale to the customer, or a buy from the customer. */
export type BoardSide = "sell" | "buy";

/** «اعمل مسودة بالسعر ده» shows only when the draft can be made (owner, 2026-12-03): selling, every picked item has stock for the count
 *  picked; buying from the customer needs no stock. */
export const canDraft = (side: BoardSide, picked: readonly { item: Pick<BoardItem, "sellable" | "stockCount">; count: number }[]): boolean =>
  side === "buy" || picked.every(({ item, count }) => item.sellable && item.stockCount >= count);

/** Every item of the board, each with its brand. */
export const entriesOf = (brands: readonly BoardBrand[]): Entry[] => brands.flatMap((b) => b.items.map((i) => ({ ...i, brandId: b.id, brandName: b.name })));

/** The second item of the comparison: of another brand, with the same karat and the same weight as the first. No first item: none.
 *  The third item (owner, 2026-12-21) is asked the same way with the second given too: `compareCandidates(all, a, b)` is of a brand different from both. */
export const compareCandidates = (all: readonly Entry[], first: Entry | undefined, ...others: (Entry | undefined)[]): Entry[] =>
  first ? all.filter((e) => e.brandId !== first.brandId && e.karat === first.karat && e.weightMg === first.weightMg && others.every((o) => !o || o.brandId !== e.brandId)) : [];

/** What the customer really pays: the total less the cashback. Null when there is no price. */
export const netOf = (e: Pick<BoardItem, "total" | "cashback">): number | null => (e.total === null || e.cashback === null ? null : e.total - e.cashback);

/** The second less the first: negative when the second is cheaper. Null when either is missing. */
export const differenceOf = (a: number | null, b: number | null): number | null => (a === null || b === null ? null : b - a);

/** Which side wins a row: "a", "b", or null for a tie or a missing number. `lower` is better for prices, higher for cashback. */
export function winner(a: number | null, b: number | null, better: "lower" | "higher"): "a" | "b" | null {
  if (a === null || b === null || a === b) return null;
  return (better === "lower" ? a < b : a > b) ? "a" : "b";
}

/** Which of two or three items wins a row (owner, 2026-12-21): the index of the single best value among the ones that have a number, or null for a tie for the best or
 *  when fewer than two items have a number. For two items it says what `winner` says. */
export function winnerOf(values: readonly (number | null)[], better: "lower" | "higher"): number | null {
  const priced = values.flatMap((v, i) => (v === null ? [] : [{ v, i }]));
  if (priced.length < 2) return null;
  const best = better === "lower" ? Math.min(...priced.map((p) => p.v)) : Math.max(...priced.map((p) => p.v));
  const at = priced.filter((p) => p.v === best);
  return at.length === 1 ? at[0].i : null;
}

/** Each item's difference against the best of the row (zero for the best): positive when it is dearer, negative when it has less cashback. Null for an item with no
 *  number, and for every item when fewer than two have one. */
export function differencesFromBest(values: readonly (number | null)[], better: "lower" | "higher"): (number | null)[] {
  const priced = values.flatMap((v) => (v === null ? [] : [v]));
  if (priced.length < 2) return values.map(() => null);
  const best = better === "lower" ? Math.min(...priced) : Math.max(...priced);
  return values.map((v) => (v === null ? null : v - best));
}

/** The pieces of one item on the board: 1 to 99. */
export const COUNT_MAX = 99;
export const clampCount = (n: number): number => (Number.isFinite(n) ? Math.min(COUNT_MAX, Math.max(1, Math.trunc(n))) : 1);

/** A price for n pieces; no price stays no price. */
export const times = (value: number | null, n: number): number | null => (value === null ? null : value * clampCount(n));

/** A card selected or freed: added at the end of the selection, or removed. */
export const toggleId = (ids: readonly string[], id: string): string[] => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

/** One row of the selected list for n pieces: the price of one piece, and gold value, workmanship, cashback and total for all n.
 *  A sale's price holds the workmanship; a buy's holds the cashback (paid on top of the gold) and no workmanship at all (owner, 2026-12-01). */
export type SelectedRow = { price: number | null; goldValue: number | null; workmanship: number | null; cashback: number | null; total: number | null };
export function rowOf(e: Pick<BoardItem, "total" | "workmanship" | "cashback" | "buyTotal">, n: number, side: BoardSide = "sell"): SelectedRow {
  const price = side === "sell" ? e.total : e.buyTotal;
  const fee = side === "sell" ? e.workmanship : e.cashback;
  return {
    price,
    goldValue: times(price === null || fee === null ? null : price - fee, n),   // never price + fee
    workmanship: side === "sell" ? times(e.workmanship, n) : 0,
    cashback: times(e.cashback, n),
    total: times(price, n),
  };
}

/** The foot of the selected list. `incomplete` when some row has no price (no gold price today): then the sums would be wrong and the screen shows a dash. */
export function totalsOf(rows: readonly SelectedRow[]): { workmanship: number; cashback: number; total: number; goldValue: number; incomplete: boolean } {
  const sum = (pick: (r: SelectedRow) => number | null) => rows.reduce((s, r) => s + (pick(r) ?? 0), 0);
  return {
    workmanship: sum((r) => r.workmanship), cashback: sum((r) => r.cashback), total: sum((r) => r.total),
    goldValue: sum((r) => r.goldValue),
    incomplete: rows.some((r) => r.total === null || r.workmanship === null || r.cashback === null),
  };
}

/** Which items of a brand card show by stock (owner, 2026-11-25): all of them, only the ones that can be sold now (the green cards), or only the ones that cannot (the red ones). */
export type StockFilter = "all" | "in" | "out";

/** What a brand card is narrowed by (owner, 2026-11-24): a name, a weight from / to in grams as typed, and (2026-11-25) the stock. */
/** `category` is a category id, "" for every category (owner, 2026-12-20). */
export type BrandFilter = { q: string; from: string; to: string; stock: StockFilter; category: string };
export const noFilter: BrandFilter = { q: "", from: "", to: "", stock: "all", category: "" };
export const isFiltering = (f: BrandFilter): boolean => f.q.trim() !== "" || f.from.trim() !== "" || f.to.trim() !== "" || f.stock !== "all" || f.category !== "";

/** The order of the items inside a brand's card (owner, 2026-12-20): by weight, the lightest first by default, or the heaviest first; the coins always come first (each group
 *  in that weight order), then every other item. Reversing flips the weight order only, never the coins-first grouping. Equal weights keep their incoming order. */
export type BoardOrder = "asc" | "desc";
export function sortBoardItems<T extends { weightMg: number; isCoin?: boolean }>(items: readonly T[], dir: BoardOrder = "asc"): T[] {
  const sorted = sortRows(items, (i) => i.weightMg, "number", dir);
  return [...sorted.filter((i) => i.isCoin === true), ...sorted.filter((i) => i.isCoin !== true)];
}

/** The categories the loaded items hold, each once, by name: the options of the category box. Nothing without items. */
export const categoriesOf = (items: readonly { categoryId: string; categoryName: string }[]): { id: string; name: string }[] =>
  [...new Map(items.map((i) => [i.categoryId, i.categoryName] as const)).entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));

/** The weight range in whole milligrams. A bound that is empty or not a weight (up to 3 decimals) is ignored; `invalid` when both are given and from is more than to. */
export function weightBounds(f: Pick<BrandFilter, "from" | "to">): { from?: number; to?: number; invalid: boolean } {
  const from = f.from.trim() === "" ? undefined : typedMilligrams(f.from);
  const to = f.to.trim() === "" ? undefined : typedMilligrams(f.to);
  return { from, to, invalid: from !== undefined && to !== undefined && from > to };
}

const plain = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** The items of a card that match its name box (the item's name or nickname, any letter case), its weight range (both ends included, fractions counted in milligrams) and its stock switch (in: sellable now; out: not). */
export function filterItems<T extends { itemName: string; nickname: string | null; weightMg: number; sellable?: boolean; categoryId?: string }>(items: readonly T[], f: BrandFilter): T[] {
  const q = plain(f.q);
  const { from, to, invalid } = weightBounds(f);
  if (invalid) return [];
  const stockOk = (i: T) => f.stock === "all" || (f.stock === "in") === (i.sellable === true);
  const categoryOk = (i: T) => f.category === "" || i.categoryId === f.category;
  return items.filter((i) => categoryOk(i) && (q === "" || plain(i.itemName).includes(q) || plain(i.nickname ?? "").includes(q)) && (from === undefined || i.weightMg >= from) && (to === undefined || i.weightMg <= to) && stockOk(i));
}
