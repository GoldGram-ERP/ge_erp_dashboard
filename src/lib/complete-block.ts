// What keeps «كمّل الفاتورة» from being pressed on a protected draft (price protection): a pure rule, kept out of the component so it is tested alone.
import { piastresText } from "@/lib/format";
import type { Protection } from "@/components/ui/HmPriceProtection";

type L = (ar: string, en: string) => string;

export const priceExpiredText = (L: L) => L("السعر وقف آخر اليوم: احفظ المسودة تاني عشان يبدأ من جديد.", "The price stopped at day end: save the draft again to start it.");

/** Why Complete is refused (409 of the complete call, or the settlement shown now), in masri. */
export function completeBlock(pp: Protection | undefined, L: L, buy?: boolean): string {
  if (!pp || !pp.stage) return "";
  if (pp.stage === "sales") return L("لسه الدفع ماتأكدش: دوس «تأكيد الدفع» الأول.", "The payment is not confirmed yet: press “Payment confirmation” first.");
  if (pp.state === "expired") return priceExpiredText(L);
  // With the accountant's window (owner, 2026-12-13) the money is settled there, so nothing else blocks «كمّل الفاتورة».
  if (pp.confirmGate) return "";
  if (!pp.settlement) return L("احفظ الدفع المتوقع الأول.", "Save the planned payment first.");
  if (pp.settlement.outcome === "balance_due") return L(`باقي على العميل ${piastresText(pp.settlement.amountDuePiastres)} جنيه: حصّلهم الأول.`, `The customer still owes ${piastresText(pp.settlement.amountDuePiastres)}: collect it first.`);
  if (pp.settlement.outcome === "refund_due") return buy ? L(`لسه هندفع للعميل ${piastresText(pp.settlement.amountDuePiastres)} جنيه.`, `The shop still pays the customer ${piastresText(pp.settlement.amountDuePiastres)}.`) : L(`لازم نرجّع للعميل ${piastresText(pp.settlement.amountDuePiastres)} جنيه الأول.`, `Refund ${piastresText(pp.settlement.amountDuePiastres)} to the customer first.`);
  return "";
}
