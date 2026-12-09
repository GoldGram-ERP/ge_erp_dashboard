// The colour of «المتبقي للدفع» on a selling draft with price protection (owner, 2026-12-09), from the two allowed differences in the settings:
// «paid less» (the customer may still owe up to it) and «paid more» (the customer may have paid over by up to it).
//  yellow: nothing left, or the difference is inside the allowance (either way)
//  red:    the customer still has to pay more than allowed
//  green:  the customer has paid over by more than allowed (they have money to get back)
export type RemainingTone = "yellow" | "red" | "green";

export function remainingTone(left: number, paidLess: number, paidMore: number): RemainingTone {
  if (left > paidLess) return "red";
  if (-left > paidMore) return "green";
  return "yellow";
}
