"use client";
// Item lines: an item and a count on each, with add and remove. The caller keeps the lines and their errors (`line<N>Item`, `line<N>Quantity`, `lines`).
import type { Row } from "@/lib/engine-types";
import type { Tr } from "@/lib/t";
import { Button, Input } from "@/components/ui";
import { FieldError } from "./FieldError";
import { ItemPicker } from "./ItemPicker";

export type ItemCountLine = { itemId: string; quantity: string };

export function ItemCountLines({ L, idPrefix, items, lines, errs, max, onChange }: {
  L: Tr["L"]; idPrefix: string; items: Row[]; lines: ItemCountLine[]; errs: Record<string, string>; max: number;
  /** The new lines, and which line was edited (none when a line was added or removed). */
  onChange: (lines: ItemCountLine[], edited?: number) => void;
}) {
  const err = (k: string) => errs[k] && <FieldError>{errs[k]}</FieldError>;
  const setLine = (i: number, patch: Partial<ItemCountLine>) => onChange(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)), i);
  return (
    <>
      <div className="field" data-k="lines">
        {lines.map((l, i) => (
          <div className="formgrid co-line" data-line={i} key={i}>
            <div className="field" data-k={`line${i}Item`} data-err={errs[`line${i}Item`] ? "" : undefined}><label htmlFor={`${idPrefix}-it${i}`}>{L(`الصنف ${i + 1}`, `Item ${i + 1}`)} *</label>
              <ItemPicker id={`${idPrefix}-it${i}`} name={`${idPrefix}-it${i}`} items={items} value={l.itemId} placeholder={L("اختر", "Choose")} onChange={(v) => setLine(i, { itemId: v })} />{err(`line${i}Item`)}</div>
            <div className="field" data-k={`line${i}Quantity`} data-err={errs[`line${i}Quantity`] ? "" : undefined}><label htmlFor={`${idPrefix}-q${i}`}>{L("العدد", "Count")} *</label>
              <Input id={`${idPrefix}-q${i}`} dir="ltr" inputMode="numeric" maxLength={3} autoComplete="off" value={l.quantity} onChange={(ev) => setLine(i, { quantity: ev.target.value })} />{err(`line${i}Quantity`)}</div>
            {lines.length > 1 && <div className="co-rm"><Button size="sm" danger aria-label={L(`حذف الصنف ${i + 1}`, `Remove item ${i + 1}`)} onClick={() => onChange(lines.filter((_, j) => j !== i))}>{L("حذف", "Remove")}</Button></div>}
          </div>
        ))}
        {err("lines")}
      </div>
      <Button size="sm" className="co-add" aria-disabled={lines.length >= max} onClick={() => { if (lines.length < max) onChange([...lines, { itemId: "", quantity: "1" }]); }}>{L("إضافة صنف", "Add an item")}</Button>
    </>
  );
}
