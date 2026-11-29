"use client";
// The sales invoice's payment, discount and line price drawn on the Hallmark kit. The rules are PaymentBlock's, DiscountBox's and
// PriceButton/Breakdown's (src/things/payment-block.tsx, src/things/sales-form-parts.tsx), copied verbatim; only the render is new.
// Use inside a `.hallmark` root.
import type { ReactNode } from "react";
import { piastresText } from "@/lib/format";
import type { Tr } from "@/lib/t";
import { Button, Field, Icons, Input, Segmented, Select } from "@/components/hallmark";
import { sg, type DiscountKind } from "@/things/sales-form-parts";
import { blankBank, breakdownLines, type Parts } from "@/things/payment-block";
import { bankPaid, bankRest, cashPaid, cashRest, type Bank } from "@/things/sales-invoices-math";

const money = "!w-36 text-end tabular-nums";
const errLine = (m?: ReactNode) => (m ? <p role="alert" data-field-error className="text-meta font-medium text-danger">{m}</p> : null);

type BlockProps = { tr: Tr; cash: string; onCash: (v: string) => void; banks: Bank[]; onBanks: (b: Bank[]) => void; accounts: [string, string][]; errors: Record<string, string>; sumLabel?: string; before?: ReactNode; total?: number; disabled?: boolean; cashName?: string; cashLabel?: string };

