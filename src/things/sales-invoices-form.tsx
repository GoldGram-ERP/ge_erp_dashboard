"use client";
import { Combobox } from "@/components/ui";
import { ActionBar, Banner, Button, ButtonLink, Chip, Field, Group, Icons, Input, Row as ListRow, Segmented, Select, Skeleton } from "@/components/hallmark";
import { HmTotals } from "@/components/ui/HmTotals";
import { HmBreakdown, HmDiscountBox, HmPaymentBlock, HmPriceButton } from "@/components/ui/HmPaymentBlock";
import { governorateName } from "@/lib/governorates";
// The new sales invoice, a workspace page. System values (number, gold price, date, branch, seller) are the system's and locked;
// steps unlock in order (type + branch -> pieces -> customer -> payment -> save); money is integer piastres.
// Also the invoice made from a reservation: /sales/invoices?reservation=<id> (the page then opens whole). Ported from sales-invoices-form.js.
// With a `row` (issue #175) it is the EDIT of that invoice: the number, date, branch, seller, type and price day stay; the customer, gift, pieces, payment and
// discount are filled in and saved with PUT. A new piece is priced at the invoice's own day (GET /piece-look-up?salesInvoiceId=). On an invoice made from a
// reservation the customer and prices are the reservation's: the pieces must be its items again and the payment is what is left.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import type { CustomFormProps, Row } from "@/lib/engine-types";
import { latinNumber, milligramsText, piastresInput, piastresText, today, typedPiastres } from "@/lib/format";
import { isPhone, passportText } from "@/lib/phone";
import { backendFieldErrors } from "@/lib/fields";
import { useMe } from "@/lib/session";
import { noCounterSale } from "@/lib/actions";
import { FormFields, useFieldsForm } from "@/components/fields/useFieldsForm";
import { toast } from "@/components/engine";
import { revealFirstError } from "@/lib/submit-guard";
import { LINES_MAX, makingBase, paymentErrors, paymentKeyOf, readDiscount, sentBanks, totalsOf, type Bank } from "./sales-invoices-math";
import { PIECE_CODE, allPages, checkedCustomer, code6, customerFields, customerNameOf, fe, latestPrice, mayDiscount, sg, type DiscountKind } from "./sales-form-parts";
import { accountOptions, blankBank, payErrorTexts, withoutPayErrors } from "./payment-block";
import { pricePerGram } from "./item-math";
import { Link as NavLink } from "@/i18n/navigation";
import { useDeliveryPrices } from "@/components/fields/DeliveryGovernorate";
import { HmGiftFields, checkRecipient, type Recipient, type RecipientErrors } from "./sales-gift";
import { PieceScanner } from "./piece-scanner";
import { firstAvailablePiece } from "@/lib/pieces";
import { stockMapOf, useItems } from "@/lib/items";
import { useQuery } from "@tanstack/react-query";
import { ItemPicker } from "@/components/fields/ItemPicker";
import { HmReceiverFields } from "@/components/fields/HmReceiverFields";
import { checkReceiver, receiverBody, receiverStateOf, type ReceiverErrors } from "@/lib/receiver";

type Line = Row;
const fills = (line: Row, piece: Row) => line.itemName === piece.itemName && line.karat === piece.karat;

