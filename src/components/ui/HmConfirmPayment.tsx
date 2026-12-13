"use client";
// The «تأكيد الدفع» window (owner, 2026-12-08): the price now against the money paid. Not changed: confirm. Inside the limits: keep what was
// paid, or take the new price and type the payment to it. Up beyond them: type the payment to the new price. Down beyond them (owner, 2026-12-09):
// paid with no cash, confirm and the difference goes back from the branch safe; paid partly in cash, the cash box is edited down by the difference
// (every other way of paying stays), or, when the cash cannot cover it, goes to zero and the rest comes out of the branch safe.
import { useState } from "react";
import { Banner, Button, Icons, Sheet } from "@/components/hallmark";
import type { Tr } from "@/lib/t";
import { piastresInput, piastresText } from "@/lib/format";
import { confirmMessage, confirmTone, gramLines, messageKaratsOf, type ConfirmChoice, type ConfirmGate } from "@/lib/confirm-payment";
import { HmPayRows } from "@/components/ui/HmPayRows";
import { bankMethodChoices, blankDeskBank, payRows, type DeskBank } from "@/things/sales-desk-quote";
import { cashPaid, paymentErrors, sentBanks } from "@/things/sales-invoices-math";
import { payErrorTexts } from "@/things/payment-block";
import { plannedAgainst } from "@/things/sales-desk-rules";

export type ConfirmBody = { choice: ConfirmChoice; expectedTotalPiastres: number; cash?: number; bankPayments?: unknown[]; paymentMethods?: unknown[] };

type Props = {
  tr: Tr; gate: ConfirmGate; karats: string[]; onClose: () => void; onConfirm: (body: ConfirmBody) => void; busy: boolean;
  /** Said above the numbers: the price moved while the window was open, or why the server refused. */
  notice: string;
  /** The window's title; «تأكيد الدفع» when left out (the accountant's «كمّل الفاتورة» window names itself, owner 2026-12-13). */
  title?: string;
  cash: string; banks: DeskBank[]; accounts: [string, string][]; methodLabel: (method: string) => string; noCash: boolean; payByVisa: boolean;
};

