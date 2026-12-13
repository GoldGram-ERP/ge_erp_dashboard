"use client";
// The life of a delivery after its invoice (owner, 2026-12-13), the buttons on a row of the Deliveries tabs:
//   «تم التسليم لشركة الشحن»  (ship)     : from "ready to hand over" and from "sent back", to "with the shipping company"
//   «العميل استلم»            (received) : from "with the shipping company", to "received"
//   «شركة الشحن رجّعتها»      (returned) : from "with the shipping company", to "sent back"
// One question, one call; the backend keeps who and when. Its clicks and keys, the dialog's too, stay inside it: the row would open the delivery.
import { useRef, useState, type SyntheticEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Icon, toast, useConfirm } from "@/components/engine";
import { Button } from "@/components/ui";
import { api, ApiFailure, keepsKey, newSaveKey } from "@/lib/api";
import { code6 } from "@/lib/code6";
import type { Row } from "@/lib/engine-types";
import type { Tr } from "@/lib/t";

export type ShippingStep = "ship" | "received" | "returned";

export function ShippingButton({ row, tr, step }: { row: Row; tr: Tr; step: ShippingStep }) {
  const { L } = tr;
  const [ask, dialog] = useConfirm();
  const [busy, setBusy] = useState(false);
  const saveKey = useRef(newSaveKey());
  const qc = useQueryClient();
  const stop = (e: SyntheticEvent) => e.stopPropagation();
  const code = code6(row.reservationNumber);

  const words = {
    ship: {
      button: L("تم التسليم لشركة الشحن", "Handed to the shipping company"),
      title: L("تسليم لشركة الشحن", "Hand over to the shipping company"),
      text: L(`تم تسليم التوصيل رقم ${code} لشركة الشحن؟`, `Mark delivery number ${code} as handed to the shipping company?`),
      done: L(`التوصيل رقم ${code} عند شركة الشحن`, `Delivery number ${code} is with the shipping company`),
      icon: "check",
    },
    received: {
      button: L("العميل استلم", "The customer received it"),
      title: L("استلام العميل", "The customer received it"),
      text: L(`العميل ${row.customerName} استلم التوصيل رقم ${code}؟`, `Did ${row.customerName} receive delivery number ${code}?`),
      done: L(`العميل استلم التوصيل رقم ${code}`, `The customer received delivery number ${code}`),
      icon: "check",
    },
    returned: {
      button: L("شركة الشحن رجّعتها", "The shipping company sent it back"),
      title: L("رجوع من شركة الشحن", "Sent back by the shipping company"),
      text: L(`شركة الشحن رجّعت التوصيل رقم ${code}؟`, `Did the shipping company send delivery number ${code} back?`),
      done: L(`التوصيل رقم ${code} رجع من شركة الشحن`, `Delivery number ${code} was sent back by the shipping company`),
      icon: "back",
    },
  }[step];

  async function run() {
    if (busy) return;
    if (!(await ask({ title: words.title, text: words.text, ok: words.button }))) return;
    setBusy(true);
    try {
      await api(`/reservations/${row.id}/${step}`, { method: "POST", saveKey: saveKey.current });
      saveKey.current = newSaveKey();
      toast(words.done);
    } catch (err) {
      if (!keepsKey(err)) saveKey.current = newSaveKey();
      toast(err instanceof ApiFailure ? tr.errorText(err.error) : L("حدث خطأ. حاول مرة أخرى.", "Something went wrong. Try again."), { error: true });
    } finally {
      setBusy(false);
      void qc.invalidateQueries({ queryKey: ["thing", "deliveries"] });
    }
  }

  return (
    <span onClick={stop} onPointerDown={stop} onKeyDown={stop}>
      <Button size="sm" variant={step === "returned" ? undefined : "primary"} data-shipping={step} data-code={code} aria-busy={busy} disabled={busy} onClick={() => void run()}>
        <Icon name={words.icon} size={14} />{words.button}
      </Button>
      {dialog}
    </span>
  );
}
