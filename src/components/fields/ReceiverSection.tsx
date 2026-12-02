"use client";
// The other receiver on a saved invoice or reservation (owner, 2026-12-01); nothing when the customer collects.
import { Kv, Ltr, Section } from "@/components/engine";
import { useT } from "@/lib/t";

export function ReceiverSection({ row }: { row: { receiverName?: string | null; receiverPhone?: string | null; receiverNationalId?: string | null } }) {
  const { L } = useT();
  if (!row.receiverName) return null;
  return (
    <Section title={L("مستلم آخر", "Another receiver")}>
      <Kv k={L("اسم المستلم", "Receiver's name")}>{row.receiverName}</Kv>
      {/* Since 2026-12-02 (owner) a National ID; a receiver saved before shows its phone. */}
      {row.receiverNationalId ? <Kv k={L("الرقم القومي للمستلم", "Receiver's National ID")}><Ltr>{row.receiverNationalId}</Ltr></Kv> : null}
      {row.receiverPhone ? <Kv k={L("تليفون المستلم", "Receiver's phone")}><Ltr>{row.receiverPhone}</Ltr></Kv> : null}
    </Section>
  );
}
