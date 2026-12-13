"use client";
// Complete of a Buy draft on the Hallmark kit (owner, 2026-11-26): the logic of components/fields/CompleteBuyDraft.tsx (POST /sales-drafts/:id/complete-buy
// pays the customer the draft's saved total, codes the pieces and puts them in stock), drawn with the kit. The Complete pill itself rides in the page's ActionBar.
// With pieces from our sales (owner, 2026-11-26): piece by piece, one of ours has its old code typed or scanned and checked, and comes back as a sales return.
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast, useConfirm } from "@/components/engine";
import { Button, Chip, Field, Group, Icons, Input, Row as ListRow, Segmented } from "@/components/hallmark";
import { NEW_PICK, type Pick } from "@/components/fields/ReturnedBuyPieces";
import { useRouter } from "@/i18n/navigation";
import { api, ApiFailure, keepsKey, newSaveKey } from "@/lib/api";
import { code6 } from "@/lib/code6";
import type { Row } from "@/lib/engine-types";
import { backendFieldErrors } from "@/lib/fields";
import { milligramsText, piastresText } from "@/lib/format";
import { unitsBefore } from "@/lib/piece-code";
import { revealFirstError } from "@/lib/submit-guard";
import type { Tr } from "@/lib/t";
import { canOpen } from "@/nav/tree";
import { oldPieceProblem, pieceRows, saleOf, splitAmounts, type BuyLine, type PieceRow } from "@/things/buy-completion-rules";
import { openLabelPrint } from "@/things/customer-pieces-form";
import { PieceScanner } from "@/things/piece-scanner";
import { readPieceCode } from "@/things/sales-form-parts";
import { completeRefusal } from "@/components/ui/HmPriceProtection";
import { bankPaid, cashPaid, paymentErrors, sentBanks, type Bank } from "@/things/sales-invoices-math";

// `due`: what the payment must add up to; on a protected Buy the money the accountant recorded as paid out (null: nothing recorded yet, the
// backend refuses), otherwise the draft's total.
// `recorded`: on a protected Buy, the payment as the accountant recorded it per method; it is sent instead of the form's planned rows.
type Opts = { draft: Row | null; cash: string; banks: Bank[]; dirty: boolean; due?: number | null; recorded?: { cash?: number; bankPayments: { bankAccountId: string; amount: number }[] }; onPayErrors: (p: Record<string, string>) => void; done: (saved: Row) => void; stale: () => void };

