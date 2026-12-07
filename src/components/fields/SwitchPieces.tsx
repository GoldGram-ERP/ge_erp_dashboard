"use client";
// Switch pieces on a saved sales invoice (owner, 2026-11-29), one workspace page: for each piece of the invoice, pick or scan a piece of the same karat,
// weight and category from another brand. With the same workmanship the price stays; with another one the page says the price changed (old, new, the
// difference) and the person enters the payments until they equal the new total.
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "@/components/engine";
import { Button, Toggle } from "@/components/ui";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import { code6 } from "@/lib/code6";
import type { CustomFormProps, Option, Row } from "@/lib/engine-types";
import { milligramsText, piastresInput, piastresText, typedPiastres } from "@/lib/format";
import type { Tr } from "@/lib/t";
import { revealFirstError } from "@/lib/submit-guard";
import { PaymentBlock, accountOptions, blankBank, payErrorTexts, withoutPayErrors } from "@/things/payment-block";
import { PieceScanner } from "@/things/piece-scanner";
import { ErrBox, allPages, readPieceCode } from "@/things/sales-form-parts";
import { bankPaid, cashPaid, paymentErrors, paymentKeyOf, sentBanks, type Bank } from "@/things/sales-invoices-math";
import { changesPrice, codesAfter, differenceOf, freeChoices, switchesOf, type Picked, type SwitchChoice } from "@/things/switch-pieces-rules";
import { Select } from "./Select";

