"use client";
// A button inside a table row that asks first, then acts: the click never opens the row's record, a second click while it runs does nothing, a refusal is said
// in a toast, and the lists named in `reloads` (ThingConfig ids) are read again.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useT } from "@/lib/t";
import { Button } from "@/components/ui";
import { toast, useConfirm } from "./ui";

type Props = {
  label: string; confirm: { title: string; text?: string; ok?: string; cancel?: string }; danger?: boolean;
  run: () => Promise<unknown>; done: string; reloads: string[]; name: string;
};

export function RowActionButton({ label, confirm: question, danger, run, done, reloads, name }: Props) {
  const tr = useT();
  const queries = useQueryClient();
  const [confirm, dialog] = useConfirm();
  const [busy, setBusy] = useState(false);

  async function press() {
    if (busy) return;
    setBusy(true);
    try {
      if (!(await confirm({ ...question, danger }))) return;
      await run();
      toast(done);
      for (const id of reloads) void queries.invalidateQueries({ queryKey: ["thing", id] });
    } catch (error) {
      toast(tr.errorText((error as { error?: { message: string } }).error ?? { message: "unexpected" }), { error: true });
    } finally { setBusy(false); }
  }

  // The row opens the record on a click: nothing here (the dialog included) reaches it.
  return (
    <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <Button size="sm" danger={danger} data-row-action={name} disabled={busy} onClick={() => void press()}>{label}</Button>
      {dialog}
    </span>
  );
}
