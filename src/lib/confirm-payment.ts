// «تأكيد الدفع» of a draft paid in full at its save (owner, 2026-12-08): what the window says in each case. The numbers and the case are the
// server's (GET /sales-drafts/:id/price-protection, confirmGate); nothing is judged here.
import { piastresText } from "@/lib/format";

export type ConfirmCase = "same" | "within" | "customerOwes" | "shopOwes";
export type ConfirmChoice = "asPaid" | "newPrice" | "refund";
export type ConfirmGate = { totalPiastres: number; paidPiastres: number; toleranceMorePiastres: number; toleranceLessPiastres: number; case: ConfirmCase };
type L = (ar: string, en: string) => string;

export function confirmMessage(gate: ConfirmGate, L: L): string {
  const total = piastresText(gate.totalPiastres), paid = piastresText(gate.paidPiastres), diff = piastresText(Math.abs(gate.totalPiastres - gate.paidPiastres));
  if (gate.case === "same") return L(`السعر ما اتغيرش. هنكمّل على السعر ده: ${total} جنيه.`, `The price did not change. We continue at this price: ${total}.`);
  if (gate.case === "within")
    return L(`السعر اتغير بس الفرق جوه المسموح. العميل دفع ${paid} جنيه، والإجمالي دلوقتي ${total} جنيه (الفرق ${diff}). تكمّل على اللي اتدفع ولا على السعر الجديد؟`,
      `The price changed, within the allowed difference. The customer paid ${paid}; the total is now ${total} (difference ${diff}). Continue on what was paid, or on the new price?`);
  if (gate.case === "customerOwes")
    return L(`السعر زاد والفرق أكتر من المسموح. العميل دفع ${paid} جنيه والإجمالي دلوقتي ${total} جنيه: لازم يدفع ${diff} جنيه كمان.`,
      `The price went up by more than allowed. The customer paid ${paid} and the total is now ${total}: they must pay ${diff} more.`);
  return L(`السعر نزل والفرق أكتر من المسموح. العميل دفع ${paid} جنيه والإجمالي دلوقتي ${total} جنيه. الفاتورة هتتعمل بـ ${total}، والعميل له ${diff} جنيه تترجعله كاش من خزنة الفرع.`,
    `The price went down by more than allowed. The customer paid ${paid} and the total is now ${total}. The invoice is made at ${total}, and the customer gets ${diff} back in cash from the branch safe.`);
}
