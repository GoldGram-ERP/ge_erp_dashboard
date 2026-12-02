"use client";
// «مستلم آخر» (owner, 2026-12-01): a switch on a sales invoice and a reservation for someone who collects the gold instead of the customer;
// on, it asks for the name and (owner, 2026-12-02) the National ID, no longer the phone. Modelled on the gift fields (sales-gift.tsx). The rules are in lib/receiver.ts.
import { Field, Input, Switch } from "@/components/hallmark";
import { NATIONAL_ID_LENGTH } from "@/lib/phone";
import type { ReceiverErrors, ReceiverState } from "@/lib/receiver";
import { useT } from "@/lib/t";

export function HmReceiverFields({ value, onChange, errors, disabled }: { value: ReceiverState; onChange: (v: ReceiverState) => void; errors: ReceiverErrors; disabled?: boolean }) {
  const { L } = useT();
  return (
    <div id="receiver" className="grid gap-3" data-k="hasReceiver">
      <Switch id="f-hasReceiver" checked={value.on} onChange={(v) => onChange({ ...value, on: v })} disabled={disabled}
        label={L("مستلم آخر", "Another receiver")} hint={L("لو حد غير العميل هو اللي هيستلم الدهب.", "When someone else collects the gold instead of the customer.")} />
      {value.on && (
        <div className="flex flex-wrap items-start gap-3" id="receiverFields">
          <div data-k="receiverNationalId" data-err={errors.nationalId ? "" : undefined}>
            <Field label={`${L("الرقم القومي للمستلم", "Receiver's National ID")} *`} htmlFor="f-receiverNationalId" hint={L("14 رقماً بالضبط.", "Exactly 14 digits.")} error={errors.nationalId}>
              <Input id="f-receiverNationalId" name="receiverNationalId" dir="ltr" inputMode="numeric" maxLength={NATIONAL_ID_LENGTH} autoComplete="off" value={value.nationalId} disabled={disabled} aria-invalid={!!errors.nationalId} className="!w-48 text-end tabular-nums" onChange={(e) => onChange({ ...value, nationalId: e.target.value })} />
            </Field>
          </div>
          <div data-k="receiverName" data-err={errors.name ? "" : undefined}>
            <Field label={`${L("اسم المستلم", "Receiver's name")} *`} htmlFor="f-receiverName" error={errors.name}>
              <Input id="f-receiverName" name="receiverName" maxLength={100} autoComplete="off" value={value.name} disabled={disabled} aria-invalid={!!errors.name} className="!w-56" onChange={(e) => onChange({ ...value, name: e.target.value })} />
            </Field>
          </div>
        </div>
      )}
    </div>
  );
}
