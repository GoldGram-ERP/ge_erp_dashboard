// «تأكيد الدفع» of a draft paid in full at its save (owner, 2026-12-08): what the window says in each case. The numbers and the case are the
// server's (GET /sales-drafts/:id/price-protection, confirmGate); nothing is judged here.
import { piastresText } from "@/lib/format";
import { pricePerGram } from "@/things/item-math";

export type ConfirmCase = "same" | "within" | "customerOwes" | "shopOwes";
export type ConfirmChoice = "asPaid" | "newPrice" | "refund";
type GramPrice = { sell21: number; silverSell: number | null };
export type ConfirmGate = {
  totalPiastres: number; paidPiastres: number; cashPiastres: number; toleranceMorePiastres: number; toleranceLessPiastres: number; case: ConfirmCase;
  /** The gram prices behind what was paid and the total now; an older server sends neither. */
  paidPrice?: GramPrice; nowPrice?: GramPrice;
};
type L = (ar: string, en: string) => string;

/** Red when the price went up, green when it went down or stayed (owner, 2026-12-10). */
export const confirmTone = (gate: ConfirmGate): "ok" | "error" =>
  gate.case !== "same" && gate.totalPiastres > gate.paidPiastres ? "error" : "ok";

/** One line for each karat of the draft: ["عيار 21: 6,440"]; nothing when there is no price to say (an older server). */
export function gramLines(price: GramPrice | undefined, karats: string[], L: L): string[] {
  if (!price) return [];
  return karats.flatMap((karat) => {
    const p = pricePerGram({ sellPrice: price.sell21, silverSellPrice: price.silverSell }, karat);
    return p === null ? [] : [`${karat === "999" ? L("فضة", "silver") : L(`عيار ${karat}`, `${karat}K`)}: ${piastresText(Number(p))}`];
  });
}

// " (عيار 21: 6,440)", one part for each karat of the draft; nothing when there is no price to say.
function grams(price: GramPrice | undefined, karats: string[], L: L): string {
  const parts = gramLines(price, karats, L);
  return parts.length ? ` (${parts.join(" · ")})` : "";
}

/** The sentence of the payment window quotes the 21 karat price whatever karat the items are (owner, 2026-12-13); a draft of silver only quotes silver.
 *  The two cards under it name the karats of the items. */
export const messageKaratsOf = (karats: readonly string[]): string[] => (karats.length > 0 && karats.every((k) => k === "999") ? ["999"] : ["21"]);

export function confirmMessage(gate: ConfirmGate, L: L, karats: string[] = []): string {
  const total = piastresText(gate.totalPiastres), paid = piastresText(gate.paidPiastres), diff = piastresText(Math.abs(gate.totalPiastres - gate.paidPiastres));
  const was = grams(gate.paidPrice, karats, L), now = grams(gate.nowPrice, karats, L);
  if (gate.case === "same") return L(`السعر ما اتغيرش. هنكمّل على السعر ده: ${total} جنيه${now}.`, `The price did not change. We continue at this price: ${total}${now}.`);
  if (gate.case === "within")
    return L(`السعر اتغير بس الفرق جوه المسموح. العميل دفع ${paid} جنيه${was}، والإجمالي دلوقتي ${total} جنيه${now} (الفرق ${diff}). تكمّل على اللي اتدفع ولا على السعر الجديد؟`,
      `The price changed, within the allowed difference. The customer paid ${paid}${was}; the total is now ${total}${now} (difference ${diff}). Continue on what was paid, or on the new price?`);
  if (gate.case === "customerOwes")
    return L(`السعر زاد والفرق أكتر من المسموح. العميل دفع ${paid} جنيه${was} والإجمالي دلوقتي ${total} جنيه${now}: لازم يدفع ${diff} جنيه كمان.`,
      `The price went up by more than allowed. The customer paid ${paid}${was} and the total is now ${total}${now}: they must pay ${diff} more.`);
  const owed = gate.paidPiastres - gate.totalPiastres, cash = gate.cashPiastres ?? 0;
  // Paid partly in cash (owner, 2026-12-09): cash that covers the difference is edited down; cash that cannot cover it goes to zero and the rest comes out of the branch cash.
  if (cash > 0 && cash >= owed)
    return L(`السعر نزل والفرق أكتر من المسموح. العميل دفع ${paid} جنيه${was} والإجمالي دلوقتي ${total} جنيه${now}. رجّع للعميل ${diff} جنيه من الكاش اللي دفعه، وعدّل الكاش تحت.`,
      `The price went down by more than allowed. The customer paid ${paid}${was} and the total is now ${total}${now}. Give the customer ${diff} back from the cash they paid, and set the cash below.`);
  if (cash > 0) {
    const rest = piastresText(owed - cash);
    // this one says no totals, so the two gram prices are said on their own
    const moved = was && now ? L(` السعر كان${was} وبقى${now}.`, ` The price was${was} and is now${now}.`) : "";
    return L(`السعر نزل والفرق (${diff} جنيه) أكتر من الكاش اللي اتدفع (${piastresText(cash)} جنيه).${moved} الكاش هيبقى صفر: رجّعه للعميل في إيده. والباقي ${rest} جنيه بيتخصم من خزنة الفرع، والعميل له ${rest} جنيه.`,
      `The price went down by ${diff}, more than the cash paid (${piastresText(cash)}).${moved} The cash becomes zero: give it back in hand. The other ${rest} comes out of the branch safe, and the customer has ${rest}.`);
  }
  return L(`السعر نزل والفرق أكتر من المسموح. العميل دفع ${paid} جنيه${was} والإجمالي دلوقتي ${total} جنيه${now}. الفاتورة هتتعمل بـ ${total}، والعميل له ${diff} جنيه تترجعله كاش من خزنة الفرع.`,
    `The price went down by more than allowed. The customer paid ${paid}${was} and the total is now ${total}${now}. The invoice is made at ${total}, and the customer gets ${diff} back in cash from the branch safe.`);
}