export function useCompleteBuy(tr: Tr, { draft, cash, banks, dirty, due, recorded, onPayErrors, done, stale }: Opts) {
  const { L } = tr;
  const [ask, dialog] = useConfirm();
  const [message, setMessage] = useState("");
  const [lineErrors, setLineErrors] = useState<Record<string, string>>({});
  const [completing, setCompleting] = useState(false);
  const saveKey = useRef(newSaveKey());
  const qc = useQueryClient();
  const total = Number(draft?.totals?.total ?? 0);
  // With pieces from our sales: choosing, piece by piece, which are new and which are ours (CompleteBuyDraft.tsx).
  const [mixed, setMixedState] = useState(false);
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const put = (key: string, pick: Pick) => { setPicks((p) => ({ ...p, [key]: pick })); setMessage(""); saveKey.current = newSaveKey(); };
  const setMixed = (m: boolean) => { setMixedState(m); setPicks({}); setMessage(""); setLineErrors({}); saveKey.current = newSaveKey(); };
  useEffect(() => { setMixedState(false); setPicks({}); }, [draft?.id, draft?.updatedAt]);   // a saved change starts the choice again
  const lines = (draft?.lines ?? []) as Row[];
  const rows = pieceRows(lines as unknown as BuyLine[]);
  const ours = mixed ? rows.filter((r) => picks[r.key]?.ours) : [];
  const split = splitAmounts(lines as unknown as BuyLine[], ours);
  const problemText = (p: string, item: string) => ({
    empty: L("اكتب الكود القديم للقطعة.", "Type the piece's old code."),
    duplicate: L("الكود ده مكتوب لقطعة تانية.", "This code is already typed for another piece."),
    notFound: L("مفيش قطعة بالكود ده في الفرع.", "No piece has this code in the branch."),
    notSold: L("القطعة دي ماتباعتش، فمينفعش ترجع.", "This piece was not sold, so it cannot come back."),
    otherBranch: L("القطعة دي اتباعت من فرع تاني.", "This piece was sold from another branch."),
    mismatch: L(`الصنف أو العيار مش زي ${item}.`, `The item or karat does not match ${item}.`),
  } as Record<string, string>)[p];
  const refuse = (text: string) => { setMessage(text); revealFirstError(); };
  const mismatch = (t: number, p: number) => L(`الكاش والتحويل لازم يبقوا ${piastresText(t)} بالظبط، والمكتوب ${piastresText(p)}.`, `Cash and bank transfer must come to exactly ${piastresText(t)}; typed: ${piastresText(p)}.`);

  /** Looks the old code of a row up and keeps what was found, or why it cannot stand for the row; the pick kept is handed back. */
  async function check(row: PieceRow, typed?: string): Promise<Pick> {
    const text = typed ?? picks[row.key]?.text ?? "", fail = (error: string): Pick => { const pick = { ours: true, text, error }; put(row.key, pick); return pick; };
    const read = readPieceCode(tr, text);
    if (read.code === undefined) return fail(text.trim() ? read.error : problemText("empty", row.itemName));
    if (rows.some((r) => r.key !== row.key && picks[r.key]?.found?.code.toLowerCase() === read.code.toLowerCase())) return fail(problemText("duplicate", row.itemName));
    put(row.key, { ours: true, text, checking: true });
    try {
      const found = await api("/piece-look-up", { query: { pieceCode: read.code } });
      const problem = oldPieceProblem(found, row, String(draft?.branchName));
      if (problem) return fail(problemText(problem, row.itemName));
      const sale = saleOf(found);
      const pick: Pick = { ours: true, text, found: { code: String(found.pieceCode), invoice: sale?.documentNumber, customer: sale?.customerName ?? undefined } };
      put(row.key, pick);
      return pick;
    } catch (err) {
      if (err instanceof ApiFailure && err.status === 404) return fail(problemText("notFound", row.itemName));
      return fail(err instanceof ApiFailure ? tr.errorText(err.error) : L("حصل خطأ. حاول تاني.", "Something went wrong. Try again."));
    }
  }

  async function run() {
    if (!draft || completing) return;
    setMessage(""); setLineErrors({});
    if (dirty) { refuse(L("احفظ التعديلات الأول وبعدين كمّل.", "Save the changes first, then complete.")); return; }
    // Every row marked as ours needs a code that was looked up and fits; one typed and not yet checked is checked now.
    if (mixed && !ours.length) { refuse(L("اختار قطعة واحدة على الأقل من مبيعاتنا، أو ارجع لـ «كلها جديدة».", "Choose at least one piece from our sales, or go back to «All new».")); return; }
    const returned: { row: PieceRow; pieceCode: string }[] = [];
    for (const row of ours) {
      const pick = picks[row.key]?.found ? picks[row.key] : await check(row);
      if (pick.found) returned.push({ row, pieceCode: pick.found.code });
    }
    if (returned.length !== ours.length) { revealFirstError(); return; }
    if (new Set(returned.map((r) => r.pieceCode.toLowerCase())).size !== returned.length) { refuse(problemText("duplicate", "")); return; }
    const invalid = recorded ? {} : paymentErrors(cash, banks);
    onPayErrors(invalid);
    if (Object.keys(invalid).length) { revealFirstError(); return; }
    const paid = recorded ? (recorded.cash ?? 0) + recorded.bankPayments.reduce((a, b) => a + b.amount, 0) : cashPaid(cash) + bankPaid(banks);
    const must = due === undefined ? total : due;
    if (must !== null && paid !== must) { refuse(mismatch(must, paid)); return; }
    const count = Number(draft.totals?.quantity ?? 0), old = returned.length, pay = piastresText(must ?? total);
    const text = old ? L(`هتدفع ${pay} لـ ${draft.customerName} وتدخّل ${count} قطعة المخزون، منهم ${old} من مبيعاتنا؟`, `Pay ${pay} to ${draft.customerName} and put ${count} pieces in stock, ${old} of them from our sales?`)
      : L(`هتدفع ${pay} لـ ${draft.customerName} وتدخّل ${count} قطعة المخزون؟`, `Pay ${pay} to ${draft.customerName} and put ${count} pieces in stock?`);
    if (!(await ask({ title: L("كمّل الشراء", "Complete the purchase"), text, ok: L("كمّل", "Complete") }))) return;
    setCompleting(true);
    try {
      const saved = await api(`/sales-drafts/${draft.id}/complete-buy`, { method: "POST", saveKey: saveKey.current,
        body: { ...(recorded ?? { ...(cashPaid(cash) > 0 ? { cash: cashPaid(cash) } : {}), bankPayments: sentBanks(banks) }), ...(returned.length ? { returnedPieces: returned.map((r) => ({ lineNumber: r.row.lineNumber, pieceCode: r.pieceCode })) } : {}) } });
      saveKey.current = newSaveKey();
      void qc.invalidateQueries({ queryKey: ["next-number", "piece_code"] });   // the numbers are used: the preview moves on
      toast(saved.customerPiecePurchaseNumber
        ? L(`اتعملت فاتورة شراء رقم ${code6(saved.customerPiecePurchaseNumber)} والقطع دخلت المخزون`, `Purchase ${code6(saved.customerPiecePurchaseNumber)} made; the pieces are in stock`)
        : L(`اتعمل مرتجع بيع رقم ${code6(saved.salesReturnNumber)} والقطع رجعت المخزون`, `Sales return ${code6(saved.salesReturnNumber)} made; its pieces are back in stock`));
      done(saved);
    } catch (err) {
      if (!keepsKey(err)) saveKey.current = newSaveKey();
      if (!(err instanceof ApiFailure)) { refuse(L("حصل خطأ. حاول تاني.", "Something went wrong. Try again.")); return; }
      const pp = completeRefusal(err.error.message, err.error.values, L, true);
      if (pp) { refuse(pp); void qc.invalidateQueries({ queryKey: ["price-protection", draft.id] }); return; }
      const texts = backendFieldErrors(err.error, tr), byLine: Record<string, string> = {}, v = err.error.values ?? {};
      for (const [field, text] of Object.entries(texts)) { const m = /^lines\.(\d+)\.itemId$/.exec(field); if (m) byLine[m[1]] = text; }
      setLineErrors(byLine);
      // A refusal of one of the old pieces is shown on its row.
      for (const f of (err.error.fields ?? []) as { field: string }[]) {
        const at = /^returnedPieces\.(\d+)\./.exec(f.field), sent = at ? returned[Number(at[1])] : undefined;
        if (sent) put(sent.row.key, { ours: true, text: sent.pieceCode, error: tr.errorText(err.error) });
      }
      const payment = ((err.error.fields ?? []) as { field: string }[]).some((f) => f.field === "cash" || f.field === "bankPayments");
      if (payment && v.total !== undefined) refuse(mismatch(Number(v.total), Number(v.paid ?? 0)));
      else refuse(err.error.message === "invalidFields" ? (Object.values(texts)[0] ?? tr.errorText(err.error)) : tr.errorText(err.error));
      if (["draftCompleted", "draftLocked"].includes(err.error.message)) stale();
    } finally { setCompleting(false); }
  }
  return { run, completing, message, lineErrors, total, dialog, mixed, setMixed, picks, put, check, rows, split };
}