export function SwitchPieces({ row, close, reload, tr }: CustomFormProps) {
  const { L } = tr;
  const invoice = row as Row;
  const lines = (invoice.lines ?? []) as Row[];
  const [picked, setPicked] = useState<Picked>({});
  const [cash, setCash] = useState<string>(invoice.cash > 0 ? piastresInput(invoice.cash) : "");
  const [banks, setBanks] = useState<Bank[]>(invoice.bankPayments?.length ? (invoice.bankPayments as Row[]).map((p) => ({ bankAccountId: p.bankAccountId, amount: piastresInput(p.amount) })) : [blankBank()]);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [visa, setVisa] = useState(false);   // the invoice does not say it was priced for Visa: the person says how the new total is paid
  const [saidChanged, setSaidChanged] = useState(false);   // the server found another price (a line saved before its workmanship was recorded)
  const [general, setGeneral] = useState("");
  const [saving, setSaving] = useState(false);
  const saveKey = useRef(newSaveKey());
  const touch = () => { saveKey.current = newSaveKey(); setGeneral(""); };

  const switches = switchesOf(picked);
  const changed = switches.length > 0 && (changesPrice(picked) || saidChanged);
  const codes = codesAfter(lines as { pieceCode: string }[], picked);
  const accounts = useQuery({ queryKey: ["switch-bank-accounts"], enabled: changed, queryFn: () => allPages("/bank-accounts") });
  // The new price, from the same rule the invoice form reads: the whole invoice priced at its own day, with its saved discount; its delivery price is added.
  const quote = useQuery({
    queryKey: ["switch-price", invoice.id, codes.join("|"), visa], enabled: changed, retry: false, staleTime: 0,
    queryFn: () => api<Row>("/sales-invoices/price", { method: "POST", body: { pieceCodes: codes, salesInvoiceId: invoice.id, ...(visa ? { payByVisa: true } : {}), ...(invoice.cashDiscount > 0 ? { cashDiscount: { kind: "amount", value: invoice.cashDiscount } } : {}) } }),
  });
  const oldTotal = Number(invoice.cashTotal);
  const newTotal = changed ? (quote.data ? Number(quote.data.total) + Number(invoice.totals?.deliveryFee ?? 0) - Number(invoice.absorbedPiastres ?? 0) : undefined) : oldTotal;
  const difference = newTotal === undefined ? 0 : differenceOf(oldTotal, newTotal);
  const left = newTotal === undefined ? 0 : newTotal - cashPaid(cash) - bankPaid(banks);
  const ready = switches.length > 0 && (!changed || (newTotal !== undefined && left === 0));

  function pick(from: string, choice: SwitchChoice | undefined) {
    touch(); setErrs({}); setSaidChanged(false);
    setPicked((now) => {
      const next = { ...now };
      if (choice) next[from] = choice; else delete next[from];
      return next;
    });
  }

  async function submit() {
    if (saving) return;
    setGeneral("");
    if (!switches.length) { setGeneral(L("اختر قطعة بديلة لقطعة واحدة على الأقل.", "Pick a new piece for at least one piece.")); return; }
    if (changed) {
      const wrong = payErrorTexts(tr, paymentErrors(cash, banks, "none", true));
      setErrs(wrong);
      if (Object.keys(wrong).length || newTotal === undefined) { revealFirstError(); return; }
      // Visa is the only payment: one cash box or one bank row.
      if (visa && [cashPaid(cash), ...banks.map((b) => bankPaid([b]))].filter((v) => v > 0).length > 1) { setGeneral(L("الفيزا لازم تكون طريقة الدفع الوحيدة.", "Visa must be the only payment.")); revealFirstError(); return; }
      if (left !== 0) { setGeneral(L("الدفع لازم يساوي الإجمالي الجديد.", "The payment must equal the new total.")); revealFirstError(); return; }
    }
    setSaving(true);
    try {
      await api(`/sales-invoices/${invoice.id}/switch-pieces`, {
        method: "POST", saveKey: saveKey.current,
        body: { switches, ...(changed ? { ...(cash !== "" ? { cash: typedPiastres(cash) } : {}), bankPayments: sentBanks(banks), ...(visa ? { payByVisa: true } : {}) } : {}) },
      });
      saveKey.current = newSaveKey();
      toast(!changed ? L("تم تبديل القطع. السعر زي ما هو.", "Pieces switched. The price is the same.")
        : L(`تم تبديل القطع. السعر اتغير: ${differenceText(tr, difference)}.`, `Pieces switched. The price changed: ${differenceText(tr, difference)}.`));
      reload();
    } catch (error) {
      setSaving(false);
      if (!(error instanceof ApiFailure)) { setGeneral(L("حدث خطأ. حاول مرة أخرى.", "Something went wrong. Try again.")); return; }
      const e: Record<string, string> = {};
      for (const f of ((error.error.fields ?? []) as { field: string }[])) {
        const at = /^switches\.(\d+)\./.exec(f.field);
        if (at && switches[+at[1]]) e[`line-${switches[+at[1]].fromPieceCode}`] = tr.errorText(error.error);
        else if (paymentKeyOf(f.field, banks)) e[paymentKeyOf(f.field, banks)!] = tr.errorText(error.error);
      }
      setErrs(e);
      const values = (error.error.values ?? {}) as { total?: unknown; paid?: unknown };
      if (error.error.message === "priceChanged") { setSaidChanged(true); void quote.refetch(); }
      const unpaid = ((error.error.fields ?? []) as { field: string }[]).some((f) => f.field === "payments") && values.total !== undefined;
      if (!Object.keys(e).length) setGeneral(unpaid ? tr.errorText({ message: "paymentsMismatch", values: { total: piastresText(Number(values.total)), paid: piastresText(Number(values.paid ?? 0)) } }) : tr.errorText(error.error));
      revealFirstError();
    }
  }

  return (
    <form id="switch" noValidate aria-busy={saving} onSubmit={(ev) => { ev.preventDefault(); void submit(); }}>
      <div id="banners">{general && <div className="note warn" role="alert" data-field-error><b>{general}</b></div>}</div>
      <div className="card"><h3>{L(`تبديل قطع الفاتورة ${code6(invoice.invoiceNumber)}`, `Switch pieces of invoice ${code6(invoice.invoiceNumber)}`)}</h3>
        <div className="help">{L("القطعة البديلة لازم تكون نفس العيار والوزن والفئة، من ماركة تانية، ومتاحة في فرع الفاتورة.", "The new piece must have the same karat, weight and category, from another brand, in stock in the invoice's branch.")}</div>
        {lines.map((line) => (
          <SwitchLine key={line.pieceCode} tr={tr} invoiceId={String(invoice.id)} line={line} picked={picked} disabled={saving} error={errs[`line-${line.pieceCode}`]} onPick={(choice) => pick(String(line.pieceCode), choice)} />
        ))}
      </div>

      {changed && (
        <div className="card" id="switch-price">
          <h3>{L("السعر اتغير", "The price changed")}</h3>
          <div className="note warn" role="status"><b>{L("فيه فرق في السعر عشان مصنعية القطعة الجديدة مختلفة.", "The price differs because the new piece's workmanship is different.")}</b></div>
          {quote.isError && <ErrBox>{tr.errorText((quote.error as ApiFailure).error ?? { message: "unexpected" })}</ErrBox>}
          <Toggle id="switch-visa" checked={visa} disabled={saving} onChange={(v) => { touch(); setErrs({}); setVisa(v); }}>{L("الدفع بالفيزا (السعر بزيادة الفيزا)", "Paid by Visa (the Visa price)")}</Toggle>
          {newTotal === undefined ? <div className="help" aria-busy="true">{L("جارٍ حساب السعر…", "Working out the price…")}</div> : (
            <>
              <div className="kv"><span>{L("الإجمالي القديم", "Old total")}</span><b dir="ltr" id="switch-old">{piastresText(oldTotal)}</b></div>
              <div className="kv"><span>{L("الإجمالي الجديد", "New total")}</span><b dir="ltr" id="switch-new">{piastresText(newTotal)}</b></div>
              <div className="kv"><span>{L("الفرق", "Difference")}</span><b id="switch-diff">{differenceText(tr, difference)}</b></div>
              <PaymentBlock tr={tr} total={newTotal} cash={cash} onCash={(v) => { touch(); setErrs(withoutPayErrors); setCash(v); }} banks={banks} onBanks={(b) => { touch(); setErrs(withoutPayErrors); setBanks(b); }}
                accounts={accountOptions(accounts.data ?? [])} errors={errs} sumLabel={L("المدفوع", "Paid")} />
              {left !== 0 && <div className="help" id="switch-left" role="status">{left > 0 ? L(`باقي ${piastresText(left)}`, `${piastresText(left)} still to pay`) : L(`زيادة ${piastresText(-left)}`, `${piastresText(-left)} too much`)}</div>}
            </>
          )}
        </div>
      )}

      <div className="formbar">
        <Button variant="primary" type="submit" id="switch-save" aria-busy={saving} aria-disabled={!ready}>{saving ? L("جارٍ الحفظ…", "Saving…") : L("حفظ التبديل", "Save the switch")}</Button>
        <Button onClick={close}>{L("إلغاء", "Cancel")}</Button>
      </div>
    </form>
  );
}