export function SalesInvoiceForm({ close, reload, tr, row, fixedType }: CustomFormProps & { fixedType?: "shipping" }) {
  const { t, L, errorText } = tr;
  const m = (k: string, v?: Record<string, string | number>) => sg(tr, k, v);
  const { data: me } = useMe();
  const isUser = me?.userType === "user";
  const edit = row?.id ? row : null;   // a saved invoice: the form starts with its values
  const reservationId: string = edit ? (edit.reservation?.id ?? "") : typeof location === "undefined" ? "" : new URLSearchParams(location.search).get("reservation") ?? "";

  // From a reservation the type is حجز and cannot be changed (owner, 2026-11-26): the backend saves it so.
  const [type, setType] = useState<string>(edit?.invoiceType ?? (reservationId ? "reservation" : fixedType ?? ""));
  // The call center makes تسليم only here (owner, 2026-12-01), so it is chosen for them.
  const noSale = noCounterSale(me);
  useEffect(() => { if (!edit && !reservationId && !fixedType && noSale) setType("delivery"); }, [edit, reservationId, fixedType, noSale]);
  const [branchId, setBranchId] = useState<string>(edit?.branchId ?? me?.branchId ?? "");
  const [branchName, setBranchName] = useState("");
  const [branches, setBranches] = useState<Row[]>([]);
  const [pickBranch, setPickBranch] = useState(false);
  const [accounts, setAccounts] = useState<Row[]>([]);
  const [price, setPrice] = useState<Row | null | undefined>(edit ? { date: edit.priceDate, sellPrice: edit.goldPrice21k, silverSellPrice: null } : undefined);   // an edit shows the invoice's own price
  const [next, setNext] = useState<number | undefined>();
  const [chooseBranch, setChooseBranch] = useState(false);
  const [lines, setLines] = useState<Line[]>(edit ? (edit.lines as Row[]).map((l) => ({ pieceCode: l.pieceCode, itemName: l.itemName, karat: l.karat, weight: l.weight, weight24Mg: l.weight24Mg, pricePerGram24: l.pricePerGram24, goldValue: l.goldValue, makingCharge: l.makingCharge, makingChargePerGram: l.makingChargePerGram, linePrice: l.linePrice })) : []);
  const [lineErr, setLineErr] = useState<Record<string, string>>({});
  const [pc, setPc] = useState("");
  const [scanning, setScanning] = useState(false);
  const [pcErr, setPcErr] = useState("");
  const [seeking, setSeeking] = useState("");
  const [wantedItem, setWantedItem] = useState("");   // the item picked to take its first free piece
  const { items: allItems } = useItems({ active: true });
  // The branch's stock per item, as on the desk (owner, 2026-12-07): its tags and filter, and an item without stock cannot be picked. Not heard: nothing is blocked.
  const stockAnswer = useQuery({ queryKey: ["sales-desk-item-stock", branchId], enabled: Boolean(branchId), staleTime: 15_000, queryFn: () => api("/sales-desk/item-stock", { query: { branchId } }) });
  const stock = stockMapOf(stockAnswer.data);
  const [choices, setChoices] = useState<Row[]>([]);
  const [adding, setAdding] = useState(false);
  const [cash, setCash] = useState<string>(edit && edit.cash > 0 ? piastresInput(edit.cash) : "");
  const [banks, setBanks] = useState<Bank[]>(edit?.bankPayments?.length ? (edit.bankPayments as Row[]).map((p) => ({ bankAccountId: p.bankAccountId, amount: piastresInput(p.amount) })) : [blankBank()]);
  const [how, setHow] = useState("");   // the piece whose price breakdown is open
  const [kind, setKind] = useState<DiscountKind>("amount");
  const [disc, setDisc] = useState<string>(edit && !reservationId && edit.cashDiscount > 0 ? piastresInput(edit.cashDiscount) : "");   // saved as an amount of piastres
  const [made, setMade] = useState<Row | null>(null);
  const [gone, setGone] = useState(false);
  const [takenBy, setTakenBy] = useState<number | undefined>();
  const [mismatch, setMismatch] = useState<Row[] | null>(null);
  const [refused, setRefused] = useState(false);
  const [payRefusal, setPayRefusal] = useState<{ total: number; paid: number } | null>(null);
  const [general, setGeneral] = useState("");
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [short, setShort] = useState(false);
  const [gift, setGift] = useState(Boolean(edit?.isGift));
  const [recipient, setRecipient] = useState<Recipient>({ name: edit?.giftRecipientName ?? "", phone: edit?.giftRecipientPhone ?? "" });
  const [recipientErr, setRecipientErr] = useState<RecipientErrors>({});
  // Another receiver (owner, 2026-12-01): the saved one, or on a new invoice from a reservation the reservation's.
  const [receiver, setReceiver] = useState(() => receiverStateOf(edit));
  const [receiverErr, setReceiverErr] = useState<ReceiverErrors>({});
  const [saving, setSaving] = useState(false);
  const [governorate, setGovernorate] = useState<string>(edit?.deliveryGovernorate ?? "");
  const saveKey = useRef(newSaveKey());
  const edited = () => { saveKey.current = newSaveKey(); setShort(false); setPayRefusal(null); };

  const cust = useFieldsForm(checkedCustomer(tr, customerFields(tr, Boolean(made))), {});
  const custNow = cust.watch() as Record<string, string>;
  const reloadReservation = async () => {
    let r: Row | null = null, g = false;
    try { r = await api(`/reservations/${reservationId}`); g = Boolean(r?.deletedAt); } catch (e) { g = e instanceof ApiFailure && e.status === 404; }
    setMade(r); setGone(g);
    // The invoice of a delivery (owner, 2026-12-13) is a shipping invoice, at the governorate and price the delivery was paid with.
    if (r?.kind === "delivery") { setType("shipping"); setGovernorate(r.deliveryGovernorate ?? ""); }
    if (r && !edit) setReceiver(receiverStateOf(r));
    // The invoice made from a reservation sells the pieces it holds (issue #36): they are the lines, read with their prices; nothing is scanned here.
    if (r && !edit && r.pieces?.length) {
      const found = await Promise.all((r.pieces as Row[]).map((p) => api("/piece-look-up", { query: { pieceCode: p.pieceCode } }).catch(() => null)));
      setLines(found.flatMap((piece) => (piece && piece.kind === "piece" ? [{ pieceCode: piece.pieceCode, itemName: piece.itemName, karat: piece.karat, weight: piece.weight, weight24Mg: piece.weight24Mg, pricePerGram24: piece.pricePerGram24, goldValue: piece.goldValue, makingCharge: piece.makingCharge, makingChargePerGram: piece.makingChargePerGram, linePrice: piece.livePrice ?? piece.priceAfterDiscount ?? piece.priceBeforeDiscount ?? ((piece.goldValue ?? 0) + (piece.makingCharge ?? 0)) }] : [])));
    }
    if (r) {
      setBranchId(r.branchId);
      api(`/branches/${r.branchId}`).then((b) => setBranchName(b.branchName)).catch(() => {});
      cust.reset({ customerPhone: r.customerPhone ?? "", customerName: r.customerName ?? "", nationalId: r.nationalId ?? "", passportNumber: r.passportNumber ?? "" });
    }
  };

  // ── start ──
  useEffect(() => {
    if (!edit) latestPrice(today()).then(setPrice).catch(() => setPrice(undefined));   // the latest saved set up to today, always (an edit keeps the invoice's own)
    allPages("/bank-accounts").then(setAccounts).catch(() => {});
    if (edit) {   // a saved invoice: its branch name and, when it has none from a reservation, its customer
      api(`/branches/${edit.branchId}`).then((b) => setBranchName(b.branchName)).catch(() => {});
      if (!reservationId) cust.reset({ customerPhone: edit.customerPhone ?? "", customerName: edit.customerName ?? "", nationalId: edit.nationalId ?? "", passportNumber: edit.passportNumber ?? "" });
    }
    if (reservationId) { reloadReservation(); return; }
    if (edit) return;
    (async () => {
      try {
        let b = me?.branchId ?? "";
        if (!b && !isUser) b = (await api(`/users/${me!.id}`).catch(() => null))?.branchId ?? "";
        // An Admin starts on their own branch and may pick another; the Super admin picks one (one branch: nothing to pick).
        if (!isUser) { const all = await allPages("/branches"); setBranches(all); if (!b && all.length === 1) b = all[0].id; setPickBranch(all.length > 1); }
        setBranchId(b);
        if (b) setBranchName((await api(`/branches/${b}`)).branchName);
      } catch { /* the name only */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (edit) return;   // a saved invoice keeps its number
    const read = (b: string) => api("/document-numbers/next", { query: { documentType: "sales_invoice", branchId: b || undefined, year: today().slice(0, 4) } });
    read(branchId).catch((e) => { if (branchId && e instanceof ApiFailure && e.status === 403) return read(""); throw e; })
      .then((r) => { setNext(r.next); setChooseBranch(false); })
      .catch((e) => { setNext(undefined); setChooseBranch(e instanceof ApiFailure && e.status === 400 && (e.error.fields as any[] ?? []).some((f) => f.field === "branchId")); });
  }, [branchId]);
  useEffect(() => {
    if (pc.trim().length < 2) return;
    const h = setTimeout(() => api("/piece-choices", { query: { search: pc.trim(), branchId: branchId || undefined, page: 1 } }).then((r) => setChoices(r.items ?? [])).catch(() => {}), 250);
    return () => clearTimeout(h);
  }, [pc, branchId]);
  const phone = latinNumber(String(custNow.customerPhone ?? "").trim());
  useEffect(() => {   // the phone seen on an earlier invoice fills an empty name
    if (made || !isPhone(phone) || String(custNow.customerName ?? "").trim() !== "") return;
    customerNameOf(phone).then((n) => { if (n && String(cust.getValues("customerName") ?? "").trim() === "") cust.setValue("customerName", n); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone, made]);
  // Both IDs typed: say so on both boxes while typing, not only on Save (owner, 2026-12-03). Only one of the two is taken.
  const idNow = String(custNow.nationalId ?? "").trim(), passportNow = String(custNow.passportNumber ?? "").trim();
  const bothIds = !made && idNow !== "" && passportNow !== "";
  useEffect(() => {
    for (const k of ["nationalId", "passportNumber"]) {
      if (bothIds) cust.setError(k, { type: "idClash", message: fe(tr, "idOneOnly") });
      else if (cust.getFieldState(k).error?.type === "idClash") cust.clearErrors(k);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bothIds, idNow, passportNow]);

  // ── the numbers ──
  const base = makingBase(lines);
  // The server prices all the pieces at once and cuts the total to the piastre, no pound rounding (POST /sales-invoices/price), the way a Save checks the payments:
  // adding up the price each piece was shown alone gave 118,284 where the invoice is 118,286 (owner, 2026-11-09). Reservation invoices use the reservation's totals.
  const pricedKey = lines.map((l) => l.pieceCode).join("|");
  useEffect(() => {
    if (made || !pricedKey) return;
    let stale = false;
    api("/sales-invoices/price", { method: "POST", body: { pieceCodes: pricedKey.split("|"), ...(edit ? { salesInvoiceId: edit.id } : {}) } })
      .then((r) => { if (!stale) setLines((ls) => ls.map((l) => { const p = (r.lines as Row[]).find((x) => x.pieceCode === l.pieceCode); return p && (p.linePrice !== l.linePrice || p.goldValue !== l.goldValue || p.makingCharge !== l.makingCharge) ? { ...l, linePrice: p.linePrice, goldValue: p.goldValue, makingCharge: p.makingCharge } : l; })); })
      .catch(() => {});
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pricedKey, Boolean(made), edit?.id]);
  const d = made ? { value: made.totals.discount ?? 0, invalid: false, tooBig: false, sent: undefined } : mayDiscount(me!) ? readDiscount(kind, disc, base) : { value: 0, invalid: false, tooBig: false, sent: undefined };
  // A shipping invoice (owner, 2026-11-26) adds its governorate's price to the total; a saved one keeps the price it was saved with.
  const shipping = type === "shipping";
  const delivery = useDeliveryPrices(shipping && !edit && !made);
  // An invoice emptied by a change of branch (owner, 2026-11-29) takes its delivery price back when pieces are added again.
  const savedFee = Number((edit?.branchChange && !edit.lines?.length ? edit.branchChange.deliveryFee : edit?.totals?.deliveryFee) ?? 0);
  const fromDelivery = made?.kind === "delivery";   // the delivery was paid with its price: the reservation's totals already hold it
  const fee = !shipping ? undefined : fromDelivery ? Number(made!.totals.deliveryFee ?? 0) : edit ? savedFee : (delivery.prices.find((p) => p.governorate === governorate)?.pricePiastres ?? 0);
  const noGovernorate = shipping && !edit && !made && !delivery.prices.some((p) => p.governorate === governorate);
  const tot = totalsOf({ lines, discount: d.value, made, cash, banks, delivery: fee, settled: made ? 0 : Number(edit?.absorbedPiastres ?? 0), refund: made ? 0 : Number(edit?.cashRefund ?? 0) });
  const scannedOf = (ln: Row) => lines.filter((p) => fills(ln, p)).length;
  const allFilled = made ? made.lines.every((ln: Row) => scannedOf(ln) === ln.quantity) && lines.length === made.totals.quantity : true;
  const rules = checkedCustomer(tr);
  const customerValid = Boolean(made) || rules.every((f) => !f.validate?.(String(custNow[f.name] ?? "").trim(), custNow));   // all the fields: the National ID or the passport is enough
  const showPieces = Boolean(made) || (Boolean(type) && Boolean(branchId));
  const showCustomer = Boolean(made) || lines.length > 0;
  const showPayment = Boolean(made) || (lines.length > 0 && customerValid);
  const open = !reservationId || Boolean(made && !gone && (!made.salesInvoiceId || made.salesInvoiceId === edit?.id) && takenBy === undefined);   // an edit may keep the reservation its own invoice took
  // A new invoice from a reservation uses the pieces it holds: it waits until every line has all its pieces, and has no piece box (issue #36).
  const fromHolds = Boolean(made) && !edit;
  const waitsForPieces = fromHolds && !made!.piecesComplete;
  const may = open && lines.length > 0 && allFilled && tot.left === 0 && !saving && !d.invalid && !d.tooBig && !waitsForPieces && !noGovernorate;
  const nothingToPay = Boolean(made) && made!.totals.remaining + (fromDelivery ? 0 : (fee ?? 0)) === 0;

  // ── «أول قطعة متاحة» (owner, 2026-12-07): the code box is filled with a free piece of the item in the invoice's branch; Add still checks it ──
  const firstFree = async (itemId: string, itemName: string) => {
    if (seeking || !itemId) return;
    setSeeking(itemId); setPcErr("");
    try {
      const code = await firstAvailablePiece(itemId, made?.branchId ?? branchId, lines.map((l) => String(l.pieceCode)));
      if (code) { setPc(code); document.getElementById("pc")?.focus(); }
      else setPcErr(L(`مفيش قطعة متاحة من ${itemName} في الفرع.`, `No piece of ${itemName} is available in the branch.`));
    } catch (e) { setPcErr(e instanceof ApiFailure ? errorText(e.error) : m("pieceLookupFailed")); }
    finally { setSeeking(""); }
  };

  // ── the piece box ──
  const addPiece = async (scanned?: string) => {
    const typed = (scanned ?? pc).replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660)).trim();
    if (!typed || adding) return;
    if (!PIECE_CODE.test(typed)) { setPcErr(t("gold-sales", "pieceLookUp.notOurCode")); return; }
    if (lines.length >= LINES_MAX) return;
    if (lines.some((l) => l.pieceCode.toLowerCase() === typed.toLowerCase())) { setPcErr(m("pieceAlreadyAdded")); return; }
    setAdding(true); setPcErr("");
    try {
      const piece = await api("/piece-look-up", { query: { pieceCode: typed, ...(edit ? { salesInvoiceId: edit.id } : {}) } }).catch((e) => (e instanceof ApiFailure && e.status === 404 ? undefined : Promise.reject(e)));
      if (!piece || piece.kind !== "piece") { setPcErr(m("pieceNotFound")); return; }
      // A piece sold on this very invoice (taken off and added back) is free for it.
      const ownPiece = Boolean(edit && (edit.lines as Row[]).some((l) => String(l.pieceCode).toLowerCase() === String(piece.pieceCode).toLowerCase()));
      if (piece.sold && !ownPiece) { setPcErr(m("pieceAlreadySold")); return; }
      if (made) {
        const ln = made.lines.find((w: Row) => fills(w, piece));
        if (!ln) { setPcErr(m("notOnReservation", { item: piece.itemName, karat: piece.karat })); return; }
        if (scannedOf(ln) >= ln.quantity) { setPcErr(m("lineFilled", { expected: ln.quantity, item: ln.itemName, karat: ln.karat })); return; }
      }
      setLines((ls) => [...ls, { pieceCode: piece.pieceCode, itemName: piece.itemName, karat: piece.karat, weight: piece.weight, weight24Mg: piece.weight24Mg, pricePerGram24: piece.pricePerGram24, goldValue: piece.goldValue, makingCharge: piece.makingCharge, makingChargePerGram: piece.makingChargePerGram, linePrice: piece.livePrice ?? piece.priceAfterDiscount ?? piece.priceBeforeDiscount ?? ((piece.goldValue ?? 0) + (piece.makingCharge ?? 0)) }]);
      setPc(""); edited();
    } catch (e) {
      // 409: no gold price dated today (kept from the HTML; the owner's rule is "always the latest", the backend decides)
      setPcErr(e instanceof ApiFailure && e.status === 409 ? m("pieceNoGoldPrice") : m("pieceLookupFailed"));
    } finally { setAdding(false); document.getElementById("pc")?.focus(); }
  };

  // ── save ──
  const refusal = (e: unknown) => {
    if (!(e instanceof ApiFailure)) { setGeneral(L("حدث خطأ. حاول مرة أخرى.", "Something went wrong. Try again.")); return; }
    const key = e.error.message, v: any = e.error.values ?? {};
    const own = key === "reservationAlreadyInvoiced" || key === "reservationItemsMismatch";
    if (shipping && !edit) delivery.refresh();   // the delivery price may have changed: read it again
    if (key === "reservationAlreadyInvoiced") { setTakenBy(Number(v.invoiceNumber ?? 0)); reloadReservation(); }
    if (key === "reservationItemsMismatch") setMismatch(Array.isArray(v.items) ? v.items.map((i: any) => ({ item: String(i.itemName ?? ""), karat: String(i.karat ?? ""), expected: Number(i.expected ?? 0), scanned: Number(i.scanned ?? 0) })) : []);
    const texts = backendFieldErrors(e.error, tr), out: Record<string, string> = {}, lerr: Record<string, string> = {};
    let pay: { total: number; paid: number } | null = null, ref = false, gen = "";
    for (const f of (e.error.fields as any[]) ?? []) {
      let row: RegExpExecArray | null;
      if (f.field === "payments") pay = { total: Number((made ? v.remaining : v.total) ?? 0), paid: Number(v.paid ?? 0) };
      else if (f.field === "reservationId") ref = true;
      else if (paymentKeyOf(f.field, banks)) out[paymentKeyOf(f.field, banks)!] = texts[f.field];
      else if ((row = /^lines\.(\d+)\.(pieceCode|linePrice)$/.exec(f.field))) { const line = lines[+row[1]]; if (line) lerr[line.pieceCode] = key === "pieceNotForSale" ? errorText({ message: key }) : texts[f.field]; }
      else if (f.field === "giftRecipientName" || f.field === "giftRecipientPhone") setRecipientErr((prev) => ({ ...prev, [f.field === "giftRecipientName" ? "name" : "phone"]: texts[f.field] }));
      else if (f.field === "lines") out.pieceCode = texts[f.field];
      else if (f.field === "receiverName" || f.field === "receiverNationalId") setReceiverErr((prev) => ({ ...prev, [f.field === "receiverName" ? "name" : "nationalId"]: texts[f.field] }));
      else if (["invoiceType", "branchId", "cashDiscount", "customerPhone", "customerName", "nationalId", "passportNumber", "deliveryGovernorate"].includes(f.field)) {
        if (f.field.startsWith("customer") || f.field === "nationalId" || f.field === "passportNumber") cust.setError(f.field, { type: "server", message: texts[f.field] }); else out[f.field] = texts[f.field];
      } else gen = texts[f.field] ?? errorText(e.error);
    }
    const count = Object.keys(out).length + Object.keys(lerr).length + (pay ? 1 : 0) + (ref ? 1 : 0);
    if (!count && !own && !gen) gen = errorText(e.error);   // no field named: say it once, what was typed stays
    setPayRefusal(pay); setRefused(ref); setLineErr(lerr); setErrs(out); setGeneral(gen); setSubmitted(true); revealFirstError();
  };
  const submit = async () => {
    if (saving) return;
    setGeneral(""); setPayRefusal(null); setMismatch(null); setRefused(false); setLineErr({});
    const e: Record<string, string> = {};
    if (!type) e.invoiceType = fe(tr, "required");
    if (!branchId && !isUser) e.branchId = fe(tr, "required");
    if (!made && !(await cust.read())) e.customer = "x";
    Object.assign(e, payErrorTexts(tr, paymentErrors(cash, banks, "none", true)));
    if (!lines.length) e.pieceCode = fe(tr, "required");
    if (noGovernorate) e.deliveryGovernorate = fe(tr, "required");
    const rErr = gift ? checkRecipient(tr, recipient) : {};
    setRecipientErr(rErr);
    if (rErr.name || rErr.phone) e.giftRecipient = "x";
    const xErr = checkReceiver(tr, receiver);
    setReceiverErr(xErr);
    if (xErr.name || xErr.nationalId) e.receiver = "x";
    let gen = "";
    if (made && today() < String(made.date).slice(0, 10)) gen = m("invoiceBeforeReservation", { date: String(made.date).slice(0, 10) });   // the day cannot precede the reservation
    setSubmitted(true); setErrs(e); setGeneral(gen);
    if (Object.keys(e).length || gen) { revealFirstError(); return; }
    if (d.invalid || d.tooBig) { revealFirstError(); return; }
    if (tot.left !== 0) { setShort(true); revealFirstError(); return; }
    if (waitsForPieces) { setGeneral(L("أضف قطع الحجز أولاً ثم أنشئ الفاتورة.", "Add the reservation's pieces first, then make the invoice.")); revealFirstError(); return; }
    if (!allFilled || (reservationId && !made)) { setGeneral(m("fillAll")); revealFirstError(); return; }   // never a silent click
    setSaving(true);
    const c = cust.getValues();
    const body = {
      ...(isUser || edit ? {} : { branchId }),   // an edit never changes the branch, the type or the reservation
      ...(edit ? {} : { invoiceType: type }),
      ...(shipping && !edit && !made ? { deliveryGovernorate: governorate } : {}),   // an edit keeps the saved delivery; a delivery's invoice takes the delivery's own
      ...(cash !== "" ? { cash: typedPiastres(cash) } : {}),
      bankPayments: sentBanks(banks),
      ...(d.sent && !made ? { cashDiscount: d.sent } : {}),   // the kind and the number typed; the backend works the discount out itself (a reservation invoice has the reservation's)
      ...(fromHolds ? {} : { lines: lines.map((l) => ({ pieceCode: l.pieceCode })) }),   // from a reservation: the backend sells the held pieces
      ...(gift ? { isGift: true, giftRecipientName: recipient.name.trim(), giftRecipientPhone: latinNumber(recipient.phone.trim()) } : {}),
      ...receiverBody(receiver, Boolean((edit ?? made)?.receiverName)),
      ...(made ? (edit ? {} : { reservationId: made.id }) : { customerName: String(c.customerName).trim(), customerPhone: latinNumber(String(c.customerPhone).trim()), nationalId: latinNumber(String(c.nationalId ?? "").trim()) || undefined, passportNumber: passportText(c.passportNumber) || undefined }),
    };
    try {
      const saved = await api(edit ? `/sales-invoices/${edit.id}` : "/sales-invoices", { method: edit ? "PUT" : "POST", body, saveKey: saveKey.current });
      saveKey.current = newSaveKey();
      toast(m("savedNumber", { code: code6(saved.invoiceNumber) }));
      // The invoice of a delivery (owner, 2026-12-13): back to the Deliveries page, on its invoices tab, not to Sales invoices.
      if (fromDelivery && !edit) { window.location.assign(`/${tr.locale}/sales/deliveries?view=delivery-invoices`); return; }
      reload();
    } catch (x) { setSaving(false); refusal(x); }
  };

  // The type of a new invoice (owner, 2026-12-01): بيع or تسليم here. توصيل is made on its own page (the type is fixed there), and a
  // reservation on the Reservations page; an invoice made from a reservation keeps the type «حجز» (main, 2026-11-26). Both fixed types are read-only.
  const locked = reservationId ? (fromDelivery || type === "shipping" ? "shipping" : "reservation") : fixedType;
  const typeCard = (
    <div data-k="invoiceType" data-err={errs.invoiceType ? "" : undefined}>
      <Field label={`${m("invoiceType")} *`} error={errs.invoiceType}>
        {locked ? <Input id="invoiceType" data-type={locked} disabled readOnly value={m(`invoiceTypes.${locked}`)} />
          : <Segmented size="sm" label={m("invoiceType")} value={type} onChange={(k) => { setType(k); setErrs({}); setGeneral(""); setSubmitted(false); edited(); }}
            options={(noSale ? ["delivery"] : ["sale", "delivery"]).map((k) => ({ value: k, label: <span data-type={k}>{m(`invoiceTypes.${k}`)}</span> }))} />}
      </Field>
    </div>
  );

  // ── draw (Hallmark kit, owner 2026-11-26: white cards with group labels, facts as rows, the finalizing actions in the floating bar) ──
  const warn = (body: ReactNode, action?: ReactNode) => <div data-field-error><Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />} live action={action}>{body}</Banner></div>;
  const refusedCount = Object.keys(errs).length;
  const invoiced = made?.salesInvoiceId ? { number: made.salesInvoiceNumber ?? takenBy } : takenBy !== undefined ? { number: takenBy } : null;
  const fact = (k: string, v: string) => <ListRow label={k}><span dir="ltr" className="block text-end tabular-nums text-label">{v || "—"}</span></ListRow>;
  const num = edit ? code6(edit.invoiceNumber) : next !== undefined ? code6(next) : chooseBranch ? t("common", "chooseBranchForNumber") : "";
  const partsOf = (l: Row) => ({ perGram: price ? pricePerGram({ sellPrice: price.sellPrice, silverSellPrice: price.silverSellPrice ?? null }, String(l.karat)) : null, weightMg: l.weight, workPerGram: l.makingChargePerGram ?? 0, count: 1 });
  const paidBefore = made && <Field label={m("paidOnReservation")} htmlFor="paidOnReservation"><Input id="paidOnReservation" disabled dir="ltr" value={piastresText(made.totals.paid)} className="!w-36 text-end tabular-nums" readOnly /></Field>;
  const status = saving ? t("common", "savingNote") : lines.length === 0 ? m("saveNeedsPiece") : made ? m("fillAll") : m("saveWaits");
  const errLine = (x: ReactNode) => <p role="alert" data-field-error className="text-meta font-medium text-danger">{x}</p>;
  // DeliveryGovernorateField's rows, verbatim: the saved governorate first, then today's prices.
  const govRows = edit?.deliveryGovernorate ? [{ governorate: edit.deliveryGovernorate as string, pricePiastres: savedFee }, ...delivery.prices.filter((p) => p.governorate !== edit.deliveryGovernorate)]
    : made?.deliveryGovernorate ? [{ governorate: made.deliveryGovernorate as string, pricePiastres: Number(made.totals.deliveryFee ?? 0) }] : delivery.prices;

  return (
    <form id="inv" className="hallmark" noValidate aria-busy={saving} onSubmit={(e) => { e.preventDefault(); submit(); }} onInput={edited}>
      <div id="banners" className="mb-3 grid gap-2 empty:hidden">
        {submitted && refusedCount > 0 && warn(<b>{t("common", "couldNotSave", { count: refusedCount })}</b>)}
        {general && warn(<b>{general}</b>)}
        {reservationId && !made && !gone && <Skeleton lines={4} />}
        {gone && warn(<b>{m("reservationNotFound")}</b>)}
        {invoiced && !gone && <Banner tone="info" icon={<Icons.Info aria-hidden />} live action={<Chip tone="malachite">{L("فاتورة", "Invoice")} <span dir="ltr">{invoiced.number ? code6(invoiced.number) : "—"}</span></Chip>}><b>{m("invoicedBy")}</b> {m("invoicedByNote")}</Banner>}
        {refused && warn(<b>{m("reservationRefused")}</b>)}
        {mismatch && warn(<><b>{errorText({ message: "reservationItemsMismatch" })}</b><ul className="mt-1 list-disc ps-5">{mismatch.map((i, k) => <li key={k}>{m("mismatchLine", i as any)}</li>)}</ul></>)}
      </div>

      <div className="grid max-w-[920px] gap-4 pb-4">
        <Group title={edit ? <span className="flex items-center gap-2">{t("common", "edit")} <Chip><span dir="ltr">{code6(edit.invoiceNumber)}</span></Chip></span> : L("بيانات الفاتورة", "Invoice details")}>
          {price === null && <div className="p-3"><Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />}>{m("noGoldPriceForDay")}</Banner></div>}
          <div id="system">
            {fact(m("invoiceNumber"), num)}{fact(m("priceKarat"), price ? "21" : "")}{fact(m("priceDate"), price ? String(price.date).slice(0, 10) : "")}
            {fact(m("goldPrice21k"), price ? piastresText(price.sellPrice) : "")}{fact(m("invoiceDate"), edit ? String(edit.invoiceDate).slice(0, 10) : today())}
            {!pickBranch && fact(m("branch"), branchName)}{fact(m("seller"), edit ? (edit.employeeName ?? "") : (me?.name ?? ""))}{edit && fact(m("invoiceType"), m(`invoiceTypes.${edit.invoiceType}`))}
          </div>
        </Group>

        {!edit && <div id="sec-head"><Group title={L("العملية", "Operation")}>
          <div className="flex flex-wrap items-start gap-4 p-3">
            {typeCard}
            {pickBranch && <div className="w-56 max-w-full" data-k="branchId" data-err={errs.branchId ? "" : undefined}>
              <Field label={`${m("branch")} *`} htmlFor="branchId-btn" error={errs.branchId}>
                <Select id="branchId-btn" options={branches.map((b) => ({ value: String(b.id), label: b.branchName }))} value={branchId} invalid={!!errs.branchId} placeholder={L("اختار الفرع", "Choose the branch")}
                  onChange={(v) => { setBranchId(v); setBranchName(branches.find((b) => b.id === v)?.branchName ?? ""); edited(); }} />
              </Field></div>}
          </div>
        </Group></div>}

        {showPieces && (
          <div id="sec-pieces" className="grid gap-4">
            {made && <Group title={<span>{m("fromReservation", { number: code6(made.reservationNumber) })} <span className="meta">{m("fromReservationNote")}</span></span>}>
              <div id="fillRows">{made.lines.map((ln: Row, i: number) => (
                <ListRow key={i} label={<span className="flex items-center gap-1.5">{ln.itemName} <Chip><span dir="ltr">{ln.karat}</span></Chip></span>}>
                  <span className="flex items-center justify-end gap-2"><Chip tone={scannedOf(ln) === ln.quantity ? "malachite" : "amber"}>{m("filledOf", { scanned: scannedOf(ln), expected: ln.quantity })}</Chip><b dir="ltr" className="tabular-nums">{piastresText(ln.linePrice)}</b>
                    {!fromHolds && scannedOf(ln) < ln.quantity && <Button size="sm" variant="soft" data-first={ln.itemName} pending={seeking === ln.itemId} disabled={Boolean(seeking)} onClick={() => void firstFree(String(ln.itemId), String(ln.itemName))}>{L("أول قطعة متاحة", "First available")}</Button>}</span>
                </ListRow>))}</div>
            </Group>}
            <Group title={<span>{m("pieces")} <span className="meta" id="pcCount">{m("pieceCount", { count: lines.length })}</span></span>}>
              {fromHolds && <div className="p-3" id="held-note" role="status"><Banner tone="info" icon={<Icons.Info aria-hidden />}
                action={waitsForPieces ? <ButtonLink size="sm" variant="soft" href={`/${tr.locale}/sales/reservations?open=${made!.id}`}>{L("افتح الحجز", "Open the reservation")}</ButtonLink> : undefined}>
                {waitsForPieces ? L("ضيف قطع الحجز الأول.", "Add the reservation's pieces first.") : L("قطع الفاتورة هي القطع المحجوزة على الحجز.", "The invoice sells the pieces held on the reservation.")}</Banner></div>}
              {!fromHolds && !made && <div className="flex flex-wrap items-end gap-2 px-3 pt-3" data-k="firstItem">
                <div className="min-w-64 flex-1"><Field label={L("الصنف", "Item")} htmlFor="first-item-btn">{/* wide, so the names and stock tags read as on the desk */}
                  <ItemPicker id="first-item" name="firstItem" items={(allItems ?? []) as Row[]} stock={stock} value={wantedItem} placeholder={sg(tr, "choose")} onChange={(v) => { setWantedItem(v); setPcErr(""); }} />
                </Field></div>
                <Button id="first-piece" size="sm" variant="soft" pending={Boolean(seeking)} disabled={!wantedItem || Boolean(seeking)} onClick={() => void firstFree(wantedItem, String((allItems ?? []).find((it: Row) => String(it.id) === wantedItem)?.itemName ?? ""))}>{L("أول قطعة متاحة", "First available")}</Button>
              </div>}
              {!fromHolds && <div className="p-3" data-k="pieceCode" data-err={errs.pieceCode ? "" : undefined}>
                <Field label={`${m("pieceCode")} *`} htmlFor="pc" hint={m("pieceCodeHint")}>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="w-64 max-w-full [&_input]:h-8 [&_input]:w-full [&_input]:rounded-full [&_input]:bg-fill [&_input]:px-3.5 [&_input]:text-body">{/* the shared piece-code Combobox (free typing + suggestions), drawn as a kit field */}
                      <Combobox id="pc" dir="ltr" mono maxLength={20} placeholder={m("pieceCodePlaceholder")} value={pc}
                        options={choices.filter((p) => !p.sold && !p.inTransfer && !lines.some((l) => l.pieceCode === p.pieceCode)).map((p) => ({ text: p.pieceCode, hint: `${p.itemName} · ${p.karat} · ${milligramsText(p.weight)}` }))}
                        onChange={(v) => { setPc(v); setPcErr(""); }} onPick={(o) => addPiece(o.text)}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addPiece(); } }} />
                    </div>
                    <Button id="addPiece" size="sm" variant="soft" pending={adding} icon={<Icons.Plus aria-hidden />} onClick={() => addPiece()}>{m("addPiece")}</Button>
                    <Button id="scan-piece" size="sm" variant="soft" icon={<Icons.Camera aria-hidden />} onClick={() => setScanning(true)}>{t("gold-sales", "pieceLookUp.scanWithCamera")}</Button>
                  </div>
                </Field>
                {scanning && <PieceScanner label={m("pieceCode")} onClose={() => setScanning(false)} onCode={(c) => { setScanning(false); setPc(c); setPcErr(""); void addPiece(c); }} />}
                <div id="pcErr" className="mt-1 grid gap-1 empty:hidden">{pcErr && errLine(<>{pcErr}{pcErr === m("pieceNoGoldPrice") && <> <NavLink href="/setup/gold-prices" className="underline">{m("enterGoldPrice")}</NavLink></>}</>)}{errs.pieceCode && errLine(errs.pieceCode)}</div>
              </div>}
              <div id="lineRows">
                {lines.length === 0 && <div id="noPieces" className="meta px-3 py-3">{m("noPieces")}</div>}
                {lines.map((l, i) => (
                  <div key={l.pieceCode} data-line={i} className="grid gap-2 border-t border-line px-3 py-2 first:border-t-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="grid min-w-0 gap-1">
                        <span className="flex flex-wrap items-center gap-2"><span className="meta tabular-nums">{i + 1}</span><b dir="ltr" className="font-mono font-semibold">{l.pieceCode}</b><span className="text-label">{l.itemName}</span></span>
                        <span className="flex flex-wrap items-center gap-1.5">
                          <Chip><span dir="ltr">{l.karat}</span></Chip>
                          <Chip>{m("weight")} <span dir="ltr">{milligramsText(l.weight)}</span></Chip>
                          <Chip>{m("weight24")} <span dir="ltr">{l.weight24Mg === null ? "—" : milligramsText(l.weight24Mg)}</span></Chip>
                          <Chip>{m("pricePerGram24")} <span dir="ltr">{l.pricePerGram24 === null ? "—" : piastresText(l.pricePerGram24)}</span></Chip>
                          <Chip>{m("goldValue")} <span dir="ltr">{piastresText(l.goldValue)}</span></Chip>
                          <Chip>{m("makingCharge")} <span dir="ltr">{piastresText(l.makingCharge)}</span></Chip>
                        </span>
                      </div>
                      <span className="flex items-center gap-1">
                        {made ? <span className="meta">{m("priceByReservation")}</span> : <HmPriceButton tr={tr} id={l.pieceCode} price={l.linePrice} parts={partsOf(l)} open={how === l.pieceCode} onToggle={() => setHow(how === l.pieceCode ? "" : l.pieceCode)} />}
                        {!fromHolds && <Button size="sm" variant="quiet" iconOnly data-rm={i} label={m("removePiece", { code: l.pieceCode })} icon={<Icons.Trash2 aria-hidden />} onClick={() => { setLines(lines.filter((_, j) => j !== i)); edited(); }} />}
                      </span>
                    </div>
                    {how === l.pieceCode && !made && <HmBreakdown tr={tr} id={l.pieceCode} parts={partsOf(l)} price={l.linePrice} />}
                    {lineErr[l.pieceCode] && errLine(lineErr[l.pieceCode])}
                  </div>
                ))}
              </div>
            </Group>
          </div>
        )}

        {showCustomer && <div id="sec-customer"><Group title={m("customer")}>
          <div className="grid gap-3 p-3">
            <FormFields form={cust} fields={checkedCustomer(tr, customerFields(tr, Boolean(made)))} />
            {!made && lines.length > 0 && !customerValid && <p className="meta" role="status" id="custNeeded">{L("كمّل بيانات العميل الأول: الرقم القومي أو الجواز، واحد بس منهم. الدفع والحفظ هيظهروا بعدها.", "Complete the customer first: the National ID or the passport, only one of them. Payment and saving come after that.")}</p>}
            {shipping && <div className="w-64 max-w-full" data-k="deliveryGovernorate" data-err={errs.deliveryGovernorate ? "" : undefined}>
              <Field label={`${L("المحافظة", "Governorate")} *`} htmlFor="deliveryGovernorate-btn" error={errs.deliveryGovernorate}
                hint={delivery.failed ? L("مقدرناش نقرا أسعار التوصيل.", "Could not read the delivery prices.")
                  : delivery.loaded && govRows.length === 0 ? L("مفيش محافظة ليها سعر. ضيفها من صفحة أسعار التوصيل.", "No governorate has a price yet. Add it on the Delivery charges page.")
                  : L("سعر التوصيل بيتضاف على الإجمالي.", "The delivery price is added to the total.")}>
                <Select id="deliveryGovernorate-btn" options={govRows.map((p) => ({ value: p.governorate, label: `${governorateName(p.governorate, tr.isAr)} · ${piastresText(p.pricePiastres)}` }))} value={governorate}
                  invalid={!!errs.deliveryGovernorate} disabled={Boolean(edit) || Boolean(made) || saving} placeholder={L("اختار المحافظة", "Choose the governorate")}
                  onChange={(v) => { setGovernorate(v); setErrs(({ deliveryGovernorate: _gone, ...rest }) => rest); edited(); }} />
              </Field></div>}
            <HmGiftFields tr={tr} on={gift} onToggle={(v) => { setGift(v); setRecipientErr({}); edited(); }} value={recipient} onChange={(v) => { setRecipient(v); setRecipientErr({}); }} errors={recipientErr} />
            <HmReceiverFields value={receiver} onChange={(v) => { setReceiver(v); setReceiverErr({}); edited(); }} errors={receiverErr} disabled={saving} />
          </div>
        </Group></div>}

        {showPayment && (
          <div id="sec-payment" className="grid gap-4">
            <Group title={<span>{m("payments")} <span className="meta">{made ? (nothingToPay ? m("nothingToPay") : m("restToPay")) : m("cashOnly")}</span></span>}>
              <div className="grid gap-4 p-3">
                {nothingToPay ? paidBefore
                  : <HmPaymentBlock tr={tr} total={tot.total - (made?.totals.paid ?? 0) + (made ? 0 : Number(edit?.cashRefund ?? 0))} cash={cash} onCash={(v) => { setCash(v); setErrs(withoutPayErrors); }} banks={banks} onBanks={(b) => { edited(); setBanks(b); setErrs(withoutPayErrors); }} accounts={accountOptions(accounts)} errors={errs} before={paidBefore} />}
                <div data-k="cashDiscount">
                  <Field label={m("cashDiscount")} htmlFor="cashDiscount">
                    <HmDiscountBox tr={tr} may={mayDiscount(me!)} kind={kind} disc={disc} lockedValue={made ? (made.totals.discount ?? 0) : undefined} onKind={setKind} onDisc={setDisc}
                      help={m("cashDiscountHint", { max: piastresText(base) })} error={d.tooBig ? errLine(m("cashDiscountAbove", { max: piastresText(base) })) : d.invalid ? errLine(m("cashDiscountInvalid")) : errs.cashDiscount ? errLine(errs.cashDiscount) : null} />
                  </Field>
                </div>
              </div>
            </Group>
            <HmTotals tr={tr} bar={tot} />
            <div id="payMsg" className="empty:hidden">
              {short && tot.left !== 0 ? errLine(tot.left > 0 ? m("paidShort", { left: piastresText(tot.left) }) : m("paidOver", { over: piastresText(-tot.left) }))
                : payRefusal ? warn(<b>{made ? m("reservationPaymentsMismatch", { remaining: piastresText(payRefusal.total), paid: piastresText(payRefusal.paid) }) : errorText({ message: "paymentsMismatch", values: { total: piastresText(payRefusal.total), paid: piastresText(payRefusal.paid) } })}</b>) : null}
            </div>
          </div>
        )}
      </div>

      {showPayment && open && (
        <ActionBar label={L("الإجمالي والحفظ", "Total and save")}
          summary={<span className="flex items-baseline gap-1.5"><span className="meta">{L("الإجمالي", "Total")}</span><b dir="ltr" className="text-title font-bold tabular-nums">{piastresText(tot.total)}<small className="ms-1 text-meta font-medium text-tertiary">EGP</small></b></span>}>
          {!may && <span className="meta max-w-56" role="status">{status}</span>}
          <Button id="cancelInv" variant="soft" onClick={close}>{t("common", "cancel")}</Button>
          <Button id="sec-save" variant="primary" type="submit" pending={saving} aria-disabled={!may} className={may ? undefined : "opacity-60"} icon={<Icons.Check aria-hidden />}>{saving ? t("common", "saving") : t("common", "save")}</Button>
        </ActionBar>
      )}
    </form>
  );
}
