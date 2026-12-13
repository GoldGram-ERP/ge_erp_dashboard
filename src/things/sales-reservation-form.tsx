"use client";
// The new reservation, one workspace page (forms.create.display "page" + custom). Ported from docs/nav-preview/app/things/sales-reservations-form.js.
// details (branch, date, seller) -> customer -> items (item, quantity; the price is the system's) -> payment (paid in full) -> save.
// A reservation records no gold and moves no stock. Each line is priced by the backend at the gold price in force on the reservation date
// (GET /reservations/line-price, the same formula as a sale: issue #166), read only here; the Save prices it again and refuses a typed price.
// Money is whole piastres. Cash discount: base = the lines' workmanship; sent only when typed.
// With a `row` (issue #175) it is the EDIT of that reservation: the branch, date and number are shown and stay; the rest is filled in and saved with PUT.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import type { CustomFormProps, Row } from "@/lib/engine-types";
import { ItemPicker } from "@/components/fields/ItemPicker";
import { backendFieldErrors } from "@/lib/fields";
import { latinNumber, piastresInput, piastresText, today, typedPiastres } from "@/lib/format";
import { passportText } from "@/lib/phone";
import { useMe } from "@/lib/session";
import { DatePicker } from "@/components/fields/DatePicker";
import { toast } from "@/components/engine";
import { ActionBar, Banner, Button, Chip, Field, Group, Icons, Input, Row as ListRow, Select, Skeleton } from "@/components/hallmark";
import { HmTotals } from "@/components/ui/HmTotals";
import { HmBreakdown, HmDiscountBox, HmPaymentBlock, HmPriceButton } from "@/components/ui/HmPaymentBlock";
import { HmCustomerBoxes } from "@/components/ui/HmCustomerBoxes";
import { LINES_MAX, makingBase, paymentErrors, paymentKeyOf, readDiscount, sentBanks, totalsOf, type Bank } from "./sales-invoices-math";
import { allPages, code6, customerRules, fe, idClash, latestPrice, mayDiscount, sg, type DiscountKind } from "./sales-form-parts";
import { revealFirstError } from "@/lib/submit-guard";
import { accountOptions, blankBank, payErrorTexts, withoutPayErrors } from "./payment-block";
import { HmReceiverFields } from "@/components/fields/HmReceiverFields";
import { checkReceiver, receiverBody, receiverStateOf, type ReceiverErrors } from "@/lib/receiver";
import { pricePerGram, typedHundredths } from "./item-math";
import { useDeliveryPrices } from "@/components/fields/DeliveryGovernorate";
import { governorateName } from "@/lib/governorates";

const PIECES_MAX = 100;       // pieces on one reservation, all items together (dashboard and backend agree)
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
type Line = { itemId: string; quantity: string };
const blankLine = (): Line => ({ itemId: "", quantity: "1" });
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const qOf = (l: Line) => { const s = latinNumber(l.quantity); const n = /^\d{1,3}$/.test(s) ? Number(s) : 0; return n >= 1 && n <= PIECES_MAX ? n : undefined; };
// One line's price from the backend: ok (its answer), or why not ("incomplete" | "invalid" | "noGoldPriceToday" | "failed").
type Priced = { ok: Row } | { why: string } | { loading: true };
const keyOf = (l: Line, date: string) => (l.itemId && qOf(l) && DAY.test(date) ? `${l.itemId}|${qOf(l)}|${date}` : "");

