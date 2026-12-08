"use client";
// The «تأكيد الدفع» window (owner, 2026-12-08): the price now against the money paid. Not changed: confirm. Inside the limits: keep what was
// paid, or take the new price and type the payment to it. Up beyond them: type the payment to the new price. Down beyond them: confirm, and
// the difference goes back to the customer from the branch safe.
import { useState } from "react";
import { Banner, Button, Icons, Sheet } from "@/components/hallmark";
import type { Tr } from "@/lib/t";
import { piastresText } from "@/lib/format";
import { confirmMessage, type ConfirmChoice, type ConfirmGate } from "@/lib/confirm-payment";
import { HmPayRows } from "@/components/ui/HmPayRows";
import { bankMethodChoices, blankDeskBank, payRows, type DeskBank } from "@/things/sales-desk-quote";
import { cashPaid, paymentErrors, sentBanks } from "@/things/sales-invoices-math";
import { payErrorTexts } from "@/things/payment-block";
import { plannedAgainst } from "@/things/sales-desk-rules";

export type ConfirmBody = { choice: ConfirmChoice; expectedTotalPiastres: number; cash?: number; bankPayments?: unknown[]; paymentMethods?: unknown[] };

type Props = {
  tr: Tr; gate: ConfirmGate; onClose: () => void; onConfirm: (body: ConfirmBody) => void; busy: boolean;
  /** Said above the numbers: the price moved while the window was open, or why the server refused. */
  notice: string;
  cash: string; banks: DeskBank[]; accounts: [string, string][]; methodLabel: (method: string) => string; noCash: boolean; payByVisa: boolean;
};

export function HmConfirmPayment({ tr, gate, onClose, onConfirm, busy, notice, cash: savedCash, banks: savedBanks, accounts, methodLabel, noCash, payByVisa }: Props) {
  const { L } = tr;
  const [taking, setTaking] = useState(false);   // inside the limits: the new price was chosen
  const [cash, setCash] = useState(savedCash);
  const [banks, setBanks] = useState<DeskBank[]>(savedBanks);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [wrong, setWrong] = useState("");
  const total = gate.totalPiastres, difference = Math.abs(total - gate.paidPiastres);
  const editing = gate.case === "customerOwes" || (gate.case === "within" && taking);
  const paid = plannedAgainst(total, cash, banks).planned;
  const send = (choice: ConfirmChoice) => onConfirm({ choice, expectedTotalPiastres: total });
  const sendNew = () => {
    const bad = payErrorTexts(tr, paymentErrors(cash, banks, "none", true));
    setErrors(bad);
    if (Object.keys(bad).length) return;
    // Visa is part of the price: it cannot be added or removed here.
    if (banks.some((b) => b.method === "visa") !== payByVisa) { setWrong(L("الفيزا بتغيّر السعر: ماينفعش تضيفها أو تشيلها هنا.", "Visa changes the price: it cannot be added or removed here.")); return; }
    if (paid !== total) { setWrong(L(`المدفوع ${piastresText(paid)} ولازم يبقى ${piastresText(total)} بالظبط.`, `Paid ${piastresText(paid)}; it must be exactly ${piastresText(total)}.`)); return; }
    setWrong("");
    onConfirm({ choice: "newPrice", expectedTotalPiastres: total, ...(cashPaid(cash) > 0 ? { cash: cashPaid(cash) } : {}), bankPayments: sentBanks(banks), paymentMethods: payRows(cash, banks) });
  };
  const confirmButton = (id: string, label: string, run: () => void, soft?: boolean) => <Button id={id} variant={soft ? "soft" : "primary"} pending={busy} disabled={busy} onClick={run}>{label}</Button>;

  return (
    <Sheet open onOpenChange={(open) => { if (!open && !busy) onClose(); }} title={L("تأكيد الدفع", "Payment confirmation")}
      footer={<>
        <Button variant="quiet" disabled={busy} onClick={gate.case === "within" && taking ? () => { setTaking(false); setCash(savedCash); setBanks(savedBanks); setErrors({}); setWrong(""); } : onClose}>{L("رجوع", "Back")}</Button>
        {gate.case === "same" && confirmButton("cp-confirm", L("تأكيد", "Confirm"), () => send("asPaid"))}
        {gate.case === "within" && !taking && <>
          {confirmButton("cp-keep", L(`كمّل على اللي اتدفع (${piastresText(gate.paidPiastres)})`, `Keep what was paid (${piastresText(gate.paidPiastres)})`), () => send("asPaid"))}
          {confirmButton("cp-new", L(`كمّل على السعر الجديد (${piastresText(total)})`, `Take the new price (${piastresText(total)})`), () => setTaking(true), true)}
        </>}
        {editing && confirmButton("cp-confirm-new", L(`تأكيد الدفع بـ ${piastresText(total)}`, `Confirm at ${piastresText(total)}`), sendNew)}
        {gate.case === "shopOwes" && confirmButton("cp-refund", L(`تأكيد، والعميل له ${piastresText(difference)}`, `Confirm; the customer gets ${piastresText(difference)}`), () => send("refund"))}
      </>}>
      <div className="grid gap-3" id="cp-body">
        {notice && <Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />} live>{notice}</Banner>}
        <Banner tone={gate.case === "same" ? "ok" : gate.case === "within" ? "info" : "warn"} icon={gate.case === "same" ? <Icons.Check aria-hidden /> : <Icons.Info aria-hidden />}>{confirmMessage(gate, L)}</Banner>
        {editing && <>
          <p className="meta">{L(`عدّل الدفع لحد ما يبقى ${piastresText(total)} بالظبط.`, `Type the payment until it is exactly ${piastresText(total)}.`)}</p>
          <HmPayRows idPrefix="cp-" tr={tr} cash={cash} onCash={(v) => { setCash(v); setErrors({}); setWrong(""); }} banks={banks} onBanks={(r) => { setBanks(r as DeskBank[]); setErrors({}); setWrong(""); }}
            accounts={accounts} methods={bankMethodChoices("sell")} methodLabel={methodLabel} blank={() => blankDeskBank("sell")} total={total} paid={paid} errors={errors} noCash={noCash && cash.trim() === ""} repeat />
          {wrong && <Banner tone="error" icon={<Icons.TriangleAlert aria-hidden />} live>{wrong}</Banner>}
        </>}
      </div>
    </Sheet>
  );
}