export function HmConfirmPayment({ tr, gate, karats, onClose, onConfirm, busy, notice, title, cash: savedCash, banks: savedBanks, accounts, methodLabel, noCash, payByVisa }: Props) {
  const { L } = tr;
  const total = gate.totalPiastres, difference = Math.abs(total - gate.paidPiastres);
  const messageKarats = messageKaratsOf(karats);   // the sentence quotes karat 21; the two cards below name the karats of the items
  // Down beyond the limits with cash in the payment: the cash box is edited down ("edit") or goes to zero ("zero").
  const cashCase = gate.case === "shopOwes" && gate.cashPiastres > 0 ? (gate.cashPiastres >= difference ? "edit" : "zero") : null;
  const [taking, setTaking] = useState(false);   // inside the limits: the new price was chosen
  const [cash, setCash] = useState(cashCase === "edit" ? piastresInput(gate.cashPiastres - difference) : cashCase === "zero" ? "0" : savedCash);
  const [banks, setBanks] = useState<DeskBank[]>(savedBanks);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [wrong, setWrong] = useState("");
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
  // The cash edited down by exactly the difference: the other rows are the saved ones, the server takes them from the draft.
  const sendCash = () => {
    if (paid !== total) { setWrong(L(`المدفوع ${piastresText(paid)} ولازم يبقى ${piastresText(total)} بالظبط: الكاش بس هو اللي بيتغير.`, `Paid ${piastresText(paid)}; it must be exactly ${piastresText(total)}: only the cash changes.`)); return; }
    setWrong("");
    onConfirm({ choice: "newPrice", expectedTotalPiastres: total, cash: cashPaid(cash) });
  };
  const sendZero = () => onConfirm({ choice: "refund", expectedTotalPiastres: total, cash: 0 });
  const confirmButton = (id: string, label: string, run: () => void, soft?: boolean) => <Button id={id} variant={soft ? "soft" : "primary"} pending={busy} disabled={busy} onClick={run}>{label}</Button>;

  return (
    <Sheet open onOpenChange={(open) => { if (!open && !busy) onClose(); }} title={title ?? L("تأكيد الدفع", "Payment confirmation")}
      footer={<>
        <Button variant="quiet" disabled={busy} onClick={gate.case === "within" && taking ? () => { setTaking(false); setCash(savedCash); setBanks(savedBanks); setErrors({}); setWrong(""); } : onClose}>{L("رجوع", "Back")}</Button>
        {gate.case === "same" && confirmButton("cp-confirm", L("تأكيد", "Confirm"), () => send("asPaid"))}
        {editing && confirmButton("cp-confirm-new", L(`تأكيد الدفع بـ ${piastresText(total)}`, `Confirm at ${piastresText(total)}`), sendNew)}
        {cashCase === "edit" && confirmButton("cp-confirm-cash", L(`تأكيد الدفع بـ ${piastresText(total)}`, `Confirm at ${piastresText(total)}`), sendCash)}
        {cashCase === "zero" && confirmButton("cp-confirm-zero", L(`تأكيد، والعميل له ${piastresText(difference - gate.cashPiastres)}`, `Confirm; the customer has ${piastresText(difference - gate.cashPiastres)}`), sendZero)}
        {gate.case === "shopOwes" && !cashCase && confirmButton("cp-refund", L(`تأكيد، والعميل له ${piastresText(difference)}`, `Confirm; the customer gets ${piastresText(difference)}`), () => send("refund"))}
      </>}>
      <div className="grid gap-3" id="cp-body">
        {notice && <Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />} live>{notice}</Banner>}
        <Banner tone={confirmTone(gate)} icon={gate.case === "same" ? <Icons.Check aria-hidden /> : <Icons.Info aria-hidden />}>{confirmMessage(gate, L, messageKarats)}</Banner>
        {gate.case !== "same" && <div id="cp-prices" className="grid grid-cols-2 divide-x divide-line rounded-xl bg-fill">
          {/* Two sections, always both shown and told apart by a line (owner, 2026-12-13): the price that was paid, and the price now. */}
          <section id="cp-old" className="grid gap-2 p-3">
            <h4 className="m-0 text-body font-bold">{L("السعر القديم", "Paid price")}</h4>
            {gramLines(gate.paidPrice, karats, L).map((line) => <p key={line} className="m-0 font-semibold" dir="auto">{line}</p>)}
            <p className="m-0">{L("إجمالي اللي اتدفع", "Total paid")}: <b dir="ltr">{piastresText(gate.paidPiastres)}</b></p>
            {gate.case === "within" && !taking && confirmButton("cp-keep", L(`كمّل على اللي اتدفع (${piastresText(gate.paidPiastres)})`, `Keep what was paid (${piastresText(gate.paidPiastres)})`), () => send("asPaid"))}
          </section>
          <section id="cp-new-price" className="grid gap-2 p-3">
            <h4 className="m-0 text-body font-bold">{L("السعر الجديد", "New price")}</h4>
            {gramLines(gate.nowPrice, karats, L).map((line) => <p key={line} className="m-0 font-semibold" dir="auto">{line}</p>)}
            <p className="m-0">{L("الإجمالي الجديد", "New total")}: <b dir="ltr">{piastresText(total)}</b></p>
            <p className="m-0">{L("الفرق", "Difference")}: <b dir="ltr">{piastresText(difference)}</b></p>
            {gate.case === "within" && !taking && confirmButton("cp-new", L(`كمّل على السعر الجديد (${piastresText(total)})`, `Take the new price (${piastresText(total)})`), () => setTaking(true), true)}
          </section>
        </div>}
        {editing && <>
          <p className="meta">{L(`عدّل الدفع لحد ما يبقى ${piastresText(total)} بالظبط.`, `Type the payment until it is exactly ${piastresText(total)}.`)}</p>
          <HmPayRows idPrefix="cp-" tr={tr} cash={cash} onCash={(v) => { setCash(v); setErrors({}); setWrong(""); }} banks={banks} onBanks={(r) => { setBanks(r as DeskBank[]); setErrors({}); setWrong(""); }}
            accounts={accounts} methods={bankMethodChoices("sell")} methodLabel={methodLabel} blank={() => blankDeskBank("sell")} total={total} paid={paid} errors={errors} noCash={noCash && cash.trim() === ""} repeat />
        </>}
        {cashCase && <HmPayRows idPrefix="cp-" tr={tr} cash={cash} onCash={(v) => { setCash(v); setErrors({}); setWrong(""); }} banks={banks} onBanks={() => {}} accounts={accounts} methods={bankMethodChoices("sell")}
          methodLabel={methodLabel} blank={() => blankDeskBank("sell")} total={total} paid={paid} errors={errors} repeat banksLocked cashLocked={cashCase === "zero"} />}
        {wrong && <Banner tone="error" icon={<Icons.TriangleAlert aria-hidden />} live>{wrong}</Banner>}
      </div>
    </Sheet>
  );
}