// `onSaved` (owner, 2026-11-26): the new sales invoice shows this form for its Reservation choice and takes the saved reservation from here.
// `docKind` "delivery" (owner, 2026-12-13): the same form for a delivery: its governorate, whose price is added to the total and paid with the items.
export function ReservationForm({ close, reload, tr, row, onSaved, docKind = "reservation" }: CustomFormProps & { onSaved?: (saved: Row) => void; docKind?: "reservation" | "delivery" }) {
  const { t, L } = tr;
  const rm = (k: string, v?: Record<string, string>) => t("gold-sales", `reservations.${k}`, v);
  const { data: me } = useMe();
  const isUser = me?.userType === "user";
  const may = me ? mayDiscount(me) : false;
  const edit = row?.id ? row : null;   // a saved reservation: the form starts with its values
  const delivering = (edit?.kind ?? docKind) === "delivery";
  const [governorate, setGovernorate] = useState<string>(edit?.deliveryGovernorate ?? "");
  const delivery = useDeliveryPrices(delivering);
  const savedFee = Number(edit?.totals?.deliveryFee ?? 0);
  // The saved governorate is offered even when the list no longer prices it; the price is the list's, never typed.
  const govRows = edit?.deliveryGovernorate ? [{ governorate: edit.deliveryGovernorate as string, pricePiastres: savedFee }, ...delivery.prices.filter((p) => p.governorate !== edit.deliveryGovernorate)] : delivery.prices;
  const fee = !delivering ? undefined : (govRows.find((p) => p.governorate === governorate)?.pricePiastres ?? 0);
  const noGovernorate = delivering && !govRows.some((p) => p.governorate === governorate);

  const [branches, setBranches] = useState<Row[]>([]);
  const [users, setUsers] = useState<Row[]>([]);
  const [items, setItems] = useState<Row[]>([]);
  const [accounts, setAccounts] = useState<Row[]>([]);
  const [branchId, setBranchId] = useState<string>(edit?.branchId ?? me?.branchId ?? "");
  const [employeeId, setEmployeeId] = useState<string>(edit?.employeeId ?? me?.id ?? "");
  const [date, setDate] = useState<string>(edit ? String(edit.date).slice(0, 10) : today());
  const [cust, setCust] = useState<Record<string, string>>({ customerPhone: edit?.customerPhone ?? "", customerName: edit?.customerName ?? "", nationalId: edit?.nationalId ?? "", passportNumber: edit?.passportNumber ?? "" });
  const [receiver, setReceiver] = useState(() => receiverStateOf(edit));   // another receiver (owner, 2026-12-01)
  const [receiverErr, setReceiverErr] = useState<ReceiverErrors>({});
  const [lines, setLines] = useState<Line[]>(edit?.lines?.length ? edit.lines.map((l: Row) => ({ itemId: l.itemId, quantity: String(l.quantity) })) : [blankLine()]);
  const [priced, setPriced] = useState<Record<string, Priced>>({});
  const [how, setHow] = useState(-1);   // the line whose price breakdown is open
  const [cash, setCash] = useState<string>(edit && edit.cash > 0 ? piastresInput(edit.cash) : "");
  const [banks, setBanks] = useState<Bank[]>(edit?.bankPayments?.length ? edit.bankPayments.map((p: Row) => ({ bankAccountId: p.bankAccountId, amount: piastresInput(p.amount) })) : [blankBank()]);
  const [kind, setKind] = useState<DiscountKind>("amount");
  const [disc, setDisc] = useState<string>(edit && edit.cashDiscount > 0 ? piastresInput(edit.cashDiscount) : "");   // saved as an amount of piastres
  const [price, setPrice] = useState<Row | null | undefined>(undefined);
  const [next, setNext] = useState<number | undefined>();
  const [chooseBranch, setChooseBranch] = useState(false);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState("");
  const [rootErr, setRootErr] = useState("");
  const [short, setShort] = useState(false);
  const [payRefusal, setPayRefusal] = useState<{ total: number; paid: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [shown, setShown] = useState({ customer: Boolean(edit), items: Boolean(edit), payment: Boolean(edit) });   // an edit shows every section at once
  const saveKey = useRef(newSaveKey());
  const touch = () => { saveKey.current = newSaveKey(); setShort(false); setPayRefusal(null); setRootErr(""); };

  // start
  useEffect(() => {
    (async () => {
      const [b, u, i, a] = await Promise.all([allPages("/branches").catch(() => []), isUser ? [] : allPages("/users").catch(() => []), allPages("/items").catch(() => []), allPages("/bank-accounts").catch(() => [])]);
      setBranches(b); setUsers(u); setAccounts(a);
      setItems(i.filter((x) => x.isCoded !== false && !x.deletedAt));    // an item not coded yet is hidden (the backend refuses it)
      if (!branchId && me) {
        // The branch: a User's own; an Admin's own user-record branch; else the only one; else they pick.
        const own = isUser ? "" : (await api(`/users/${me.id}`).catch(() => null))?.branchId ?? "";
        setBranchId(own || (b.length === 1 ? b[0].id : ""));
      }
    })();
  }, [me?.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { latestPrice(date).then(setPrice).catch(() => setPrice(undefined)); }, [date]);
  useEffect(() => {
    if (edit) return;   // a saved reservation keeps its number
    const read = (b: string) => api("/document-numbers/next", { query: { documentType: delivering ? "delivery" : "reservation", branchId: b || undefined, year: date.slice(0, 4) } });
    read(branchId).catch((e) => { if (branchId && e instanceof ApiFailure && e.status === 403) return read(""); throw e; })
      .then((r) => { setNext(r.next); setChooseBranch(false); })
      .catch((e) => { setNext(undefined); setChooseBranch(e instanceof ApiFailure && e.status === 400 && ((e.error.fields ?? []) as { field: string }[]).some((f) => f.field === "branchId")); });
  }, [branchId, date, delivering]);
  // Each line's price, asked again whenever its item, count or the date changes (a short pause while typing the count).
  const wanted = lines.map((l) => keyOf(l, date)).filter((k) => k && !priced[k]);
  useEffect(() => {
    if (!wanted.length) return;
    const h = setTimeout(() => {
      for (const k of new Set(wanted)) {
        const [itemId, quantity, day] = k.split("|");
        setPriced((p) => ({ ...p, [k]: { loading: true } }));
        api("/reservations/line-price", { query: { itemId, quantity, date: day } })
          .then((ok) => setPriced((p) => ({ ...p, [k]: { ok } })))
          .catch((e) => setPriced((p) => ({ ...p, [k]: { why: e instanceof ApiFailure ? (e.status === 409 ? "noGoldPriceToday" : (e.error.fields as any[] ?? []).find((f) => f.field === "itemId")?.message ?? "failed") : "failed" } })));
      }
    }, 250);
    return () => clearTimeout(h);
  }, [wanted.join(",")]);   // eslint-disable-line react-hooks/exhaustive-deps

  const lineOf = (l: Line) => priced[keyOf(l, date)];
  const okOf = (l: Line) => { const p = lineOf(l); return p && "ok" in p ? p.ok : undefined; };
  const rows = lines.map(okOf).filter((x): x is Row => Boolean(x));
  const rules = customerRules(tr);
  const customerValid = !rules.customerPhone(cust.customerPhone.trim()) && !rules.customerName(cust.customerName.trim()) && !rules.nationalId(cust.nationalId.trim(), cust) && !rules.passportNumber(cust.passportNumber.trim(), cust);
  const detailsDone = Boolean(branchId && employeeId && DAY.test(date));
  const itemsDone = lines.length > 0 && rows.length === lines.length;
  const base = makingBase(rows);
  const d = may ? readDiscount(kind, disc, base) : { value: 0, invalid: false, tooBig: false, sent: undefined };   // base = the lines' workmanship
  const tot = totalsOf({ lines: rows, discount: d.value, cash, banks, delivery: fee, settled: Number(edit?.totals?.absorbedPiastres ?? 0), refund: Number(edit?.cashRefund ?? 0) });
  const need = { customer: detailsDone, items: detailsDone && customerValid, payment: detailsDone && customerValid && itemsDone };
  // Sections unlock in order and stay open once shown, but Items and Payment close again while the customer is not valid (owner, 2026-12-03):
  // a cleared National ID, or both IDs typed, hides them until it is fixed. Their values are kept.
  useEffect(() => { setShown((s) => (s.customer === (s.customer || need.customer) && s.items === (s.items || need.items) && s.payment === (s.payment || need.payment) ? s : { customer: s.customer || need.customer, items: s.items || need.items, payment: s.payment || need.payment })); }, [need.customer, need.items, need.payment]);
  const valid = customerValid && itemsDone && !noGovernorate && tot.total > 0 && tot.left === 0 && !d.invalid && !d.tooBig;

  const itemOf = (id: string) => items.find((i) => i.id === id);
  const setLine = (i: number, patch: Partial<Line>) => { touch(); setHow(-1); setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l))); };
  const whyText = (why: string) => (why === "incomplete" ? rm("itemIncomplete") : why === "invalid" ? rm("itemInvalid") : why === "noGoldPriceToday" ? sg(tr, "noGoldPriceForDay") : rm("linePriceFailed"));

  async function submit() {
    if (saving) return;
    if (!navigator.onLine) { toast(t("common", "offline"), { error: true }); return; }
    setGeneral(""); setPayRefusal(null); setRootErr("");
    const e: Record<string, string> = {};
    if (!branchId) e.branchId = fe(tr, "required");
    if (!employeeId) e.employeeId = fe(tr, "required");
    if (!DAY.test(date)) e.date = sg(tr, "dateInvalid");
    if (noGovernorate) e.deliveryGovernorate = fe(tr, "required");
    if (shown.customer) for (const k of ["customerPhone", "customerName", "nationalId", "passportNumber"]) { const r = rules[k](cust[k].trim(), cust); if (r) e[k] = r; }
    const seen = new Set<string>();
    lines.forEach((l, i) => {
      const p = lineOf(l);
      if (!l.itemId) e[`line${i}Item`] = fe(tr, "required");
      else if (seen.has(l.itemId)) e[`line${i}Item`] = fe(tr, "duplicateItem");
      else if (p && "why" in p) e[`line${i}Item`] = whyText(p.why);
      seen.add(l.itemId);
      if (!qOf(l)) e[`line${i}Quantity`] = String(l.quantity).trim() === "" ? fe(tr, "required") : rm("quantityInvalid");
    });
    const root = sum(lines.map((l) => qOf(l) ?? 0)) > PIECES_MAX ? rm("tooManyPieces") : "";
    Object.assign(e, payErrorTexts(tr, paymentErrors(cash, banks, "none", true)));
    const xErr = checkReceiver(tr, receiver);
    setReceiverErr(xErr);
    if (xErr.name) e.receiverName = xErr.name;
    if (xErr.nationalId) e.receiverNationalId = xErr.nationalId;
    setErrs(e); setRootErr(root);
    if (Object.keys(e).length || root) { setGeneral(t("common", "couldNotSave", { count: Object.keys(e).length + (root ? 1 : 0) })); revealFirstError(); return; }
    if (d.invalid || d.tooBig) { revealFirstError(); return; }
    if (!itemsDone) { setGeneral(rm("saveWaits")); revealFirstError(); return; }   // never a silent click
    if (tot.left !== 0) { setShort(true); revealFirstError(); return; }
    setSaving(true);
    const body = {
      ...(edit ? {} : { branchId, date }), employeeId,   // an edit never changes the branch or the date
      ...(delivering ? { deliveryGovernorate: governorate } : {}), ...(delivering && !edit ? { kind: "delivery" } : {}),
      customerName: cust.customerName.trim(), customerPhone: latinNumber(cust.customerPhone.trim()),
      nationalId: latinNumber(cust.nationalId.trim()) || undefined,
      passportNumber: passportText(cust.passportNumber) || undefined,
      ...receiverBody(receiver, Boolean(edit?.receiverName)),
      lines: lines.map((l) => ({ itemId: l.itemId, quantity: qOf(l) })),
      ...(cash !== "" ? { cash: typedPiastres(cash) } : {}),
      bankPayments: sentBanks(banks),
      ...(d.sent ? { cashDiscount: d.sent } : {}),   // only when typed
    };
    try {
      const saved = await api(edit ? `/reservations/${edit.id}` : "/reservations", { method: edit ? "PUT" : "POST", body, saveKey: saveKey.current });
      saveKey.current = newSaveKey();
      toast(delivering ? L(`تم حفظ التوصيل رقم ${code6(saved.reservationNumber)}`, `Delivery ${code6(saved.reservationNumber)} saved`) : rm("savedNumber", { code: code6(saved.reservationNumber) }));
      if (onSaved) onSaved(saved); else reload();
    } catch (err) { setSaving(false); refusal(err); }
  }
  function refusal(err: unknown) {
    if (!(err instanceof ApiFailure)) { setGeneral(L("حدث خطأ. حاول مرة أخرى.", "Something went wrong. Try again.")); return; }
    if (err.error.message === "noGoldPriceToday") { setGeneral(sg(tr, "noGoldPriceForDay")); return; }
    const v = err.error.values ?? {}, texts = backendFieldErrors(err.error, tr), e: Record<string, string> = {};
    let gen = "", root = "", pay: { total: number; paid: number } | null = null;
    for (const f of ((err.error.fields ?? []) as { field: string; message?: string }[])) {
      let r: RegExpExecArray | null;
      const payKey = paymentKeyOf(f.field, banks);
      if (f.field === "payments") pay = { total: Number(v.total ?? 0), paid: Number(v.paid ?? 0) };
      else if (f.field === "lines") root = rm("tooManyPieces");
      else if (payKey) e[payKey] = texts[f.field];
      else if ((r = /^lines\.(\d+)\.(itemId|quantity)$/.exec(f.field))) e[`line${r[1]}${r[2] === "itemId" ? "Item" : "Quantity"}`] = r[2] === "quantity" ? rm("quantityInvalid") : f.message === "duplicateItem" ? fe(tr, "duplicateItem") : whyText(f.message ?? "invalid");
      else if (f.field === "receiverName" || f.field === "receiverNationalId") { e[f.field] = texts[f.field]; setReceiverErr((prev) => ({ ...prev, [f.field === "receiverName" ? "name" : "nationalId"]: texts[f.field] })); }
      else if (["branchId", "employeeId", "date", "deliveryGovernorate", "customerName", "customerPhone", "nationalId", "passportNumber"].includes(f.field)) e[f.field] = texts[f.field];
      else gen = texts[f.field] ?? tr.errorText(err.error);
    }
    if (!Object.keys(e).length && !pay && !root && !gen) gen = tr.errorText(err.error);   // no field named: say it once
    setErrs(e); setPayRefusal(pay); setRootErr(root); setGeneral(gen); revealFirstError();
    if (pay || Object.keys(e).some((k) => k.startsWith("line"))) setPriced({});   // the item or the gold price may have changed: ask the prices again
  }

  // ── draw (Hallmark kit, the sales invoice's pattern: white cards with group labels, facts as rows, Save in the floating bar) ──
  const errLine = (x: ReactNode) => <p role="alert" data-field-error className="text-meta font-medium text-danger">{x}</p>;
  const warn = (body: ReactNode) => <div data-field-error><Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />} live>{body}</Banner></div>;
  const fact = (k: string, v: string) => <ListRow key={k} label={k}><span dir="ltr" className="block text-end tabular-nums text-label">{v || "—"}</span></ListRow>;
  const branchName = branches.find((b) => b.id === branchId)?.branchName ?? "";
  const saveStatus = saving ? t("common", "savingNote") : rm("saveWaits");

  return (
    <form id="rsv" className="hallmark" noValidate aria-busy={saving} onSubmit={(e) => { e.preventDefault(); submit(); }} onInput={() => { saveKey.current = newSaveKey(); }}>
      <div id="banners" className="mb-3 grid gap-2 empty:hidden">{general && warn(<b>{general}</b>)}</div>
      <div className="grid max-w-[920px] gap-4 pb-4">
        <Group title={edit ? <span className="flex items-center gap-2">{t("common", "edit")} <Chip><span dir="ltr">{code6(edit.reservationNumber)}</span></Chip></span> : L("الرقم وسعر الدهب", "Number and gold price")}>
          {price === null && <div className="p-3"><Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />}>{sg(tr, "noGoldPriceForDay")}</Banner></div>}
          {price === undefined && <div className="p-3"><Skeleton lines={2} /></div>}
          {fact(delivering ? L("رقم التوصيل", "Delivery number") : rm("reservationNumber"), edit ? code6(edit.reservationNumber) : next !== undefined ? code6(next) : chooseBranch ? t("common", "chooseBranchForNumber") : "")}
          {fact(sg(tr, "priceKarat"), price ? "21" : "")}{fact(sg(tr, "priceDate"), price ? String(price.date).slice(0, 10) : "")}{fact(sg(tr, "goldPrice21k"), price ? piastresText(price.sellPrice) : "")}
        </Group>

        <div id="sec-details"><Group title={rm("details")}>
          <div className="flex flex-wrap items-start gap-4 p-3">
            <div className="w-56 max-w-full" data-k="branchId" data-err={errs.branchId ? "" : undefined}>
              <Field label={`${sg(tr, "branch")} *`} htmlFor="branchId" error={errs.branchId}>
                {edit ? <Chip>{branchName || "—"}</Chip>
                  : <Select id="branchId" options={branches.map((b) => ({ value: String(b.id), label: b.branchName }))} value={branchId} invalid={!!errs.branchId} placeholder={L("اختار الفرع", "Choose the branch")} onChange={(v) => { touch(); setBranchId(v); }} />}
              </Field></div>
            <div className="w-44 max-w-full [&_input]:h-8 [&_input]:rounded-full [&_input]:bg-fill [&_input]:px-3.5" data-k="date" data-err={errs.date ? "" : undefined}>
              <Field label={`${rm("date")} *`} htmlFor="f-date" error={errs.date}>
                <DatePicker id="f-date" name="date" value={date} onChange={(v) => { touch(); setHow(-1); setDate(v || date); }} disabled={isUser || Boolean(edit)} required />
              </Field></div>
            <div className="w-56 max-w-full" data-k="employeeId" data-err={errs.employeeId ? "" : undefined}>
              <Field label={`${rm("employee")} *`} htmlFor="employeeId" error={errs.employeeId}>
                {isUser ? <Chip>{me?.name ?? "—"}</Chip>
                  : <Select id="employeeId" options={users.map((u) => ({ value: String(u.id), label: String(u.name ?? u.username ?? u.id) }))} value={employeeId} invalid={!!errs.employeeId} placeholder={L("اختار البائع", "Choose the seller")} onChange={(v) => { touch(); setEmployeeId(v); }} />}
              </Field></div>
            {delivering && <div className="w-64 max-w-full" data-k="deliveryGovernorate" data-err={errs.deliveryGovernorate ? "" : undefined}>
              <Field label={`${L("المحافظة", "Governorate")} *`} htmlFor="deliveryGovernorate-btn" error={errs.deliveryGovernorate}
                hint={delivery.failed ? L("مقدرناش نقرا أسعار التوصيل.", "Could not read the delivery prices.")
                  : delivery.loaded && govRows.length === 0 ? L("مفيش محافظة ليها سعر. ضيفها من صفحة أسعار التوصيل.", "No governorate has a price yet. Add it on the Delivery charges page.")
                  : L("سعر التوصيل بيتضاف على الإجمالي.", "The delivery price is added to the total.")}>
                <Select id="deliveryGovernorate-btn" options={govRows.map((g) => ({ value: g.governorate, label: `${governorateName(g.governorate, tr.isAr)} · ${piastresText(g.pricePiastres)}` }))} value={governorate}
                  invalid={!!errs.deliveryGovernorate} disabled={saving} placeholder={L("اختار المحافظة", "Choose the governorate")}
                  onChange={(v) => { touch(); setGovernorate(v); setErrs(({ deliveryGovernorate: _gone, ...rest }) => rest); }} />
              </Field></div>}
          </div>
        </Group></div>

        {shown.customer && <div id="sec-customer"><Group title={sg(tr, "customer")}>
          <div className="grid gap-3 p-3"><HmCustomerBoxes tr={tr} v={cust} set={(k, val) => { touch(); setCust((c) => ({ ...c, [k]: val })); }} errors={{ ...errs, ...idClash(tr, cust) }} />
            {shown.items && !customerValid && <p className="meta" role="status" id="custNeeded">{L("كمّل بيانات العميل الأول: الرقم القومي أو الجواز، واحد بس منهم. الأصناف والدفع هيظهروا تاني بعدها.", "Complete the customer first: the National ID or the passport, only one of them. Items and payment come back after that.")}</p>}
            <HmReceiverFields value={receiver} onChange={(v) => { touch(); setReceiver(v); setReceiverErr({}); }} errors={receiverErr} disabled={saving} /></div>
        </Group></div>}

        {shown.items && customerValid && <div id="sec-items"><Group title={rm("items")}
          action={<Button size="sm" variant="soft" data-addline icon={<Icons.Plus aria-hidden />} aria-disabled={lines.length >= LINES_MAX} className={lines.length >= LINES_MAX ? "opacity-60" : undefined} onClick={() => { if (lines.length < LINES_MAX) setLines((ls) => [...ls, blankLine()]); }}>{rm("addItem")}</Button>}>
          <p className="meta px-3 pt-3">{rm("itemsNote")}</p>
          <div data-k="lines"><div id="lineRows">
            {lines.map((l, i) => {
              const it = itemOf(l.itemId), p = lineOf(l), ok = okOf(l);
              const parts = ok && it ? { perGram: pricePerGram({ sellPrice: ok.goldPrice21k, silverSellPrice: null }, String(it.karat)), weightMg: Number(it.weight ?? 0), workPerGram: typedHundredths(it.workmanshipValue) ?? BigInt(0), count: qOf(l) ?? 1 } : null;
              return (
                <div data-line={i} key={i} className="grid gap-2 border-t border-line px-3 py-3 first:border-t-0">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="w-64 max-w-full" data-k={`line${i}Item`} data-err={errs[`line${i}Item`] ? "" : undefined}>
                      <Field label={`${rm("itemNumber", { number: String(i + 1) })} *`} htmlFor={`it${i}`} error={errs[`line${i}Item`]}>
                        <ItemPicker id={`it${i}`} name={`it${i}`} items={items} value={l.itemId} placeholder={sg(tr, "choose")} onChange={(v) => setLine(i, { itemId: v })} />
                      </Field>
                      {it?.karat && <div className="mt-1" data-karat={i}><Chip><span dir="ltr">{it.karat}</span></Chip></div>}
                    </div>
                    <div data-k={`line${i}Quantity`} data-err={errs[`line${i}Quantity`] ? "" : undefined}>
                      <Field label={`${rm("quantity")} *`} htmlFor={`iq${i}`} error={errs[`line${i}Quantity`]}>
                        <Input id={`iq${i}`} data-q={i} dir="ltr" inputMode="numeric" maxLength={3} autoComplete="off" value={l.quantity} aria-invalid={!!errs[`line${i}Quantity`]} className="!w-20 text-end tabular-nums" onChange={(e) => setLine(i, { quantity: e.target.value })} />
                      </Field>
                    </div>
                    <div className="grid gap-1" data-k={`line${i}Price`}>
                      <span className="text-meta font-medium text-secondary" id={`ipl${i}`}>{rm("linePrice")}</span>
                      <output id={`ip${i}`} data-p={i} aria-labelledby={`ipl${i}`} aria-live="polite" className="flex min-h-8 items-center">
                        {ok && parts ? <HmPriceButton tr={tr} id={`l${i}`} price={ok.linePrice} parts={parts} open={how === i} onToggle={() => setHow(how === i ? -1 : i)} />
                          : p && "loading" in p ? <Chip>{t("common", "loading")}</Chip> : <span className="meta">—</span>}
                      </output>
                      {ok ? <span className="meta">{rm("priceOfDay", { date: String(ok.priceDate).slice(0, 10) })}</span>
                        : p && "why" in p ? errLine(whyText(p.why)) : <span className="meta">{rm("priceBySystem")}</span>}
                    </div>
                    {lines.length > 1 && <div className="ms-auto self-center"><Button size="sm" variant="quiet" iconOnly data-rmline={i} label={rm("removeItem", { number: String(i + 1) })} icon={<Icons.Trash2 aria-hidden />} onClick={() => { touch(); setErrs({}); setHow(-1); setLines((ls) => ls.filter((_, j) => j !== i)); }} /></div>}
                  </div>
                  {how === i && ok && parts && <HmBreakdown tr={tr} id={`l${i}`} parts={parts} price={ok.linePrice} />}
                </div>
              );
            })}
          </div>{rootErr && <div className="px-3 pb-3">{errLine(rootErr)}</div>}</div>
        </Group></div>}

        {shown.payment && customerValid && <div id="sec-payment" className="grid gap-4">
          <Group title={<span>{rm("payment")} <span className="meta">{rm("paymentNote")}</span></span>}>
            <div className="grid gap-4 p-3">
              <HmPaymentBlock tr={tr} total={tot.total + Number(edit?.cashRefund ?? 0)} cash={cash} onCash={(v) => { touch(); setCash(v); setErrs(withoutPayErrors); }} banks={banks} onBanks={(b) => { touch(); setBanks(b); setErrs(withoutPayErrors); }} accounts={accountOptions(accounts)} errors={errs} />
              <div data-k="cashDiscount">
                <Field label={sg(tr, "cashDiscount")} htmlFor="cashDiscount">
                  <HmDiscountBox tr={tr} may={may} kind={kind} disc={disc} onKind={(k) => { touch(); setKind(k); }} onDisc={(v) => { touch(); setDisc(v); }}
                    help={sg(tr, "cashDiscountHint", { max: piastresText(base) })} error={d.tooBig ? errLine(sg(tr, "cashDiscountAbove", { max: piastresText(base) })) : d.invalid ? errLine(sg(tr, "cashDiscountInvalid")) : null} />
                </Field>
              </div>
            </div>
          </Group>
          <HmTotals tr={tr} bar={tot} />
          <div id="payMsg" className="empty:hidden">{short && tot.left !== 0 ? errLine(tot.left > 0 ? sg(tr, "paidShort", { left: piastresText(tot.left) }) : sg(tr, "paidOver", { over: piastresText(-tot.left) }))
            : payRefusal ? warn(<b>{rm("paidInvalid", { paid: piastresText(payRefusal.paid), total: piastresText(payRefusal.total) })}</b>) : null}</div>
        </div>}
      </div>

      {shown.payment && customerValid && (
        <ActionBar label={L("الإجمالي والحفظ", "Total and save")}
          summary={<span className="flex items-baseline gap-1.5"><span className="meta">{L("الإجمالي", "Total")}</span><b dir="ltr" className="text-title font-bold tabular-nums">{piastresText(tot.total)}<small className="ms-1 text-meta font-medium text-tertiary">EGP</small></b></span>}>
          {!(valid && !saving) && <span className="meta max-w-56" role="status">{saveStatus}</span>}
          <Button id="cancelRsv" variant="soft" onClick={close}>{t("common", "cancel")}</Button>
          <Button id="sec-save" variant="primary" type="submit" pending={saving} aria-disabled={!valid || saving} className={valid && !saving ? undefined : "opacity-60"} icon={<Icons.Check aria-hidden />}>{saving ? t("common", "saving") : t("common", "save")}</Button>
        </ActionBar>
      )}
    </form>
  );
}