/** The Complete section of an open Buy draft: all pieces new, or piece by piece with ours; each line with the codes its new pieces will probably get,
 *  and what is paid to the customer. */
export function HmCompleteBuy({ tr, draft, state, todayTotal }: { tr: Tr; draft: Row; state: ReturnType<typeof useCompleteBuy>; todayTotal?: number }) {
  const { L } = tr;
  const nextCode = useQuery({ retry: false, queryKey: ["next-number", "piece_code"], queryFn: () => api<{ next: number }>("/document-numbers/next", { query: { documentType: "piece_code" } }) });
  const [scanning, setScanning] = useState<PieceRow | null>(null);
  const lines = (draft.lines ?? []) as Row[];
  const { mixed, split, rows, picks, completing: busy } = state;
  const offsets = unitsBefore(split.newQuantities);
  const codesOf = (i: number, n: number) => {
    if (n === 0) return L("مفيش قطع جديدة", "No new pieces");
    if (!nextCode.data) return L("الكود أوتوماتيك", "Code made automatically");
    const from = nextCode.data.next + offsets[i];
    return n > 1 ? L(`الأكواد من ${from} لـ ${from + n - 1}`, `Codes ${from} to ${from + n - 1}`) : L(`الكود ${from}`, `Code ${from}`);
  };
  return (
    <Group title={<span id="sec-complete-buy">{L("كمّل الشراء", "Complete the purchase")}</span>}>
      {state.dialog}
      <div className="meta px-3 py-2">{L("لما تكمّل، العميل بياخد فلوسه، وكل قطعة بتاخد كود وتدخل المخزون، وبعدها تطبع الملصقات.", "On Complete the customer is paid, each piece gets a code and goes into stock, then you print the labels.")}</div>
      <div className="px-3 pb-2" id="sd-buy-mode">
        <Segmented size="sm" label={L("القطع", "The pieces")} value={mixed ? "ours" : "new"} onChange={(v) => { if (!busy) state.setMixed(v === "ours"); }}
          options={[{ value: "new", label: L("كلها جديدة", "All new") }, { value: "ours", label: L("فيها من مبيعاتنا", "Some from our sales") }]} />
      </div>
      {mixed && <>
        <div className="meta px-3 py-2">{L("حدد كل قطعة: جديدة ولا من مبيعاتنا. اللي من مبيعاتنا اكتب كودها القديم، فترجع المخزون بيه كمرتجع بيع بنفس سعر المسودة.", "Mark each piece new or from our sales. For one of ours type its old code: it comes back into stock under it as a sales return, at the draft's price.")}</div>
        <div id="sd-buy-pieces">
          {rows.map((row) => {
            const pick = picks[row.key] ?? NEW_PICK, label = L(`${row.itemName} (${row.number} من ${row.of})`, `${row.itemName} (${row.number} of ${row.of})`);
            const found = pick.found && (pick.found.invoice === undefined ? L(`القطعة ${pick.found.code} مبيوعة.`, `Piece ${pick.found.code} is sold.`)
              : L(`${pick.found.code} · فاتورة البيع ${code6(pick.found.invoice)} · ${pick.found.customer || "—"}`, `${pick.found.code} · sales invoice ${code6(pick.found.invoice)} · ${pick.found.customer || "—"}`));
            return (
              <div key={row.key} data-buy-piece={row.key} className="grid gap-2 px-3 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>{label} · <span dir="ltr">{row.karat}K</span></span>
                  <Segmented size="sm" label={label} value={pick.ours ? "ours" : "new"} onChange={(v) => { if (!busy && !pick.checking) state.put(row.key, { ...NEW_PICK, ours: v === "ours" }); }}
                    options={[{ value: "new", label: L("جديدة", "New") }, { value: "ours", label: L("من مبيعاتنا", "From our sales") }]} />
                </div>
                {pick.ours && <div className="flex flex-wrap items-end gap-2" data-k={`returned-${row.key}`}>
                  <div className="w-48 max-w-full">
                    <Field label={L("الكود القديم", "Old code")} htmlFor={`sd-old-${row.key}`} error={pick.error} hint={found || undefined}>
                      <Input id={`sd-old-${row.key}`} dir="ltr" maxLength={20} autoComplete="off" value={pick.text} disabled={busy || pick.checking} aria-invalid={!!pick.error}
                        onChange={(e) => state.put(row.key, { ours: true, text: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void state.check(row); } }} />
                    </Field>
                  </div>
                  <Button variant="soft" data-check={row.key} pending={pick.checking} disabled={busy || !pick.text.trim()} onClick={() => void state.check(row)}>{L("اتأكد", "Check")}</Button>
                  <Button variant="soft" iconOnly data-scan={row.key} label={L("امسح بالكاميرا", "Scan with the camera")} icon={<Icons.Camera aria-hidden />} disabled={busy} onClick={() => setScanning(row)} />
                  {pick.found && <Chip tone="malachite"><Icons.Check aria-hidden />{L("اتأكدت", "Checked")}</Chip>}
                </div>}
              </div>
            );
          })}
        </div>
        {scanning && <PieceScanner label={L("الكود القديم", "Old code")} onClose={() => setScanning(null)} onCode={(c) => { const row = scanning; setScanning(null); void state.check(row, c); }} />}
      </>}
      {lines.map((l, i) => (
        <ListRow key={String(l.lineNumber ?? i)} label={<span data-buy-line={l.itemName}>{l.itemName} · <span dir="ltr">{l.karat}K × {split.newQuantities[i]}</span></span>}>
          <span className="flex flex-col items-end gap-1"><Chip><span dir="ltr">{codesOf(i, split.newQuantities[i])}</span></Chip>
            {state.lineErrors[i] && <span role="alert" className="text-meta font-medium text-danger">{state.lineErrors[i]}</span>}</span>
        </ListRow>
      ))}
      {nextCode.data && <div className="meta px-3 py-2">{L("الأكواد دي متوقعة، والأكواد الحقيقية بتظهر بعد ما تكمّل.", "These codes are expected; the real ones show after Complete.")}</div>}
      {mixed && <>
        <ListRow label={L("قيمة القطع الراجعة من مبيعاتنا", "Pieces back from our sales")}><b id="sd-buy-returned" dir="ltr" className="block text-end tabular-nums">{piastresText(split.returned)}</b></ListRow>
        <ListRow label={L("قيمة القطع الجديدة", "New pieces")}><b id="sd-buy-new" dir="ltr" className="block text-end tabular-nums">{piastresText(split.bought)}</b></ListRow>
      </>}
      <ListRow label={L("المطلوب تدفعه للعميل", "To pay the customer")}><b id="sd-buy-topay" dir="ltr" className="block text-end tabular-nums">{piastresText(state.total)}</b></ListRow>
      {todayTotal !== undefined && <div className="meta px-3 py-2" id="sd-buy-today">{L(`الإتمام بيدفع السعر المحفوظ. سعر النهارده ${piastresText(todayTotal)}.`, `Complete pays the saved price. Today's price is ${piastresText(todayTotal)}.`)}</div>}
      {state.message && <p role="alert" data-field-error id="sd-buymsg" className="px-3 py-2 text-meta font-medium text-danger">{state.message}</p>}
    </Group>
  );
}