export function HmPaymentBlock({ tr, cash, onCash, banks, onBanks, accounts, errors, sumLabel, before, total, disabled, cashName = "cash", cashLabel }: BlockProps) {
  const set = (i: number, patch: Partial<Bank>) => onBanks(banks.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  return (
    <div id="payBlock" className="grid gap-3">
      <div className="flex flex-wrap items-end gap-3">
        {before}
        <div data-k="cash" data-err={errors.cash ? "" : undefined}>
          <Field label={cashLabel ?? sg(tr, "cash")} htmlFor={`f-${cashName}`} error={errors.cash}>
            <div className="flex flex-wrap items-center gap-2">
              <Input id={`f-${cashName}`} name={cashName} dir="ltr" inputMode="decimal" autoComplete="off" maxLength={17} placeholder="0.00" value={cash} disabled={disabled}
                aria-invalid={!!errors.cash} className={money} onChange={(e) => onCash(e.target.value)} />
              {total !== undefined && <Button size="sm" variant="soft" data-fillcash disabled={disabled} onClick={() => onCash(cashRest(total, banks))}>{tr.L("الكل", "All")}</Button>}
            </div>
          </Field>
        </div>
      </div>
      <div id="banks" className="grid gap-3 empty:hidden">
        {banks.map((b, i) => (
          <div className="flex flex-wrap items-end gap-3" data-bank={i} key={i}>
            <div className="w-56 max-w-full" data-k={`bank${i}Account`} data-err={errors[`bank${i}Account`] ? "" : undefined}>
              <Field label={i === 0 ? sg(tr, "bankAccount") : sg(tr, "bankAccountN", { number: i + 1 })} htmlFor={`ba${i}-btn`} error={errors[`bank${i}Account`]}>
                <Select id={`ba${i}-btn`} value={b.bankAccountId} options={accounts.map(([v, t]) => ({ value: v, label: t }))} disabled={disabled} invalid={!!errors[`bank${i}Account`]}
                  placeholder={tr.L("اختار الحساب", "Choose the account")} onChange={(v) => set(i, { bankAccountId: v })} />
              </Field>
            </div>
            <div data-k={`bank${i}Amount`} data-err={errors[`bank${i}Amount`] ? "" : undefined}>
              <Field label={i === 0 ? sg(tr, "bankAmount") : sg(tr, "bankAmountN", { number: i + 1 })} htmlFor={`bm${i}`} error={errors[`bank${i}Amount`]}>
                <div className="flex flex-wrap items-center gap-2">
                  <Input id={`bm${i}`} data-bamt={i} dir="ltr" inputMode="decimal" autoComplete="off" maxLength={17} placeholder="0.00" value={b.amount} disabled={disabled}
                    aria-invalid={!!errors[`bank${i}Amount`]} className={money} onChange={(e) => set(i, { amount: e.target.value })} />
                  {total !== undefined && <Button size="sm" variant="soft" data-fillbank={i} disabled={disabled} onClick={() => set(i, { amount: bankRest(total, cash, banks, i) })}>{tr.L("كمّل الباقي", "Fill the rest")}</Button>}
                  <Button size="sm" variant="quiet" iconOnly icon={<Icons.Trash2 aria-hidden />} data-rmbank={i} disabled={disabled} label={sg(tr, "removeBankRow", { number: i + 1 })} onClick={() => onBanks(banks.filter((_, j) => j !== i))} />
                </div>
              </Field>
            </div>
          </div>
        ))}
      </div>
      <div><Button size="sm" variant="soft" icon={<Icons.Plus aria-hidden />} data-addbank disabled={disabled} onClick={() => onBanks([...banks, blankBank()])}>{banks.length ? sg(tr, "addBankRow") : sg(tr, "addBank")}</Button></div>
      <div id="paySumErr">{errLine(errors.sum)}</div>
      {sumLabel && <div className="flex items-center gap-2"><span className="meta">{sumLabel}</span><b dir="ltr" id="paySum" data-summary className="font-semibold tabular-nums">{piastresText(cashPaid(cash) + bankPaid(banks))}</b></div>}
    </div>
  );
}

/** The cash discount: kind (amount or percent) and the number, or the locked value. DiscountBox's rules, verbatim. */
export function HmDiscountBox({ tr, may, kind, disc, lockedValue, onKind, onDisc, help, error }: { tr: Tr; may: boolean; kind: DiscountKind; disc: string; lockedValue?: number; onKind: (k: DiscountKind) => void; onDisc: (v: string) => void; help?: ReactNode; error?: ReactNode }) {
  if (lockedValue !== undefined) return <Input id="cashDiscount" disabled dir="ltr" value={piastresText(lockedValue)} className={money} readOnly />;
  if (!may) return <div className="grid gap-1"><Input id="cashDiscount" disabled dir="ltr" value={piastresText(0)} className={money} readOnly /><p className="meta">{sg(tr, "cashDiscountNotAllowed")}</p></div>;
  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented size="sm" label={sg(tr, "cashDiscountKind")} value={kind} onChange={onKind}
          options={(["amount", "percent"] as const).map((k) => ({ value: k, label: <span data-kind={k}>{sg(tr, k === "amount" ? "discountAmount" : "discountPercent")}</span> }))} />
        <Input id="cashDiscount" dir="ltr" inputMode="decimal" autoComplete="off" maxLength={13} placeholder="0" value={disc} className="!w-28 text-end tabular-nums" onChange={(e) => onDisc(e.target.value)} />
      </div>
      <p className="meta" id="discHelp">{help}</p><div id="discErr">{error}</div>
    </div>
  );
}

/** A line price: a soft pill that opens its breakdown (PriceButton's rule: no pill when the breakdown does not give the price shown). */
export function HmPriceButton({ tr, id, price, parts, open, onToggle }: { tr: Tr; id: string; price: number; parts: Parts; open: boolean; onToggle: () => void }) {
  const lines = breakdownLines(tr, parts, price);
  if (!lines.length) return <b dir="ltr" className="font-semibold tabular-nums">{piastresText(price)}</b>;
  return (
    <Button size="sm" variant="soft" data-price={id} dir="ltr" aria-expanded={open} aria-controls={`how-${id}`} title={lines.join("\n")}
      aria-label={sg(tr, "howPrice", { price: piastresText(price) })} onClick={onToggle} onKeyDown={(e) => { if (e.key === "Escape" && open) onToggle(); }}>
      <span className="font-semibold tabular-nums">{piastresText(price)}</span>
    </Button>
  );
}
export function HmBreakdown({ tr, id, parts, price }: { tr: Tr; id: string; parts: Parts; price: number }) {
  return <div className="grid gap-0.5 rounded-lg bg-fill px-3 py-2 text-meta text-secondary" id={`how-${id}`}>{breakdownLines(tr, parts, price).map((s, i) => <div key={i}><bdi>{s}</bdi></div>)}</div>;
}
