"use client";
// The new return, a workspace page. Details (branch, date) -> the sold pieces coming back (one card each) -> refund (cash and any number of bank rows) -> save.
// One return takes back MANY sold pieces (owner, 2026-11-10): a piece is added only when its code is entered (Enter, the add button) or scanned, never while
// typing; each piece shows its own invoice number and customer and has its own remove button. The refund is exactly the total of the sold pieces (the server's
// number: 409 refundNotReturnTotal). Ported from sales-returns-form.js.
// With a `row` (issue #175) it is the EDIT of that return: the branch, date and pieces are shown and stay; only how the refund is paid changes (PUT).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import type { CustomFormProps, Row } from "@/lib/engine-types";
import { milligramsText, piastresInput, piastresText, today, typedPiastres } from "@/lib/format";
import { useMe } from "@/lib/session";
import { backendFieldErrors } from "@/lib/fields";
import { DatePicker } from "@/components/fields/DatePicker";
import { toast } from "@/components/engine";
import { ActionBar, Banner, Button, Chip, Field, Group, Icons, Input, Row as ListRow, Select } from "@/components/hallmark";
import { HmPaymentBlock } from "@/components/ui/HmPaymentBlock";
import { bankPaid, cashPaid, paymentErrors, paymentKeyOf, sentBanks, type Bank } from "./sales-invoices-math";
import { revealFirstError } from "@/lib/submit-guard";
import { allPages, CustomerBoxes, code6, customerRules, fe, readPieceCode, sg } from "./sales-form-parts";
import { accountOptions, blankBank, payErrorTexts, withoutPayErrors } from "./payment-block";
import { PieceScanner } from "./piece-scanner";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const PIECES_MAX = 50;   // the backend's limit for one return

/** One piece of the return as the screen reads it: what the look-up said, and so whether it can be returned and for how much. */
type Info = { code: string; loading: boolean; unknown: boolean; found: Row | null; sold: boolean; total: number | null; sale: Row | null };

