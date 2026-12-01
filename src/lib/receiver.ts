// Another receiver (owner, 2026-12-01): who collects the gold instead of the customer, on a sales invoice or a reservation. Name and phone
// together. The rules of the form's switch; the backend keeps what is saved when a form says nothing.
import { latinNumber } from "@/lib/format";
import { isPhone } from "@/lib/phone";
import type { Tr } from "@/lib/t";

export type ReceiverState = { on: boolean; name: string; phone: string };
export type ReceiverErrors = { name?: string; phone?: string };

/** The switch as a saved document starts it: on when it holds a receiver. */
export const receiverStateOf = (saved: { receiverName?: unknown; receiverPhone?: unknown } | null | undefined): ReceiverState => ({
  on: Boolean(saved?.receiverName), name: String(saved?.receiverName ?? ""), phone: String(saved?.receiverPhone ?? ""),
});

export function checkReceiver(tr: Pick<Tr, "t">, r: ReceiverState): ReceiverErrors {
  if (!r.on) return {};
  const fe = (key: string) => tr.t("common", `fieldErrors.${key}`);
  const name = r.name.trim(), phone = latinNumber(r.phone.trim());
  return {
    ...(name === "" ? { name: fe("required") } : name.length > 100 ? { name: fe("tooLong") } : {}),
    ...(phone === "" ? { phone: fe("required") } : isPhone(phone) ? {} : { phone: fe("phone") }),
  };
}

/** What a save sends: the receiver when on; "none" when switched off on a document that had one; otherwise nothing. */
export const receiverBody = (r: ReceiverState, had: boolean): { hasReceiver?: boolean; receiverName?: string; receiverPhone?: string } =>
  r.on ? { hasReceiver: true, receiverName: r.name.trim(), receiverPhone: latinNumber(r.phone.trim()) } : had ? { hasReceiver: false } : {};
