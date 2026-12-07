// The price difference settled at Complete (owner, 2026-12-07), in words. Pure.
import { piastresText } from "@/lib/format";

type L = (ar: string, en: string) => string;

/** The record's line on an invoice that was completed with a difference: the invoice's total is at the held price, the money paid differs by it. null when none. */
export const differenceLine = (absorbedPiastres: unknown, L: L): string | null => {
  const n = Number(absorbedPiastres ?? 0);
  if (!n) return null;
  return n > 0
    ? L(`المحل تحمّل ${piastresText(n)} جنيه: العميل ماتحاسبش عليهم`, `The shop covered ${piastresText(n)} EGP: the customer was not charged it`)
    : L(`العميل دفع ${piastresText(-n)} جنيه زيادة: ماترجعوش`, `The customer paid ${piastresText(-n)} EGP extra: not refunded`);
};

/** A difference the shop or the customer carries at Complete (owner, 2026-12-07): within the allowed amount nobody pays it, and the person completing is told so.
 *  null when there is none, or when Complete is refused anyway. difference = total at the held price less the money moved. */
export function absorbedText(s: { outcome: string; differencePiastres: number; totalPiastres: number; receivedPiastres: number } | null | undefined, L: L, buy?: boolean): string | null {
  if (!s || s.outcome !== "absorbed" || !s.differencePiastres) return null;
  const diff = piastresText(Math.abs(s.differencePiastres)), total = piastresText(s.totalPiastres), paid = piastresText(s.receivedPiastres);
  const up = s.differencePiastres > 0;
  const head = L(`في فرق سعر ${diff} جنيه: الإجمالي بالسعر المثبّت ${total} والمدفوع ${paid}.`, `There is a price difference of ${diff} EGP: the total at the held price is ${total}, the money paid ${paid}.`);
  const tail = buy
    ? up ? L("العميل مش هياخد الفرق ده.", "The customer is not paid this difference.") : L("المحل دفع الفرق ده زيادة ومش هيسترده.", "The shop paid this difference extra and does not take it back.")
    : up ? L("العميل مش هيدفع الفرق ده، المحل بيتحمّله.", "The customer is NOT charged this difference; the shop covers it.") : L("العميل دفع الفرق ده زيادة ومش هيترد له، المحل بياخده.", "The customer paid this difference extra and it is NOT refunded; the shop keeps it.");
  return `${head} ${tail}`;
}