const differenceText = (tr: Tr, difference: number): string =>
  difference === 0 ? tr.L("مفيش فرق", "no difference")
    : difference > 0 ? tr.L(`العميل يدفع ${piastresText(difference)} زيادة`, `the customer pays ${piastresText(difference)} more`)
      : tr.L(`العميل يسترد ${piastresText(-difference)}`, `the customer gets ${piastresText(-difference)} back`);

/** One piece of the invoice and the box that picks (or scans) the piece that takes its place. */
function SwitchLine({ tr, invoiceId, line, picked, disabled, error, onPick }: { tr: Tr; invoiceId: string; line: Row; picked: Picked; disabled: boolean; error?: string; onPick: (choice: SwitchChoice | undefined) => void }) {
  const { L } = tr;
  const code = String(line.pieceCode);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  const choices = useQuery({ queryKey: ["switch-choices", invoiceId, code], staleTime: 0, queryFn: () => api<{ items: SwitchChoice[] }>(`/sales-invoices/${invoiceId}/switch-choices`, { query: { pieceCode: code } }) });
  const free = freeChoices(choices.data?.items ?? [], picked, code);
  const options: Option[] = free.map((c) => [c.pieceCode, `${c.pieceCode} · ${c.itemName}${c.brandName ? ` · ${c.brandName}` : ""}`, false, {
    sub: c.sameWorkmanship ? L("نفس المصنعية", "Same workmanship") : L(`مصنعية الجرام ${piastresText(c.makingChargePerGram)} (السعر هيتغير)`, `Workmanship per gram ${piastresText(c.makingChargePerGram)} (the price changes)`),
    search: `${c.pieceCode} ${c.itemName} ${c.brandName ?? ""}`, tone: c.sameWorkmanship ? "good" : "bad",
  }]);

  function scanned(typed: string) {
    const read = readPieceCode(tr, typed);
    if (read.code === undefined) { setScanError(read.error); return; }
    const found = free.find((c) => c.pieceCode.toLowerCase() === read.code.toLowerCase());
    if (!found) { setScanError(L(`القطعة ${read.code} مش مناسبة للتبديل: لازم نفس العيار والوزن والفئة وماركة تانية ومتاحة في الفرع.`, `Piece ${read.code} cannot be used: it must have the same karat, weight and category, another brand, and be in stock in the branch.`)); return; }
    setScanError(""); onPick(found);
  }

  return (
    <div className="field" data-switch-line={code} data-err={error || scanError ? "" : undefined}>
      <label htmlFor={`sw-${code}`}><bdi dir="ltr">{code}</bdi> · {line.itemName} · <bdi dir="ltr">{line.karat}</bdi> · <bdi dir="ltr">{milligramsText(line.weight)}</bdi></label>
      <div className="tk-codeRow">
        <div className="field">
          <Select id={`sw-${code}`} name={`sw-${code}`} searchable disabled={disabled || choices.isPending} value={picked[code]?.pieceCode ?? ""} options={options}
            placeholder={choices.isPending ? L("جارٍ التحميل…", "Loading…") : options.length ? L("بدون تبديل", "Not switched") : L("مفيش قطعة مناسبة في المخزون", "No suitable piece in stock")}
            onChange={(v) => { setScanError(""); onPick(free.find((c) => c.pieceCode === v)); }} />
        </div>
        <Button disabled={disabled || !free.length} onClick={() => setScanning(true)}>{tr.t("gold-sales", "pieceLookUp.scanWithCamera")}</Button>
      </div>
      {choices.isError && <ErrBox>{L("تعذّر تحميل القطع المناسبة.", "Could not load the suitable pieces.")}</ErrBox>}
      {(scanError || error) && <ErrBox>{scanError || error}</ErrBox>}
      {scanning && <PieceScanner label={L("كود القطعة البديلة", "Code of the new piece")} onClose={() => setScanning(false)} onCode={(c) => { setScanning(false); scanned(c); }} />}
    </div>
  );
}
