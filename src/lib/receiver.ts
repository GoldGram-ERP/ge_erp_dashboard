// Another receiver (owner, 2026-12-01): who collects the gold instead of the customer, on a sales invoice or a reservation. Since 2026-12-02
// (owner) the name and the National ID together, no phone. The rules of the form's switch; the backend keeps what is saved when a form says nothing.
import { latinNumber } from "@/lib/format";
import { isNationalId } from "@/lib/phone";
import type { Tr } from "@/lib/t";

export type ReceiverState = { on: boolean; name: string; nationalId: string };
export type ReceiverErrors = { name?: string; nationalId?: string };

/** The switch as a saved document starts it: on when it holds a receiver. A receiver saved before has a phone and no National ID: the box starts empty. */
export const receiverStateOf = (saved: { receiverName?: unknown; receiverNationalId?: unknown } | null | undefined): ReceiverState => ({
  on: Boolean(saved?.receiverName), name: String(saved?.receiverName ?? ""), nationalId: String(saved?.receiverNationalId ?? ""),
});

export function checkReceiver(tr: Pick<Tr, "t">, r: ReceiverState): ReceiverErrors {
  if (!r.on) return {};
  const fe = (key: string) => tr.t("common", `fieldErrors.${key}`);
  const name = r.name.trim(), nationalId = latinNumber(r.nationalId.trim());
  return {
    ...(name === "" ? { name: fe("required") } : name.length > 100 ? { name: fe("tooLong") } : {}),
    ...(nationalId === "" ? { nationalId: fe("required") } : isNationalId(nationalId) ? {} : { nationalId: fe("nationalId") }),
  };
}

/** What a save sends: the receiver when on; "none" when switched off on a document that had one; otherwise nothing. */
export const receiverBody = (r: ReceiverState, had: boolean): { hasReceiver?: boolean; receiverName?: string; receiverNationalId?: string } =>
  r.on ? { hasReceiver: true, receiverName: r.name.trim(), receiverNationalId: latinNumber(r.nationalId.trim()) } : had ? { hasReceiver: false } : {};
