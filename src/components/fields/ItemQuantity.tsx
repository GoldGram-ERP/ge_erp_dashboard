// "name × count": the × between the item and how many, in both languages. The name and the count are each isolated, so a name with Latin letters in an Arabic
// line cannot pull the × or the number to the wrong side: it reads name, ×, count from the start of the line, right to left in Arabic.
import { Fragment } from "react";

export type ItemQuantityLine = { name: string; quantity: number };

export function ItemQuantity({ name, quantity }: ItemQuantityLine) {
  return <span><b><bdi>{name}</bdi></b> × <b><bdi dir="ltr">{quantity}</bdi></b></span>;
}

/** Several of them on one line, for a table cell. */
export function ItemQuantities({ lines }: { lines: readonly ItemQuantityLine[] }) {
  return (
    <span>
      {lines.map((l, i) => <Fragment key={i}>{i > 0 && "، "}<bdi>{l.name}</bdi> × <bdi dir="ltr">{l.quantity}</bdi></Fragment>)}
    </span>
  );
}
