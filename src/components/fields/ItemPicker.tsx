"use client";
// The one dropdown every item is picked with (issue #34). It is the Select (popover, keyboard, search) with the item's rows:
// the name and karat, and under them the code, the group and the brand; the search always on, finding the code, name, nickname,
// group and brand; and a brand filter on top when the items carry two brands or more.
// Stock shows only where the caller passes a stock map (the Sales desk): an in stock / out of stock filter, and a coloured tag at the row's end (amber when 1 to 3 are left);
// an item without pieces in the branch is dimmed, says «مفيش» and cannot be picked. Every other page passes none, so every item can be picked and none is coloured.
import { useMemo, useState } from "react";
import type { Option, Row } from "@/lib/engine-types";
import { brandsOf, inBrand, inStockPick, itemOption, type StockMap, type StockPick } from "@/lib/items";
import { useT } from "@/lib/t";
import { Button } from "@/components/ui";
import { Select } from "./Select";

type Props = {
  id: string; name: string; value: string; onChange: (v: string) => void; onBlur?: () => void;
  items: Row[];
  /** Pieces in stock per item, for the Sales desk only. Left out: nothing is coloured or blocked. */
  stock?: StockMap;
  /** A buy picks any item, in stock or not (they stay red); a sale cannot pick a red one. Default: sell. */
  mode?: "sell" | "buy";
  /** The option's first line. Default: the name and the karat. */
  label?: (it: Row) => string;
  /** Options that stay offered whatever the list says (an item already on a draft that was switched off since). */
  extra?: Option[];
  placeholder?: string; disabled?: boolean; invalid?: boolean; labelledBy?: string; describedBy?: string; className?: string;
};

export function ItemPicker({ items, stock, mode, label, extra, ...select }: Props) {
  const { L } = useT();
  const [brand, setBrand] = useState("");
  const [inStock, setInStock] = useState<StockPick>("");
  // A buy and a reservation pick any item and show no stock, so they have no stock filter either.
  const byStock = stock !== undefined && mode !== "buy";
  const base = useMemo(
    () => items.map((it) => itemOption(it, { stock, label, mode, count: (n) => L(`${n} قطعة`, `${n} in stock`), inStock: L("متوفر", "In stock"), none: L("مفيش", "None") })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- L only changes with the language, which remounts the page
    [items, stock, label, mode],
  );
  const brands = useMemo(() => brandsOf(items), [items]);
  const all = useMemo(() => {
    const out = [...base];
    for (const e of extra ?? []) if (!out.some((o) => String(o[0]) === String(e[0]))) out.push(e);
    return out;
  }, [base, extra]);
  // a tab click keeps the typing in the search box
  const keepTyping = (e: React.MouseEvent) => e.preventDefault();
  const stockTabs: [StockPick, string][] = [["", L("الكل", "All")], ["in", L("متوفر", "In stock")], ["out", L("مفيش", "Out of stock")]];
  const header = brands.length >= 2 || byStock ? (
    <>
      {byStock && (
        <div className="sel-brands" role="group" aria-label={L("المخزون", "Stock")} onMouseDown={keepTyping}>
          {stockTabs.map(([value, text]) => (
            <Button size="sm" key={value || "all"} data-stock={value || "all"} variant={inStock === value ? "primary" : "quiet"} aria-pressed={inStock === value} onClick={() => setInStock(value)}>{text}</Button>
          ))}
        </div>
      )}
      {brands.length >= 2 && (
        <div className="sel-brands" role="group" aria-label={L("الماركة", "Brand")} onMouseDown={keepTyping}>
          <Button size="sm" variant={brand === "" ? "primary" : "quiet"} aria-pressed={brand === ""} onClick={() => setBrand("")}>{L("كل الماركات", "All brands")}</Button>
          {brands.map((b) => (
            <Button size="sm" key={b.id} variant={brand === b.id ? "primary" : "quiet"} aria-pressed={brand === b.id} onClick={() => setBrand(brand === b.id ? "" : b.id)}>{b.name}</Button>
          ))}
        </div>
      )}
    </>
  ) : undefined;
  return <Select {...select} options={inStockPick(inBrand(all, brand, select.value), byStock ? inStock : "", select.value)} searchable header={header} />;
}
