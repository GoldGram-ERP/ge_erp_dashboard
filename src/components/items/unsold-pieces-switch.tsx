"use client";
// Under the workmanship on an item edit (owner, 2026-12-02): once the value differs from the saved one, a note and a toggle (on by default)
// "update the unsold pieces too". On, every unsold piece of the item takes the new workmanship and today's price; sold pieces never change.
// It lives inside the form's FormProvider (an html field), and keeps its value as the form's "updateUnsoldPieces".
import { useController, useFormContext, useWatch } from "react-hook-form";
import { Toggle } from "@/components/ui";
import type { Tr } from "@/lib/t";

export function UnsoldPiecesSwitch({ tr }: { tr: Tr }) {
  const { L } = tr;
  const { formState } = useFormContext();
  const typed = useWatch({ name: "workmanshipValue" });
  const { field } = useController({ name: "updateUnsoldPieces", defaultValue: true });
  const saved = formState.defaultValues?.workmanshipValue;
  if (String(typed ?? "") === String(saved ?? "")) return null;
  const on = field.value !== false;
  return (
    <div className="note" id="unsold-pieces-note">
      <div className="example-title">{L("تغيير المصنعية", "Workmanship change")}</div>
      <p>{on
        ? L("كل القطع اللي لسه متباعتش من الصنف ده (في المخزون أو في تحويل أو محجوزة) هتاخد المصنعية الجديدة، وسعرها هيتحسب من جديد بسعر النهارده. القطع المباعة مش هتتغير.",
          "Every unsold piece of this item (in stock, in a transfer or held by a reservation) will take the new workmanship, and its price is recalculated at today's gold price. Sold pieces never change.")
        : L("القطع الموجودة هتفضل بالمصنعية القديمة. المصنعية الجديدة هتتطبق على القطع اللي تتكود بعد كده بس.",
          "Existing pieces keep their old workmanship. The new workmanship applies only to pieces coded from now on.")}</p>
      <Toggle id="f-updateUnsoldPieces" checked={on} onChange={(v) => field.onChange(v)}>
        {L("حدّث مصنعية كل القطع اللي متباعتش", "Update the workmanship of all unsold pieces")}
      </Toggle>
    </div>
  );
}
