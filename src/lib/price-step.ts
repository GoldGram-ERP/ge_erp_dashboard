// Price helpers for the Gold prices form. Money is whole piastres (integers); a fraction exists only as text, never a float.
import { piastresInput, typedPiastres } from "./format";

/** Typed amount +/- a step in piastres, as typed text with two decimals ("4050.00" + 500 -> "4055.00"). Empty counts as 0; never below 0; unreadable text stays as it is. */
export function stepAmount(typed: unknown, deltaPiastres: number): string {
  const text = String(typed ?? "").trim();
  const p = text === "" ? 0 : typedPiastres(text);
  if (p === undefined) return text;
  return piastresInput(Math.max(0, p + deltaPiastres));
}

/** The fields a new price set starts with: the last saved set's values, only for fields still empty (a person who already typed keeps what they typed). */
export function prefillFromLatest(latest: Record<string, unknown> | null | undefined, current: Record<string, unknown>, names: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  if (!latest) return out;
  for (const n of names) {
    const v = latest[n];
    if (v === null || v === undefined || v === "" || String(current[n] ?? "").trim() !== "") continue;
    out[n] = piastresInput(v);
  }
  return out;
}

/** The buy price from the sell price and the difference (owner, 2026-12-21): sell less difference, in whole piastres. Undefined when either is missing, or the difference is
 *  below zero or not under the sell price (the buy price would be zero or less). A difference of zero is allowed: the buy price is then the sell price. */
export function buyFromDifference(sell: number | undefined, difference: number | undefined): number | undefined {
  if (sell === undefined || difference === undefined || difference < 0 || difference >= sell) return undefined;
  return sell - difference;
}

/** The difference of a saved set (sell less buy) as typed text, for a new set to start with; empty when either price is missing or the buy price is above the sell price. */
export function differenceText(sell: unknown, buy: unknown): string {
  if (sell === null || sell === undefined || buy === null || buy === undefined || sell === "" || buy === "") return "";
  const s = Number(sell), b = Number(buy);
  return Number.isFinite(s) && Number.isFinite(b) && b <= s ? piastresInput(s - b) : "";
}