export function ReturnForm({ close, reload, tr, row }: CustomFormProps) {
  const { t, L, errorText } = tr;
  const rt = (k: string, v?: Record<string, string>) => t("gold-sales", `returns.${k}`, v);
  const { data: me } = useMe();
  const isUser = me?.userType === "user";
  const edit = row?.id ? row : null;   // a saved return: only the refund can change
  const editLines: Row[] = edit ? (edit.lines ?? []) : [];
  const [branches, setBranches] = useState<Row[]>([]);
  const [accounts, setAccounts] = useState<Row[]>([]);
  const [branchId, setBranchId] = useState<string>(edit?.branchId ?? me?.branchId ?? "");
  const [date, setDate] = useState<string>(edit ? String(edit.date).slice(0, 10) : today());
  const [piece, setPiece] = useState<string>("");                                   // what is typed in the code box (nothing is looked up until it is added)
  const [pieces, setPieces] = useState<string[]>(editLines.map((l) => String(l.pieceCode)));   // the codes added, in the order added
  const qc = useQueryClient();
  const [scanning, setScanning] = useState(false);
  const [adding, setAdding] = useState(false);   // a code is being looked up
  const [cash, setCash] = useState<string>(edit && edit.cashRefund > 0 ? piastresInput(edit.cashRefund) : "");
  const [banks, setBanks] = useState<Bank[]>(edit?.bankPayments?.length ? edit.bankPayments.map((p: Row) => ({ bankAccountId: p.bankAccountId, amount: piastresInput(p.amount) })) : [blankBank()]);
  const [next, setNext] = useState<number | undefined>();
  const [chooseBranch, setChooseBranch] = useState(false);
  const [errs, setErrs] = useState<Record<string, string>>({});
  // The one customer of the return invoice (owner, 2026-12-14): who brings the pieces back. Filled once from the sale of the first piece, until typed over.
  const [cust, setCust] = useState<Record<string, string>>({ customerPhone: "", customerName: "", nationalId: "", passportNumber: "" });
  const custTouched = useRef(false);
  const [general, setGeneral] = useState("");
  const [above, setAbove] = useState(false);
  const [saving, setSaving] = useState(false);
  const saveKey = useRef(newSaveKey());
  const edited = () => { saveKey.current = newSaveKey(); setAbove(false); };

  useEffect(() => {
    Promise.all([allPages("/branches").catch(() => []), allPages("/bank-accounts").catch(() => [])]).then(([b, a]) => { setBranches(b); setAccounts(a); setBranchId((cur) => cur || (b.length === 1 ? b[0].id : "")); });
  }, []);
  useEffect(() => {
    if (edit) return;   // a saved return keeps its number
    const read = (b: string) => api("/document-numbers/next", { query: { documentType: "sales_return", branchId: b || undefined, year: date.slice(0, 4) } });
    read(branchId).catch((e) => { if (branchId && e instanceof ApiFailure && e.status === 403) return read(""); throw e; })
      .then((r) => { setNext(r.next); setChooseBranch(false); })
      .catch((e) => { setNext(undefined); setChooseBranch(e instanceof ApiFailure && e.status === 400 && (e.error.fields as any[] ?? []).some((f) => f.field === "branchId")); });
  }, [branchId, date]);

  // Each ADDED piece is read once (the piece look-up): its name, karat, weight, today's buy price and cashback, what the shop pays back for it, whether it was sold,
  // and the sale it came from. The server works the number out: (buy price + cashback) x weight.
  const lookUp = (code: string) => api("/piece-look-up", { query: { pieceCode: code } }) as Promise<Row>;
  const looks = useQueries({ queries: pieces.map((code) => ({ queryKey: ["piece-look-up", code], retry: false, staleTime: 30_000, queryFn: () => lookUp(code) })) });
  const infos: Info[] = pieces.map((code, i) => {
    const q = looks[i], d = q?.data;
    const found = d?.kind === "piece" ? d : null;
    const line = editLines.find((l) => String(l.pieceCode) === code);
    // The sale it came from: the newest live sale of a sold piece; on a saved return the very sale it was returned from.
    const sale = (found?.sales ?? []).find((s: Row) => s.kind === "sale" && (line ? s.id === line.sourceSalesInvoiceId : found?.sold && !s.deleted)) ?? null;
    const total = line ? Number(line.refundTotal) : found?.sold && typeof found.returnTotal === "number" ? found.returnTotal : null;
    return { code, loading: !!q?.isPending, unknown: !!q && !q.isPending && !found, found, sold: !!found?.sold, total, sale };
  });
  const firstSaleId: string | undefined = infos.find((i) => i.sale)?.sale?.id;
  useEffect(() => {
    if (edit || !firstSaleId || custTouched.current) return;
    api(`/sales-invoices/${firstSaleId}`).then((s: Row) => {
      if (custTouched.current) return;
      setCust({ customerPhone: String(s.customerPhone ?? ""), customerName: String(s.customerName ?? ""), nationalId: String(s.nationalId ?? ""), passportNumber: String(s.passportNumber ?? "") });
    }).catch(() => { /* the boxes stay empty: the cashier types the customer */ });
  }, [firstSaleId]);   // eslint-disable-line react-hooks/exhaustive-deps
  const setCustomer = (k: string, v: string) => { custTouched.current = true; edited(); setCust((o) => ({ ...o, [k]: v })); setErrs((o) => { const n = { ...o }; delete n[k]; delete n.nationalId; delete n.passportNumber; return n; }); };
  // The total is the sold pieces only; a piece that was not sold (or is unknown) adds nothing and blocks the save until it is removed.
  const returnTotal: number | null = infos.length === 0 ? null : infos.reduce((sum, i) => sum + (i.sold && i.total !== null ? i.total : 0), 0);
  const blocked = !edit && infos.some((i) => i.loading || i.unknown || !i.sold || i.total === null);
  const paidNow = cashPaid(cash) + bankPaid(banks);
  // The refund is exactly the total (the owner, 2026-11-09): the sum of (today's buy price + cashback) x weight on a new return; an edit changes only how it is paid, so its total is what it refunded.
  const requiredTotal: number | null = edit ? Number(edit.refundTotal) : returnTotal;
  const notEqual = requiredTotal !== null && paidNow !== requiredTotal;
  const mustEqual = (total: number, refund: number) => L(`المبلغ المسترد ${piastresText(refund)} لا يساوي إجمالي المرتجع ${piastresText(total)}: يجب أن يتساويا تماماً.`, `The refund ${piastresText(refund)} is not the return total ${piastresText(total)}: they must be exactly equal.`);
  const refundShown = Boolean(branchId) && DAY.test(date) && pieces.length > 0;   // an edit has all three already
  const payCodes = paymentErrors(cash, banks, "any");
  const may = refundShown && !blocked && !Object.keys(payCodes).length && !notEqual && !saving;

  // A piece is added only by the user's own act: Enter in the code box, the add button, or a scan. Never while typing.
  // The piece is looked up as it is added (never while typing). One that does not exist or was not sold is not added: its message shows under the code box
  // and the box keeps what was typed. The look-up is kept, so the piece's card reads it again at once.
  const addPiece = async (scanned?: string) => {
    if (adding) return;
    const r = readPieceCode(tr, scanned ?? piece);
    const fail = (text: string) => setErrs((o) => ({ ...o, pieceCode: text }));
    if (!r.code) { fail(r.error ?? fe(tr, "required")); return; }
    if (pieces.some((p) => p.toLowerCase() === r.code.toLowerCase())) { fail(L("هذه القطعة مضافة بالفعل.", "This piece is already added.")); return; }
    if (pieces.length >= PIECES_MAX) { fail(L(`لا يزيد المرتجع عن ${PIECES_MAX} قطعة.`, `A return holds at most ${PIECES_MAX} pieces.`)); return; }
    setAdding(true);
    let found: Row | null = null, failed = false;
    try {
      const data = await qc.fetchQuery({ queryKey: ["piece-look-up", r.code], queryFn: () => lookUp(r.code), staleTime: 30_000, retry: false });
      found = data?.kind === "piece" ? data : null;
    } catch (e) { failed = !(e instanceof ApiFailure && e.status === 404); }
    setAdding(false);
    if (failed) { fail(L("تعذّر البحث عن القطعة. حاول من جديد.", "Could not look the piece up. Try again.")); return; }
    if (!found) { fail(L("لا توجد قطعة بهذا الكود.", "No piece has this code.")); return; }
    if (!found.sold) { fail(L("هذه القطعة لم تُبع، فلا يمكن إرجاعها.", "This piece was not sold, so it cannot be returned.")); return; }
    edited();
    setPieces((o) => (o.includes(r.code) ? o : [...o, r.code]));
    setPiece("");
    setErrs((o) => { const n = { ...o }; delete n.pieceCode; delete n.pieces; delete n.sum; return n; });
  };
  const removePiece = (code: string) => {
    edited();
    setPieces((o) => o.filter((p) => p !== code));
    setErrs((o) => { const n = { ...o }; delete n[`piece:${code}`]; delete n.pieces; delete n.sum; return n; });
  };

  const submit = async () => {
    if (saving) return;
    if (!navigator.onLine) { toast(t("common", "offline"), { error: true }); return; }
    setGeneral(""); setAbove(false);
    const e: Record<string, string> = {};
    if (!branchId) e.branchId = fe(tr, "required");
    if (!DAY.test(date)) e.date = sg(tr, "dateInvalid");
    else if (isUser && date > today()) e.date = fe(tr, "invalid");        // a User cannot date a return after today (the backend refuses it too)
    if (pieces.length === 0) e.pieceCode = fe(tr, "required");
    else if (blocked) e.pieces = L("احذف القطع التي لم تُبَع أو غير الموجودة قبل الحفظ، وانتظر انتهاء التحميل.", "Remove the pieces that were not sold or do not exist before saving, and wait for loading to finish.");
    if (!edit) { const rules = customerRules(tr); for (const k of ["customerPhone", "customerName", "nationalId", "passportNumber"]) { const m = rules[k](String(cust[k] ?? "").trim(), cust); if (m) e[k] = m; } }
    if (refundShown) Object.assign(e, payErrorTexts(tr, payCodes, rt("refundRequired")));
    if (refundShown && !blocked && notEqual && !Object.keys(payCodes).length) e.sum = mustEqual(requiredTotal!, paidNow);   // not higher and not lower: the server refuses it too   // the refund block shows only once branch, date and a piece are right: an error nobody can see is never counted
    setErrs(e);
    if (Object.keys(e).length) { setGeneral(t("common", "couldNotSave", { count: Object.keys(e).length })); revealFirstError(); return; }
    setSaving(true);
    const refund = { ...(cash.trim() !== "" ? { cashRefund: typedPiastres(cash.trim()) } : {}), bankPayments: sentBanks(banks) };
    const customer = { customerPhone: cust.customerPhone.trim(), customerName: cust.customerName.trim(), ...(cust.nationalId.trim() ? { nationalId: cust.nationalId.trim() } : {}), ...(cust.passportNumber.trim() ? { passportNumber: cust.passportNumber.trim() } : {}) };
    const body = edit ? refund : { branchId, date, pieceCodes: pieces, ...customer, ...refund };   // an edit sends only the refund
    try {
      const saved = await api(edit ? `/returns/${edit.id}` : "/returns", { method: edit ? "PUT" : "POST", body, saveKey: saveKey.current });
      saveKey.current = newSaveKey();
      toast(rt("savedNumber", { code: code6(saved.returnNumber) }));
      reload();
    } catch (x) {
      setSaving(false);
      if (!(x instanceof ApiFailure)) { setGeneral(L("حدث خطأ. حاول مرة أخرى.", "Something went wrong. Try again.")); return; }
      const key = x.error.message, texts = backendFieldErrors(x.error, tr), own: Record<string, string> = {};
      if (key === "refundAboveLinePrice") setAbove(true);
      else if (key === "pieceNotReturnable") { const code = String(x.error.values?.pieceCode ?? ""); if (code) own[`piece:${code}`] = rt("pieceNotReturnable"); else own.pieces = rt("pieceNotReturnable"); }
      else if (key === "refundNotReturnTotal") own.sum = mustEqual(Number(x.error.values?.total ?? 0), Number(x.error.values?.refund ?? 0));
      else for (const f of (x.error.fields as any[]) ?? []) {
        const payKey = paymentKeyOf(f.field, banks, "cashRefund");
        if (payKey) own[payKey] = payKey === "sum" && f.message === "required" ? rt("refundRequired") : texts[f.field];
        else if (["branchId", "date", "customerPhone", "customerName", "nationalId", "passportNumber"].includes(f.field)) own[f.field] = texts[f.field];
        else if (f.field === "pieceCodes") own.pieces = texts[f.field];
      }
      if (key !== "refundAboveLinePrice" && !Object.keys(own).length) setGeneral(errorText(x.error));   // no field named: say it once
      setErrs(own); revealFirstError();
    }
  };
  // ── draw (Hallmark kit, the sales invoice's pattern: white cards with group labels, facts as rows, Save in the floating bar) ──
  const errLine = (x: ReactNode) => <p role="alert" data-field-error className="text-meta font-medium text-danger">{x}</p>;
  const warn = (body: ReactNode) => <div data-field-error><Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />} live>{body}</Banner></div>;
  const fact = (k: ReactNode, v: ReactNode, id?: string) => <ListRow label={k}><span dir="ltr" id={id} className="block text-end tabular-nums text-label">{v === "" || v === null || v === undefined ? "—" : v}</span></ListRow>;
  const num = edit ? code6(edit.returnNumber) : next !== undefined ? code6(next) : chooseBranch ? t("common", "chooseBranchForNumber") : "";
  const left = requiredTotal === null ? null : requiredTotal - paidNow;

  return (
    <form id="ret" className="hallmark" noValidate aria-busy={saving} onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div id="banners" className="mb-3 grid gap-2 empty:hidden">
        {above && warn(<b>{rt("refundAboveLinePrice")}</b>)}
        {general && warn(<b>{general}</b>)}
      </div>
      <div className="grid max-w-[920px] gap-4 pb-4">
        <Group title={edit ? <span className="flex items-center gap-2">{t("common", "edit")} <Chip><span dir="ltr">{code6(edit.returnNumber)}</span></Chip></span> : L("رقم المرتجع", "Return number")}>
          <div id="system">{fact(rt("returnNumber"), num)}</div>
          {edit && <div id="detailsFixed">
            {fact(sg(tr, "branch"), <span dir="auto">{branches.find((x) => x.id === branchId)?.branchName ?? ""}</span>)}
            {fact(rt("date"), date)}
          </div>}
        </Group>

        {!edit && <div id="detailsGrid"><Group title={L("العملية", "Operation")}>
          <div className="grid gap-4 p-3">
            <div className="flex flex-wrap items-start gap-4">
              <div className="w-56 max-w-full" data-k="branchId" data-err={errs.branchId ? "" : undefined}>
                <Field label={`${sg(tr, "branch")} *`} htmlFor="branchId" error={errs.branchId}>
                  <Select id="branchId" options={branches.map((x) => ({ value: String(x.id), label: x.branchName }))} value={branchId} invalid={!!errs.branchId} placeholder={L("اختار الفرع", "Choose the branch")} onChange={(v) => { edited(); setBranchId(v); }} />
                </Field></div>
              <div className="w-44 max-w-full [&_input]:h-8 [&_input]:rounded-full [&_input]:bg-fill [&_input]:px-3.5" data-k="date" data-err={errs.date ? "" : undefined}>
                <Field label={`${rt("date")} *`} htmlFor="f-date-btn" error={errs.date}>
                  <DatePicker id="f-date" name="date" value={date} onChange={(v) => { edited(); setDate(v || date); }} max={isUser ? today() : undefined} required />
                </Field></div>
            </div>
            <div data-k="pieceCode" data-err={errs.pieceCode ? "" : undefined}>
              <Field label={`${rt("pieceCode")} *`} htmlFor="pc" error={errs.pieceCode}
                hint={L("اكتب كود القطعة المباعة المرتجعة ودوس Enter، أو امسحه بالكاميرا. كل قطعة ليها كارتها.", "Type the code of a sold piece coming back and press Enter, or scan it. Every piece gets its own card.")}>
                <div className="flex flex-wrap items-center gap-2">
                  <Input id="pc" dir="ltr" maxLength={20} autoComplete="off" value={piece} aria-invalid={!!errs.pieceCode} className="!w-64 max-w-full font-mono" placeholder={L("اكتب الكود أو امسحه", "Type or scan the code")}
                    onChange={(e) => { setPiece(e.target.value); setErrs((o) => { if (!o.pieceCode) return o; const n = { ...o }; delete n.pieceCode; return n; }); }}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addPiece(); } }} />
                  <Button id="add-piece" size="sm" variant="soft" pending={adding} icon={<Icons.Plus aria-hidden />} onClick={() => addPiece()}>{L("ضيف القطعة", "Add the piece")}</Button>
                  <Button id="scan-piece" size="sm" variant="soft" icon={<Icons.Camera aria-hidden />} onClick={() => setScanning(true)}>{t("gold-sales", "pieceLookUp.scanWithCamera")}</Button>
                </div>
              </Field>
              {scanning && <PieceScanner label={rt("pieceCode")} onClose={() => setScanning(false)} onCode={(c) => { setScanning(false); addPiece(c); }} />}
            </div>
          </div>
        </Group></div>}

        <Group title={<span>{L("القطع المرتجعة", "Pieces coming back")} <span className="meta">{infos.length}</span></span>}>
          {infos.length === 0 && <div id="noPieces" className="meta px-3 py-3">{L("ضيف كود قطعة مباعة عشان تبدأ.", "Add a sold piece's code to start.")}</div>}
          {infos.map((info, n) => (
            <div id={n === 0 ? "sec-piece" : undefined} key={info.code} data-piece-card={info.code} className="grid gap-2 border-t border-line px-3 py-2 first:border-t-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="grid min-w-0 gap-1">
                  <span className="flex flex-wrap items-center gap-2">
                    {infos.length > 1 && <span className="meta tabular-nums">{n + 1}</span>}
                    <b dir="ltr" className="font-mono font-semibold">{info.code}</b>
                    {info.found && <span className="text-label">{info.found.itemName}</span>}
                    {info.loading && <Chip>{t("common", "loading")}</Chip>}
                    {info.unknown && <Chip tone="amber"><span id="piece-unknown">{L("مفيش قطعة بالكود ده", "No piece has this code")}</span></Chip>}
                    {!edit && info.found && !info.sold && <Chip tone="amber">{L("مش مباعة", "Not sold")}</Chip>}
                  </span>
                  {info.found && <span className="flex flex-wrap items-center gap-1.5" id={n === 0 ? "pieceDetails" : undefined}>
                    <Chip><span dir="ltr">{info.found.karat}</span></Chip>
                    <Chip>{L("الوزن", "Weight")} <span dir="ltr">{milligramsText(info.found.weight)}</span></Chip>
                    <Chip>{L("سعر الشراء للجرام", "Buy price per gram")} <span dir="ltr">{info.found.buyPricePerGram === null ? "—" : piastresText(info.found.buyPricePerGram)}</span></Chip>
                    <Chip>{L("الكاش باك للجرام", "Cashback per gram")} <span dir="ltr">{info.found.cashbackPerGram === null ? "—" : piastresText(info.found.cashbackPerGram)}</span></Chip>
                    {info.sale && <Chip>{L("فاتورة", "Invoice")} <span dir="ltr" id={n === 0 ? "piece-invoice" : undefined}>{code6(info.sale.documentNumber)}</span></Chip>}
                    {info.sale && <Chip>{L("العميل", "Customer")} <span id={n === 0 ? "piece-customer" : undefined}>{info.sale.customerName || "—"}</span></Chip>}
                  </span>}
                </div>
                <span className="flex items-center gap-2">
                  <b dir="ltr" className="tabular-nums" id={n === 0 ? "piece-total" : undefined} aria-label={rt("refundTotal")}>{info.total === null ? "—" : piastresText(info.total)}</b>
                  {!edit && <Button size="sm" variant="quiet" iconOnly data-rmpiece={info.code} label={L(`شيل القطعة ${info.code}`, `Remove piece ${info.code}`)} icon={<Icons.Trash2 aria-hidden />} onClick={() => removePiece(info.code)} />}
                </span>
              </div>
              {info.found?.cashbackPerGram === null && <span className="meta">{L("مفيش كاش باك محفوظ للصنف ده، فالإجمالي من غيره.", "This item has no cashback saved, so the total is without it.")}</span>}
              {info.found?.buyPricePerGram === null && <span className="meta">{L("مفيش سعر شراء للعيار ده في أسعار النهارده.", "There is no buy price for this karat in today's prices.")}</span>}
              {/* a piece never sold (or already back in stock) cannot be returned; its price is NOT in the total. On a saved return the piece is back in stock by design. */}
              {!edit && info.found && !info.sold && warn(L("القطعة دي متباعتش، فمينفعش ترجع. مش داخلة في الإجمالي؛ شيلها قبل الحفظ.", "This piece was not sold, so it cannot be returned. It is not in the total; remove it before saving."))}
              {errs[`piece:${info.code}`] && errLine(errs[`piece:${info.code}`])}
            </div>
          ))}
          {errs.pieces && <div className="px-3 pb-3">{errLine(errs.pieces)}</div>}
        </Group>

        {!edit && <Group title={L("العميل", "Customer")}>
          <div className="p-3" data-k="customer"><CustomerBoxes tr={tr} v={cust} set={setCustomer} errors={errs} /></div>
        </Group>}

        {refundShown && (
          <div id="sec-refund" className="grid gap-4">
            <Group title={rt("refund")}>
              <div className="p-3">
                <HmPaymentBlock tr={tr} cashName="cashRefund" cashLabel={rt("cashRefund")} sumLabel={L("المدفوع", "Paid")} total={requiredTotal ?? undefined} cash={cash} onCash={(v) => { edited(); setCash(v); setErrs(withoutPayErrors); }}
                  banks={banks} onBanks={(b) => { edited(); setBanks(b); setErrs(withoutPayErrors); }} accounts={accountOptions(accounts)} errors={errs} />
              </div>
            </Group>
            {requiredTotal !== null && <Group title={sg(tr, "amounts")}>
              <div id="ret-total">{fact(rt("refundTotal"), <b data-summary className="font-semibold">{piastresText(requiredTotal)}</b>)}</div>
              {fact(L("المدفوع", "Paid"), piastresText(paidNow))}
              <div id="ret-left">{fact(left! < 0 ? L("زيادة", "Over") : L("المتبقي", "Remaining"), <b data-summary className={`font-semibold ${left !== 0 ? "text-amber" : ""}`}>{piastresText(Math.abs(left!))}</b>)}</div>
            </Group>}
          </div>
        )}
      </div>

      {refundShown && (
        <ActionBar label={L("الإجمالي والحفظ", "Total and save")}
          summary={<span className="flex items-baseline gap-1.5"><span className="meta">{rt("refundTotal")}</span><b dir="ltr" className="text-title font-bold tabular-nums">{requiredTotal === null ? "—" : piastresText(requiredTotal)}<small className="ms-1 text-meta font-medium text-tertiary">EGP</small></b></span>}>
          {!may && <span className="meta max-w-56" role="status">{saving ? t("common", "savingNote") : blocked ? L("شيل القطع اللي مش مباعة واستنى التحميل.", "Remove the unsold pieces and wait for loading.") : L("المسترد لازم يساوي الإجمالي.", "The refund must equal the total.")}</span>}
          <Button id="cancelRet" variant="soft" onClick={close}>{t("common", "cancel")}</Button>
          <Button id="sec-save" variant="primary" type="submit" pending={saving} aria-disabled={!may} className={may ? undefined : "opacity-60"} icon={<Icons.Check aria-hidden />}>{saving ? t("common", "saving") : t("common", "save")}</Button>
        </ActionBar>
      )}
    </form>
  );
}
