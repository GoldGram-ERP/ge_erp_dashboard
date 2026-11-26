"use client";
// The customer boxes (phone, name, national id) on the Hallmark kit. CustomerBoxes' rules (src/things/sales-form-parts.tsx) copied verbatim:
// the same fields, ids (f-<name>) and the phone used before filling an empty name on blur. Use inside a `.hallmark` root.
import type { Tr } from "@/lib/t";
import { Field, Input } from "@/components/hallmark";
import { customerFields, customerNameOf } from "@/things/sales-form-parts";

export function HmCustomerBoxes({ tr, v, set, errors = {}, disabled }: { tr: Tr; v: Record<string, string>; set: (k: string, val: string) => void; errors?: Record<string, string>; disabled?: boolean }) {
  const fill = async () => { if ((v.customerName ?? "").trim() !== "") return; const n = await customerNameOf(v.customerPhone ?? ""); if (n) set("customerName", n); };
  return (
    <div className="flex flex-wrap items-start gap-3" id="cust">
      {customerFields(tr, disabled).map((f) => {
        const ltr = f.name !== "customerName";
        return (
          <div key={f.name} className={ltr ? "w-48 max-w-full" : "w-64 max-w-full"} data-k={f.name} data-err={errors[f.name] ? "" : undefined}>
            <Field label={f.label} htmlFor={`f-${f.name}`} hint={f.help} error={errors[f.name]}>
              <Input id={`f-${f.name}`} name={f.name} value={v[f.name] ?? ""} maxLength={f.maxLength} disabled={disabled} autoComplete="off" aria-invalid={!!errors[f.name]}
                dir={ltr ? "ltr" : undefined} className={`w-full${ltr ? " text-end tabular-nums" : ""}`} onChange={(e) => set(f.name, e.target.value)} onBlur={f.name === "customerPhone" ? fill : undefined} />
            </Field>
          </div>
        );
      })}
    </div>
  );
}