/** A completed Buy draft: the sales return of the pieces we had sold that came back, with its pieces; and the purchase of the new ones, each piece now
 *  in stock with its code and its label to print (BoughtPieces.tsx). */
export function HmBoughtPieces({ tr, draft, me }: { tr: Tr; draft: Row; me: Parameters<typeof canOpen>[0] }) {
  const { L } = tr;
  const pieces = (draft.boughtPieces ?? []) as Row[];
  const number = draft.customerPiecePurchaseNumber;
  const back = (draft.returnedPieces ?? []) as Row[];
  const returnNumber = draft.salesReturnNumber;
  const router = useRouter();
  // One invoice (owner, 2026-12-13): a Buy draft that took back pieces we sold AND bought outside pieces made two documents under ONE number; it is shown once,
  // and each part says where its pieces came from.
  const oneInvoice = Boolean(draft.salesReturnId && draft.customerPiecePurchaseId && returnNumber && returnNumber === number);
  return (
    <>
      {oneInvoice && <p className="m-0 flex items-center gap-2 px-1 text-body font-bold" id="sd-return-invoice">{L("فاتورة مرتجع", "Return invoice")} <Chip tone="malachite"><span dir="ltr">{code6(number)}</span></Chip></p>}
      {draft.salesReturnId && <Group title={<span id="sd-returned">{returnNumber ? <>{oneInvoice ? L("من مبيعاتنا", "From our sales") : L("مرتجع بيع", "Sales return")} {!oneInvoice && <Chip tone="malachite"><span dir="ltr">{code6(returnNumber)}</span></Chip>}</> : L("مرتجع البيع اللي اتعمل من المسودة دي اتمسح.", "The sales return made from this draft was deleted.")}</span>}>
        {back.map((p) => (
          <ListRow key={String(p.code)} label={<span data-returned-code={p.code}><b dir="ltr">{p.code}</b> · {p.itemName} · <span dir="ltr">{p.karat}K</span></span>}>
            <b dir="ltr" className="block text-end tabular-nums">{piastresText(p.amount)}</b>
          </ListRow>
        ))}
        {back.length > 0 && returnNumber && canOpen(me, ["gold-sales/returns", "gold-sales/returns-list"]) && <div className="flex px-3 py-2">
          <Button variant="soft" size="sm" id="sd-open-return" onClick={() => router.push(`/sales/returns?open=${draft.salesReturnId}`)}>{L("افتح المرتجع", "Open the return")}</Button></div>}
      </Group>}
      {(draft.customerPiecePurchaseId || !draft.salesReturnId) && <Group title={<span id="sd-bought">{number ? <>{oneInvoice ? L("من خارج", "From outside") : L("فاتورة شراء", "Purchase")} {!oneInvoice && <Chip tone="malachite"><span dir="ltr">{code6(number)}</span></Chip>}</> : L("فاتورة الشراء اللي اتعملت من المسودة دي اتمسحت.", "The purchase made from this draft was deleted.")}</span>}>
        {pieces.map((p) => (
          <ListRow key={String(p.code)} label={<span data-piece-code={p.code}><b dir="ltr">{p.code}</b> · {p.itemName} · <span dir="ltr">{p.karat}K · {milligramsText(p.weight)} g</span></span>}>
            <span className="flex justify-end"><Button size="sm" variant="soft" icon={<Icons.Printer aria-hidden />} data-print={p.code} onClick={() => { openLabelPrint(tr, p.label).catch(() => {}); }}>{L("اطبع الملصق", "Print the label")}</Button></span>
          </ListRow>
        ))}
      </Group>}
    </>
  );
}
