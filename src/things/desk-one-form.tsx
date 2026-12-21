"use client";
import "./desk-one.css";
import { ActionBar, Banner, Button, Chip, Field, Group, Icons, Input, Row as ListRow, Segmented, Select, Skeleton, TextArea } from "@/components/hallmark";
// The Sales desk draft page (issue #6): ONE page for a new draft, an edit and an Admin opening it. Type -> customer -> item + count lines
// (each price read only, the system's) -> planned payment + cash discount -> totals -> WhatsApp summary -> (Admin) Complete with the real pieces.
// The page STAYS on the saved draft (it shows the number). Locked / completed / deleted drafts are read only; the SERVER decides (`locked`).
import { useEffect, useRef, useState, type ComponentType } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ItemPicker } from "@/components/fields/ItemPicker";
import { stockMapOf, switchedOff } from "@/lib/items";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import { GOLD_PRICE_EVENT } from "@/lib/notifications";
import type { CustomFormProps, Option, Row } from "@/lib/engine-types";
import { backendFieldErrors } from "@/lib/fields";
import { dateTimeText, latinNumber, milligramsText, piastresText, timeText, today, typedPiastres } from "@/lib/format";
import { useMe } from "@/lib/session";
import { toast, useConfirm } from "@/components/engine";
import { CopyButton } from "@/components/shell/copy-button";
import { revealFirstError } from "@/lib/submit-guard";
import { useRouter } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import { bankPaid, cashPaid, paymentErrors, paymentKeyOf, readDiscount, sentBanks } from "./sales-invoices-math";
import { TextBox, allPages, idClash, latestPrice, nationalIdHelp, passportHelp, mayDiscount, readPieceCode, sg, type DiscountKind } from "./sales-form-parts";
import { HmConfirmPayment, type ConfirmBody } from "@/components/ui/HmConfirmPayment";
import { accountOptions, payErrorTexts, withoutPayErrors } from "./payment-block";
import { HmPayRows } from "@/components/ui/HmPayRows";
import { HmTotals } from "@/components/ui/HmTotals";
import { PieceScanner } from "./piece-scanner";
import { LINES_MAX, readCarried, linesLockedOf, isForeignDraft, mayEditForeignDraft, mayDeleteDraft, canCompleteDraft, canCompleteBuyDraft, canConfirmReservation, draftButtons, channelError, channelOptions, defaultChannel, deskTypes, lockNote, plannedAgainst, readCustomer, readLines, mayCreateDraft, type DeskLine } from "./sales-desk-rules";
import { useConfirmReservation } from "@/components/fields/ConfirmReservation";
import { HmReceiverFields } from "@/components/fields/HmReceiverFields";
import { checkReceiver, receiverBody, receiverStateOf, type ReceiverErrors } from "@/lib/receiver";
import { HmBoughtPieces, HmCompleteBuy, useCompleteBuy } from "@/components/ui/HmCompleteBuy";
import { PHONE_LENGTH, passportText } from "@/lib/phone";
import { useDeliveryPrices } from "@/components/fields/DeliveryGovernorate";
import { governorateName } from "@/lib/governorates";
import { canOpen } from "@/nav/tree";
import { pricePerGram } from "./item-math";
import { code6 } from "@/lib/code6";
import { buildDeskMessage } from "./sales-desk-whatsapp";
import { PriceHistory, Settlement, RollingTotal, absorbedText, completeBlock, completeRefusal, sentShort, sentShortText, useProtection, type Protection } from "@/components/ui/HmPriceProtection";
import { firstAvailablePiece } from "@/lib/pieces";
import { HmHoldTimer } from "@/components/ui/HmHoldTimer";
import { remainingTone } from "@/lib/remaining-tone";
import { hasAction, noCashPay, noCounterSale } from "@/lib/actions";
import { VISA_PERCENT, bankMethodChoices, blankDeskBank, deskChoices, karatFits, manualPrice, messageInput, savedMoney, heldNow, listOfHeld, shownMessage, payRows, quoteBody, quotePayment, restoreChoices, visaChosen, type DeskBank, type Metal, type Operation, type Quote, type Wrapping } from "./sales-desk-quote";

const trimZeros = (t: string) => t.replace(/\.0+$|(\.\d*?)0+$/, "$1");
const INVOICES_KEY = "gold-sales/sales-invoices";
type Scanned = { code: string; itemName: string; karat: string };

export default function DeskOneForm({ row, close, reload, tr }: CustomFormProps) {
  const { t, L } = tr;
  const d = (k: string, v?: Record<string, string | number>) => t("gold-sales", `salesDesk.${k}`, v);
  const { data: me } = useMe();
  const isUser = me?.userType === "user";
  const may = me ? mayDiscount(me) : false;
  const [confirm, dialog] = useConfirm();
  const router = useRouter();
  const qc = useQueryClient();
  // A new draft holds no price (owner, 2026-12-10): it follows the live price, and a selling one is paid exactly at the current total.
  // After the save the server's windows drive the price.
  // Read from the router's query, not window.location (owner, 2026-12-03 bug): opened from the Price board, the address bar still shows the
  // board while the desk first draws, so the picked items came only after a refresh.
  const search = useSearchParams().toString();
  // The Price board's picked items and counts (?items=id:n,id:n), its branch (?branch=) and its sell or buy (?op=), carried into the new draft.
  const [carried] = useState(() => readCarried(search));

  const [draft, setDraft] = useState<Row | null>(null);
  const [loaded, setLoaded] = useState(!row?.id);
  const [gone, setGone] = useState(false);
  const [items, setItems] = useState<Row[]>([]);
  const [accounts, setAccounts] = useState<Row[]>([]);
  const [branches, setBranches] = useState<Row[]>([]);
  const [price, setPrice] = useState<Row | null | undefined>(undefined);
  // A new draft from an accepted price request opens on its type (owner, 2026-12-07), read only; any other new draft starts as a sale.
  const [type, setType] = useState<string>(() => (!row?.id && carried.type ? carried.type : "sale"));
  const [governorate, setGovernorate] = useState("");
  // A new draft from the Price board opens on the board's side (owner, 2026-12-03); a new Buy starts as a plain sale type, no discount, no rows.
  const [operation, setOperation] = useState<Operation>(() => (!row?.id && carried.operation === "buy" ? "buy" : "sell"));
  const [metal, setMetal] = useState<Metal>("gold");
  const [wrapping, setWrapping] = useState<Wrapping>("wrapped");
  const [manual, setManual] = useState({ sell: "", buy: "" });
  const [sellers, setSellers] = useState<Row[]>([]);
  const [sellerId, setSellerId] = useState("");
  const [ownBranch, setOwnBranch] = useState("");
  const [quote, setQuote] = useState<{ q: Quote; cash: Quote | null } | null>(null);
  // A second quote: the price a saved draft was paid at, once it moved on.
  const [alt, setAlt] = useState<{ q: Quote; cash: Quote | null } | null>(null);
  const [confirming, setConfirming] = useState(false);   // the «تأكيد الدفع» window
  const [confirmNotice, setConfirmNotice] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [quoteMsg, setQuoteMsg] = useState("");
  const [lineMsg, setLineMsg] = useState<Record<string, string>>({});
  const [readAt, setReadAt] = useState("");
  const [tick, setTick] = useState(0);
  const [typing, setTyping] = useState(false);
  const [leaving, setLeaving] = useState<number | null>(null);
  const [branchId, setBranchId] = useState("");
  // The items in stock in the desk's branch (issue #188): the picker shows them green, and the others red and not pickable. This page only.
  // Not heard (loading, or the read failed): nothing is coloured or blocked here; the backend still refuses a piece that is not in stock when the invoice is completed.
  const stockAnswer = useQuery({ queryKey: ["sales-desk-item-stock", branchId], enabled: Boolean(branchId), staleTime: 15_000, queryFn: () => api("/sales-desk/item-stock", { query: { branchId } }) });
  const stock = stockMapOf(stockAnswer.data);
  const [channelId, setChannelId] = useState("");
  const [cust, setCust] = useState({ customerName: "", customerPhone: "", nationalId: "", passportNumber: "" });
  const [waNote, setWaNote] = useState("");   // added to the WhatsApp message (owner, 2026-12-01)
  const [receiver, setReceiver] = useState(() => receiverStateOf(null));   // another receiver (owner, 2026-12-06), as on an invoice
  const [receiverErr, setReceiverErr] = useState<ReceiverErrors>({});
  const [lines, setLines] = useState<DeskLine[]>([]);
  const [cash, setCash] = useState("");
  const [banks, setBanks] = useState<DeskBank[]>([]);
  // At Complete only: the account that received an Instapay or Visa line (row index -> account). A draft line never carries one (a bank transfer alone picks its account).
  const [payTo, setPayTo] = useState<Record<number, string>>({});
  const [kind, setKind] = useState<DiscountKind>("amount");
  const [disc, setDisc] = useState("");
  const [dirty, setDirty] = useState(false);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState("");
  const [payRefusal, setPayRefusal] = useState<{ total: number; paid: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const saveKey = useRef(newSaveKey());
  // Price protection: the held price, its windows and the settle (server); re-read when a window ends.
  const pp = useProtection(draft?.id);
  const ppSettings = useQuery<{ tolerancePiastres?: number; toleranceMorePiastres?: number; toleranceLessPiastres?: number }>({ queryKey: ["price-protection-settings-read"], staleTime: 60_000, queryFn: () => api("/price-protection/settings") });
  const [sending, setSending] = useState<number | null>(null);
  const [sendBusy, setSendBusy] = useState(false);
  const sendKey = useRef(newSaveKey());
  const touch = () => { saveKey.current = newSaveKey(); setDirty(true); setGeneral(""); setPayRefusal(null); };

  // Complete (Admin / Super admin)
  const [scanned, setScanned] = useState<Scanned[]>([]);
  const [pc, setPc] = useState("");
  const [pcErr, setPcErr] = useState("");
  const [seeking, setSeeking] = useState("");   // the item whose first available piece is being asked for
  const [scanning, setScanning] = useState(false);
  const [adding, setAdding] = useState(false);
  const [codeErr, setCodeErr] = useState<Record<string, string>>({});
  const [mismatch, setMismatch] = useState<Row[]>([]);
  const [completeMsg, setCompleteMsg] = useState("");
  const [completing, setCompleting] = useState(false);
  const completeKey = useRef(newSaveKey());

  const fill = (x: Row) => {
    setDraft(x); setType(x.invoiceType ?? "sale"); setGovernorate(x.deliveryGovernorate ?? ""); setBranchId(x.branchId ?? ""); setChannelId(x.salesChannelId ?? "");
    setCust({ customerName: x.customerName ?? "", customerPhone: x.customerPhone ?? "", nationalId: x.nationalId ?? "", passportNumber: x.passportNumber ?? "" }); setWaNote(x.note ?? ""); setReceiver(receiverStateOf(x)); setReceiverErr({});
    setLines(x.lines?.length ? x.lines.map((l: Row) => ({ itemId: l.itemId, count: String(l.quantity) })) : []);
    const r = restoreChoices(x);   // the desk's choices come back exactly as saved
    setCash(r.cash); setBanks(r.banks);
    setOperation(r.operation); setMetal(r.metal); setWrapping(r.wrapping); setManual(r.manual);
    setKind(r.kind); setDisc(r.disc);
    setDirty(false); setErrs({}); setGeneral(""); setPayRefusal(null); setPayTo({});
  };

  useEffect(() => {
    (async () => {
      const [i, a, b] = await Promise.all([
        allPages("/items", { active: true }).catch(() => []), allPages("/bank-accounts").catch(() => []), isUser ? [] : allPages("/branches").catch(() => []),
      ]);
      // only active, complete items (the backend refuses the others)
      const usable = i.filter((x) => x.isCoded !== false && x.isActive !== false && !x.deletedAt && Number(x.weight ?? 0) > 0 && x.workmanshipMode === "per_gram" && x.workmanshipValue != null);
      setItems(usable);
      setAccounts(a); setBranches(b);
      if (row?.id) {
        try { fill(await api(`/sales-drafts/${row.id}`)); } catch { setGone(true); }
        setLoaded(true);
      } else {
        // the branch is there on opening (owner, 2026-11-26): a User's own; an Admin the board's, else their session branch (the backend's default too), else the only one
        const own = isUser ? me?.branchId : carried.branchId || me?.branchId || (b.length === 1 ? String(b[0].id) : "");
        if (own) setBranchId(own);
        setChannelId(defaultChannel(me?.salesChannels));
        const ok = new Set(usable.map((x) => x.id));
        const got = carried.lines.filter((l) => ok.has(l.itemId)).slice(0, LINES_MAX);
        if (got.length) { setLines(got); if (got.every((l) => usable.find((x) => x.id === l.itemId)?.karat === "999")) setMetal("silver"); }
      }
    })();
    if (me?.branchId) api(`/branches/${me.branchId}`).then((b: Row) => setOwnBranch(b.branchName)).catch(() => {});
    readPrice();
  }, [me?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  // The list price: read now, and again the moment the server says a new one was saved (owner, 2026-12-10, over the live stream), when the tab
  // comes back, and every 30 s in case the stream is down. It re-quotes when the price changed, and every 15 s at most anyway.
  const quoted = useRef({ price: "", at: 0 });
  function readPrice() {
    latestPrice(today()).then((p) => {
      setPrice(p); setReadAt(timeText(Date.now(), tr.locale, true));
      const now = JSON.stringify(p);
      if (now === quoted.current.price && Date.now() - quoted.current.at < 15_000) return;
      quoted.current = { price: now, at: Date.now() };
      setTick((n) => n + 1);
    }).catch(() => setPrice(undefined));
  }
  useEffect(() => {
    const read = () => { if (!document.hidden) readPrice(); };
    const id = setInterval(read, 30_000);
    window.addEventListener(GOLD_PRICE_EVENT, read);
    document.addEventListener("visibilitychange", read);
    return () => { clearInterval(id); window.removeEventListener(GOLD_PRICE_EVENT, read); document.removeEventListener("visibilitychange", read); };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  // The price of everything on the screen is the backend's quote (debounced); nothing is worked out here.
  // One payment list and one discount (issue #35): Visa is what a Visa row says; the discount is an amount or a percent, the same one the draft saves.
  const buy = operation === "buy";
  // The call center has no Sale (owner, 2026-12-01): a new sell starts as Hand over, also after switching back from Buy.
  const noSale = noCounterSale(me);
  useEffect(() => { if (!row?.id && !draft && noSale && !buy && type === "sale") setType("handover"); }, [row?.id, draft, noSale, buy, type]);
  // Someone else's draft (an accountant edits it; no other plain user can): its saved discount travels back as it is, so saving never drops it.
  const foreign = isForeignDraft(me, draft);
  const accountantEdits = foreign && mayEditForeignDraft(me);
  const dsc = may || accountantEdits ? readDiscount(kind, disc, Number.MAX_SAFE_INTEGER / 4) : { invalid: false, value: 0, tooBig: false, sent: undefined };
  const payment = quotePayment(operation, banks);
  // A reservation draft (owner, 2026-11-26): saved as a draft like any other, and made a real reservation only when it is confirmed. Any item, in stock
  // or not; paid in full, every line with the account that received it; no typed price, silver priced as wrapped (what a reservation's pricing does).
  const rsv = !buy && type === "reservation";
  const form = { operation, metal, payment, discount: !buy ? dsc.sent : undefined, manualSell: rsv ? "" : manual.sell, manualBuy: manual.buy, wrapping: rsv ? "wrapped" as const : wrapping, lines };
  // The bank lines with the account that received each Instapay or Visa line (asked at Complete, and on a reservation).
  const paidInto = () => banks.map((b, i) => (!b.bankAccountId && String(b.amount ?? "").trim() !== "" ? { ...b, bankAccountId: payTo[i] ?? "" } : b));
  const body = quoteBody(form);
  // While the timer runs, everything priced on screen is at its held price (owner, 2026-12-07).
  const held = heldNow({ saved: Boolean(draft) || Boolean(row?.id), protection: pp.data as never });
  // Saved with its payment and not yet confirmed (owner, 2026-12-08): the money is fixed, and the screen stays at the price it was paid at.
  const moneyLocked = Boolean(draft?.paymentLocked);
  const agreedAt: string | undefined = draft?.agreedAt ?? undefined;
  const newSelling = !draft && !row?.id && !buy;
  // A completed, reserved or deleted draft keeps the price it was made at (owner, 2026-12-09): nothing on it is priced at today's price.
  const fixedDraft = Boolean(draft && draft.status !== "open");
  const lastWindowAt: string | undefined = pp.data?.current?.startsAt;
  const waitingPrice = fixedDraft && !agreedAt && pp.isLoading;
  // The accountant's timer is not the seller's to see once the payment is confirmed (owner, 2026-12-09); the price history is (2026-12-10).
  const hideAccountant = Boolean(draft?.sentLocked);
  // Before «تأكيد الدفع» the screen follows the timer's price again; the message keeps the price the customer paid at.
  const quoteAt = fixedDraft ? (agreedAt ?? lastWindowAt) : held?.at;
  const altAt = agreedAt && !fixedDraft ? agreedAt : undefined;
  const quoteKey = `${JSON.stringify(body)}|${tick}|${quoteAt ?? ""}|${altAt ?? ""}|${waitingPrice}`;
  useEffect(() => {
    setLineMsg({});
    if (!body || waitingPrice) { setQuote(null); setQuoteMsg(""); return; }
    let live = true;
    const h = setTimeout(async () => {
      try {
        // a server not yet updated refuses the field: ask again at the live price rather than show no price at all
        const post = (b: unknown) => api<Quote>("/sales-desk/quote", { method: "POST", body: b });
        const ask = (b: object, at?: string) => (at ? post({ ...b, heldAt: at }).catch((e) => {
          if (e instanceof ApiFailure && ((e.error.fields ?? []) as { field: string }[]).some((f) => f.field === "heldAt")) return post(b);
          throw e;
        }) : post(b));
        const both = (at?: string) => Promise.all([ask(body, at), operation === "sell" && payment === "visa" ? ask({ ...body, payment: "cash" }, at) : null]);
        const [[q, cash], other] = await Promise.all([both(quoteAt), altAt ? both(altAt).catch(() => null) : null]);
        if (live) { setQuote({ q, cash }); setAlt(other && { q: other[0], cash: other[1] }); setQuoteMsg(""); }
      } catch (err) {
        if (!live) return;
        setQuote(null);
        if (!(err instanceof ApiFailure)) { setQuoteMsg(L("تعذر حساب السعر. حاول مرة أخرى.", "Could not work out the price. Try again.")); return; }
        const texts = backendFieldErrors(err.error, tr), lm: Record<string, string> = {};
        let msg = "";
        for (const [f, text] of Object.entries(texts)) { const r = /^lines\.(\d+)\.itemId$/.exec(f); if (r) lm[r[1]] = text; else msg = text; }
        setLineMsg(lm);
        setQuoteMsg(msg || (Object.keys(lm).length ? "" : tr.errorText(err.error)));
      }
    }, 150);
    return () => { live = false; clearTimeout(h); };
  }, [quoteKey]);   // eslint-disable-line react-hooks/exhaustive-deps

  const note = draft ? lockNote(draft as never, tr) : null;
  // A plain user may open a draft of someone else only when they are an accountant of that branch (owner, 2026-11-24): they read it, never change it.
  const readonly = Boolean((draft && note && note.state !== "editable") || (foreign && !accountantEdits));
  const isNew = !draft;
  // The seller box (backend #223): on a new draft, for everyone, the sellers of the draft's branch; nothing preselected, let go when the branch changes.
  useEffect(() => {
    if (!me || draft || !branchId) { setSellers([]); return; }
    let live = true;
    api("/sales-drafts/sellers", { query: isUser ? {} : { branchId } })
      .then((r: Row) => { if (!live) return; const got: Row[] = r.items ?? []; setSellers(got); setSellerId((s) => (got.some((u) => u.id === s) ? s : "")); })
      .catch(() => { if (live) setSellers([]); });
    return () => { live = false; };
  }, [me?.id, branchId, draft?.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  // From the Price board: land on the first thing the save still needs (the branch, else the seller), unsaved.
  const landed = useRef(false);
  useEffect(() => {
    if (landed.current || draft || !carried.lines.length || !lines.length) return;
    const id = !isUser && !branchId ? "branchId-btn" : sellers.length && !sellerId ? "sellerId-btn" : "";
    if (!id) return;
    landed.current = true;
    requestAnimationFrame(() => { const el = document.getElementById(id); el?.focus(); el?.scrollIntoView({ block: "center" }); });
  }, [lines.length, sellers.length, branchId]);   // eslint-disable-line react-hooks/exhaustive-deps
  const pickable = items.filter((x) => karatFits(metal, String(x.karat)));
  // an item already on the draft stays visible even if it was switched off since
  const onDraft: Option[] = (draft?.lines ?? []).map((l: Row) => [l.itemId, `${l.itemName} · ${l.karat}`]);
  const channels = channelOptions(me?.salesChannels, draft?.salesChannelId ? { id: draft.salesChannelId, name: draft.salesChannelName ?? "" } : null);
  const channelName = channels.find(([id]) => id === channelId)?.[1] ?? "";
  // the live quote wins over the saved totals, so adding or removing a piece re-prices the totals and the remaining amount. A saved Buy draft with
  // nothing changed shows its saved prices instead (`kept`, owner 2026-11-26): Complete pays exactly those.
  const kept = Boolean(draft && !dirty && (draft.operation === "buy" || fixedDraft));
  // A shipping sale (owner, 2026-11-26) adds its governorate's price. A saved draft with nothing changed keeps the price saved on it (what
  // Complete charges); a new or changed one shows the list's, which the save takes.
  const shipping = !buy && type === "shipping";
  const delivery = useDeliveryPrices(shipping);
  const keptFee = Boolean(draft && (!dirty || moneyLocked) && draft.deliveryGovernorate && draft.deliveryGovernorate === governorate);
  const listFee = delivery.prices.find((p) => p.governorate === governorate)?.pricePiastres;
  const fee = !shipping ? 0 : keptFee ? Number(draft!.totals?.deliveryFee ?? 0) : (listFee ?? 0);
  const noGovernorate = shipping && !keptFee && listFee === undefined;
  const total: number = (kept ? draft?.totals?.total : quote ? quote.q.totalPiastres + fee : undefined) ?? draft?.totals?.total ?? 0;
  const against = plannedAgainst(total, cash, banks);
  // A new selling draft is paid exactly the total at the current price (owner, 2026-12-10).
  const latestTotal = newSelling && quote ? quote.q.totalPiastres + fee : undefined;
  // The money that matched the total, and the gram price it matched at: when only the price moves from there, the screen says so.
  const goldUsed = quote?.q.goldPriceUsed;
  const [matched, setMatched] = useState<{ paid: number; gold: number } | null>(null);
  useEffect(() => {
    if (latestTotal !== undefined && goldUsed !== undefined && against.planned === latestTotal) setMatched({ paid: latestTotal, gold: goldUsed });
  }, [latestTotal, goldUsed, against.planned]);
  const priceChanged = latestTotal !== undefined && matched !== null && matched.paid === against.planned && matched.gold !== goldUsed && latestTotal !== against.planned;
  const refund = Number(draft?.refundPiastres ?? 0);

  async function save() {
    if (saving || readonly) return;
    if (!navigator.onLine) { toast(t("common", "offline"), { error: true }); return; }
    setGeneral(""); setPayRefusal(null);
    const c = readCustomer(tr, cust), l = readLines(lines), e: Record<string, string> = { ...c.errors };
    const fieldErr = (code: string) => tr.t("common", `fieldErrors.${code}`);
    for (const [k, code] of Object.entries(l.errors)) {
      if (k === "lines") e.lines = fieldErr(code);
      else if (k.endsWith("Item")) e[k] = fieldErr(code);
      else e[k] = fieldErr(code);
    }
    if (isNew && !sellerId) e.sellerId = fieldErr("required");   // a new draft always names its seller (backend #223)
    const ce = channelError(channelId, channels);
    if (ce) e.salesChannelId = fieldErr(ce);
    if (shipping && (!governorate || (delivery.loaded && listFee === undefined))) e.deliveryGovernorate = fieldErr(governorate ? "invalid" : "required");
    const money = paidInto();
    Object.assign(e, payErrorTexts(tr, paymentErrors(cash, rsv ? money : banks, "none", !buy)));
    if (dsc.invalid && !buy) e.cashDiscount = sg(tr, "cashDiscountInvalid");
    const xr = checkReceiver(tr, receiver);
    if (xr.name) e.receiverName = xr.name;
    if (xr.nationalId) e.receiverNationalId = xr.nationalId;
    setReceiverErr(xr);
    setErrs(e);
    if (Object.keys(e).length || !c.payload || !l.payload) { setGeneral(t("common", "couldNotSave", { count: Object.keys(e).length })); revealFirstError(); return; }
    // the draft keeps the desk's choices and the methods' amounts of the quote: no quote (a typed price that is not valid, a refused price) means nothing to save
    if (!quote || (!rsv && (manualPrice(manual.sell).invalid || manualPrice(manual.buy).invalid))) { setGeneral(quoteMsg || d("desk.manualInvalid")); revealFirstError(); return; }
    if (newSelling) {
      const latest = quote.q.totalPiastres + fee, paid = against.planned;
      if (paid !== latest || (rsv && cashPaid(cash) + bankPaid(banks) !== paid)) { setPayRefusal({ total: latest, paid }); revealFirstError(); return; }
    } else if (rsv && !moneyLocked) {
      // paid in full, as the reservations page: never a silent click, the note says both amounts
      const paid = cashPaid(cash) + bankPaid(banks);
      if (paid !== quote.q.totalPiastres) { setPayRefusal({ total: quote.q.totalPiastres, paid }); revealFirstError(); return; }
    }
    setSaving(true);
    const written = { ...(waNote.trim() || draft?.note ? { note: waNote.trim() } : {}), ...receiverBody(receiver, Boolean(draft?.receiverName)) };
    const body = moneyLocked ? { salesChannelId: channelId, ...c.payload, ...savedMoney(draft as never), ...written } : {
      ...(isNew && !isUser && branchId ? { branchId } : {}), ...(isNew ? { sellerId } : {}), invoiceType: type, ...(shipping ? { deliveryGovernorate: governorate } : {}), salesChannelId: channelId, ...c.payload, ...deskChoices(form, payRows(cash, banks), l.payload), ...(payment === "visa" ? { payByVisa: true } : {}),
      ...(cashPaid(cash) > 0 ? { cash: cashPaid(cash) } : {}), bankPayments: sentBanks(rsv ? money : banks), ...(dsc.sent && !buy ? { cashDiscount: dsc.sent } : {}),
      ...written,
    };
    try {
      const saved = await api(isNew ? "/sales-drafts" : `/sales-drafts/${draft!.id}`, { method: isNew ? "POST" : "PUT", body, saveKey: saveKey.current });
      saveKey.current = newSaveKey();
      fill(saved);
      // the address names the draft, so a reload reopens it instead of an empty form
      if (isNew) { const u = new URL(window.location.href); u.searchParams.set("new", "draft"); u.searchParams.set("open", String(saved.id)); u.searchParams.delete("held"); u.searchParams.delete("items"); u.searchParams.delete("branch"); u.searchParams.delete("type"); window.history.replaceState(null, "", u); }
      else void pp.refetch();
      toast(d("saved", { number: saved.draftNumber }));
      requestAnimationFrame(() => document.getElementById("sd-head")?.scrollIntoView({ block: "start", behavior: "auto" }));
    } catch (err) { refusal(err); } finally { setSaving(false); }
  }
  function refusal(err: unknown) {
    if (!(err instanceof ApiFailure)) { setGeneral(L("حدث خطأ. حاول مرة أخرى.", "Something went wrong. Try again.")); return; }
    if (!(err.status === 0 || err.status >= 500 || err.error.message === "saveInProgress")) saveKey.current = newSaveKey();   // a definite refusal ends the attempt
    const texts = backendFieldErrors(err.error, tr), e: Record<string, string> = {}, v = err.error.values ?? {};
    let gen = "";
    for (const f of ((err.error.fields ?? []) as { field: string; message?: string }[])) {
      let r: RegExpExecArray | null;
      const payKey = paymentKeyOf(f.field, banks);
      if (f.field === "cashDiscount" && f.message === "notAllowed" && (dsc.sent?.value ?? 0) > 0) gen = d("refused.discountNotAllowed");
      else if (f.field === "payments" && v.total === undefined) gen = d("refused.visaAlone");   // Visa with planned cash or bank rows: no amounts come with this refusal
      else if (f.field === "payments") setPayRefusal({ total: Number(v.total ?? 0), paid: Number(v.paid ?? 0) });
      else if (["discountPercent", "paymentMethods", "payByVisa"].includes(f.field)) gen = d(`refused.${f.field}`);
      else if (f.field === "manualSellPrice" || f.field === "manualBuyPrice") gen = d("desk.manualInvalid");
      else if (payKey) e[payKey] = texts[f.field];
      else if ((r = /^lines\.(\d+)\.(itemId|quantity)$/.exec(f.field))) e[`line${r[1]}${r[2] === "itemId" ? "Item" : "Count"}`] = texts[f.field];
      else if (f.field === "receiverName" || f.field === "receiverNationalId") { e[f.field] = texts[f.field]; setReceiverErr((prev) => ({ ...prev, [f.field === "receiverName" ? "name" : "nationalId"]: texts[f.field] })); }
      else if (["customerName", "customerPhone", "nationalId", "passportNumber", "note", "cashDiscount", "branchId", "salesChannelId", "sellerId", "deliveryGovernorate"].includes(f.field)) e[f.field] = texts[f.field];
      else gen = texts[f.field] ?? tr.errorText(err.error);
    }
    if (!Object.keys(e).length && !gen && err.error.message !== "invalidFields") gen = tr.errorText(err.error);
    if (err.error.message === "notAllowed" && !gen && !Object.keys(e).length) gen = tr.errorText(err.error);
    setErrs(e); setGeneral(gen);
    if (draft && ["draftLocked", "draftWithAccountant", "draftLinesLocked", "draftPaymentLocked", "draftCompleted", "draftReserved"].includes(err.error.message)) api(`/sales-drafts/${draft.id}`).then(fill).then(() => setGeneral(tr.errorText(err.error))).catch(() => {});
  }

  // ── Confirm of a reservation draft, and Complete of a Buy draft (owner, 2026-11-26) ──
  const confirmation = useConfirmReservation(tr, {
    done: (saved) => { fill(saved); reload(); },
    failed: (text, code) => {
      // a price-protection refusal sits with the payment it is about, as the sale's Complete does
      if (["customerNotSent", "nothingReceived", "balanceDue", "refundDue", "priceExpired", "notEnoughCash"].includes(code ?? "")) setCompleteMsg(text); else setGeneral(text);
      revealFirstError();
      if (draft && ["draftLocked", "draftReserved"].includes(code ?? "")) api(`/sales-drafts/${draft.id}`).then(fill).then(() => setGeneral(text)).catch(() => {});
    },
  });
  // A protected Buy pays out the payment on the draft (owner, 2026-12-03: the accountant corrects it to what was paid; no separate list).
  const buyDone = useCompleteBuy(tr, { draft, cash, banks, dirty, due: pp.data?.stage ? (pp.data.settlement?.receivedPiastres ?? null) : undefined, onPayErrors: (p) => setErrs(payErrorTexts(tr, p)),
    done: (saved) => { fill(saved); reload(); }, stale: () => { if (draft) api(`/sales-drafts/${draft.id}`).then(fill).catch(() => {}); } });

  async function remove() {
    if (!draft || !(await confirm({ title: d("deleteTitle"), text: d("deleteAsk", { number: draft.draftNumber }), danger: true, ok: L("حذف", "Delete") }))) return;
    try { await api(`/sales-drafts/${draft.id}`, { method: "DELETE" }); toast(d("deleted", { number: draft.draftNumber })); close(); }
    catch (err) {
      setGeneral(err instanceof ApiFailure ? tr.errorText(err.error) : L("حدث خطأ. حاول مرة أخرى.", "Something went wrong. Try again."));
      // sent to the accountant meanwhile: read it again, so the page shows it locked and drops the Delete button
      if (err instanceof ApiFailure && err.error.message === "draftWithAccountant") api(`/sales-drafts/${draft.id}`).then(fill).then(() => setGeneral(tr.errorText(err.error))).catch(() => {});
    }
  }

  // Not while the typed money is short of the price (owner, 2026-12-01); the comparison is of the saved draft, so changes are saved first.
  const gate = pp.data?.stage === "sales" ? pp.data.sentGate : null;
  const confirmGate = pp.data?.stage === "sales" ? pp.data.confirmGate : null;
  // The accountant step (owner, 2026-12-13): «كمّل الفاتورة» opens the same window as «تأكيد الدفع», with the numbers the server works out. The payment is
  // read-only here; what the accountant chooses in the window is applied by Complete itself.
  const acct = Boolean(draft && pp.data?.stage === "accountant");
  const acctGate = acct ? (pp.data?.confirmGate ?? null) : null;
  const sentWhy = !gate && !confirmGate ? "" : dirty ? L("احفظ المسودة الأول عشان تبعتها للمحاسب.", "Save the draft first to send it to the accountant.") : gate && sentShort(gate) ? sentShortText(sentShort(gate), L) : "";

  // The timer ended while the window was open: it takes the new numbers by itself, and says so.
  const shownTotal = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!confirming) { shownTotal.current = undefined; return; }
    const now = (confirmGate ?? acctGate)?.totalPiastres;
    if (now === undefined) return;
    if (shownTotal.current !== undefined && shownTotal.current !== now) setConfirmNotice(L("التايمر خلص والسعر اتغير: دي الأرقام الجديدة. راجع واختار.", "The timer ended and the price changed: these are the new numbers. Check and choose."));
    shownTotal.current = now;
  }, [confirming, confirmGate?.totalPiastres, acctGate?.totalPiastres]);   // eslint-disable-line react-hooks/exhaustive-deps

  // A draft paid in full at its save (owner, 2026-12-08): «تأكيد الدفع» opens a window with the timer's price against the money paid.
  async function openConfirm() {
    setConfirmNotice(""); setConfirmBusy(true);
    try { await pp.refetch(); setConfirming(true); } finally { setConfirmBusy(false); }
  }
  async function sendConfirm(sent: ConfirmBody) {
    if (!draft || confirmBusy) return;
    setConfirmBusy(true);
    try {
      const out = await api<Protection>(`/sales-drafts/${draft.id}/customer-sent`, { method: "POST", body: sent, saveKey: sendKey.current });
      sendKey.current = newSaveKey();
      qc.setQueryData(["price-protection", draft.id], out);
      setConfirming(false);
      fill(await api(`/sales-drafts/${draft.id}`));
      toast(L("اتأكد الدفع واتبعتت للمحاسب", "Payment confirmed and sent to the accountant"));
    } catch (err) {
      if (!(err instanceof ApiFailure)) { setConfirmNotice(L("حدث خطأ. حاول مرة أخرى.", "Something went wrong. Try again.")); return; }
      if (!(err.status === 0 || err.status >= 500)) sendKey.current = newSaveKey();
      const v = err.error.values ?? {};
      setConfirmNotice(v.paid !== undefined && v.total !== undefined && err.error.message === "invalidFields"
        ? L(`المدفوع ${piastresText(Number(v.paid))} ولازم يبقى ${piastresText(Number(v.total))} بالظبط.`, `Paid ${piastresText(Number(v.paid))}; it must be exactly ${piastresText(Number(v.total))}.`)
        : tr.errorText(err.error));
      await pp.refetch();
    } finally { setConfirmBusy(false); }
  }

  // «تأكيد الدفع» (was «العميل بعت الفلوس», owner 2026-12-03): 5 s to undo (the pill turns into «تراجع»), then the sales loop stops on the server.
  function customerSent() {
    if (!draft || sending !== null || sendBusy) return;
    const id = window.setTimeout(async () => {
      setSending(null); setSendBusy(true);
      try {
        const out = await api<Protection>(`/sales-drafts/${draft.id}/customer-sent`, { method: "POST", saveKey: sendKey.current });
        sendKey.current = newSaveKey();
        qc.setQueryData(["price-protection", draft.id], out);
        toast(L("اتبعتت للمحاسب على السعر ده", "Sent to the accountant at this price"));
      } catch (err) {
        if (!(err instanceof ApiFailure && (err.status === 0 || err.status >= 500))) sendKey.current = newSaveKey();
        toast(err instanceof ApiFailure && err.error.message === "notInSalesLoop" ? L("المسودة دي مش في مرحلة المبيعات خلاص.", "This draft is no longer with sales.")
          : err instanceof ApiFailure && err.error.message === "paidBelowHeldTotal" ? sentShortText(Number(err.error.values?.amountDue ?? 0), L) : L("ماتبعتتش. حاول تاني.", "Not sent. Try again."), { error: true });
        void pp.refetch();
      } finally { setSendBusy(false); }
    }, 5000);
    setSending(id);
    toast(L("هتتبعت للمحاسب بعد ٥ ثواني: دوس «تراجع» لو غلط", "Sending to the accountant in 5 s: press “Undo” if wrong"));
  }
  const undoSent = () => { if (sending !== null) { window.clearTimeout(sending); setSending(null); toast(L("اتلغى", "Cancelled")); } };
  const sendTimer = useRef<number | null>(null);
  sendTimer.current = sending;
  useEffect(() => () => { if (sendTimer.current !== null) window.clearTimeout(sendTimer.current); }, []);

  // ── Complete ──
  const need = (l: Row) => scanned.filter((s) => s.itemName === l.itemName && s.karat === l.karat).length;
  const addCode = async (typed?: string) => {
    const r = readPieceCode(tr, typed ?? pc);
    if (!(typed ?? pc).trim() || adding) return;
    if (r.error !== undefined) { setPcErr(r.error); return; }
    if (scanned.some((s) => s.code.toLowerCase() === r.code.toLowerCase())) { setPcErr(d("codeDuplicate")); return; }
    setAdding(true); setPcErr("");
    try {
      const found = ((await api("/piece-choices", { query: { search: r.code, page: 1 } })).items ?? []) as Row[];
      const p = found.find((x) => String(x.pieceCode).toLowerCase() === r.code.toLowerCase());
      if (!p) { setPcErr(d("codeNotFound")); return; }
      if (p.sold || p.inTransfer) { setPcErr(d("codeUnavailable")); return; }
      const ln = (draft?.lines ?? []).find((x: Row) => x.itemName === p.itemName && x.karat === p.karat);
      if (!ln) { setPcErr(d("codeNotOnDraft", { item: p.itemName, karat: p.karat })); return; }
      if (need(ln) >= ln.quantity) { setPcErr(d("codeItemFull", { item: ln.itemName })); return; }
      setScanned((s) => [...s, { code: p.pieceCode, itemName: p.itemName, karat: p.karat }]); setPc(""); setMismatch([]); setCodeErr({}); setCompleteMsg("");
      completeKey.current = newSaveKey();
    } catch (err) { setPcErr(err instanceof ApiFailure ? tr.errorText(err.error) : d("codeNotFound")); }
    finally { setAdding(false); document.getElementById("sd-code")?.focus(); }
  };
  // "First available" (owner, 2026-11-26): the code of a piece of this item in stock in the draft's branch, not scanned yet, into the box; the
  // person still presses Add. The pages are read until one is found: the first ones may all be scanned already.
  async function firstAvailable(line: Row) {
    if (!draft || seeking) return;
    setSeeking(line.itemId); setPcErr("");
    try {
      const code = await firstAvailablePiece(line.itemId, draft.branchId, scanned.map((one) => one.code));
      if (code) { setPc(code); document.getElementById("sd-code")?.focus(); return; }
      setPcErr(L(`مفيش قطعة متاحة من ${line.itemName} في الفرع.`, `No piece of ${line.itemName} is available in the branch.`));
    } catch (err) { setPcErr(err instanceof ApiFailure ? tr.errorText(err.error) : d("codeNotFound")); }
    finally { setSeeking(""); }
  }
  // A price difference inside the allowed amount is nobody's to pay (owner, 2026-12-07): say so and ask, before anything is made. Read fresh: the held price moves.
  async function sayDifference(): Promise<boolean> {
    if (!ppOn) return true;
    const fresh = (await pp.refetch()).data ?? pp.data;
    const text = absorbedText(fresh?.settlement, L, buy);
    return !text || confirm({ title: L("في فرق في السعر", "The price differs"), text, ok: L("كمّل", "Complete"), cancel: L("رجوع", "Back") });
  }

  // `confirm`: what the accountant chose in the «كمّل الفاتورة» window (owner, 2026-12-13); then the payment is not sent from here, the server applies the choice
  // first. Without it (an older draft with no agreed price) the payment on the draft is sent as before.
  async function complete(confirm?: ConfirmBody) {
    if (!draft || completing) return;
    let pay = {};
    if (!confirm) {
      const money = paidInto();
      const p = paymentErrors(cash, money, "none", !buy);
      if (Object.keys(p).length) { setErrs(payErrorTexts(tr, p)); revealFirstError(); return; }
      // The invoice is paid with the payment on the draft (owner, 2026-12-03): the backend settles against the same money (inside the tolerance the shop absorbs the difference).
      pay = { ...(cashPaid(cash) > 0 ? { cash: cashPaid(cash) } : {}), bankPayments: sentBanks(money) };
      if (!(await sayDifference())) return;
    }
    setCompleting(true); setCompleteMsg(""); setMismatch([]); setCodeErr({}); setPayRefusal(null);
    try {
      const done = await api(`/sales-drafts/${draft.id}/complete`, { method: "POST", saveKey: completeKey.current,
        body: { lines: scanned.map((s) => ({ pieceCode: s.code })), ...(confirm ? { confirm } : pay) } });
      completeKey.current = newSaveKey();
      setConfirming(false); setConfirmNotice("");
      fill(done); setScanned([]); setPayTo({}); void pp.refetch();
      toast(d("completed", { number: done.salesInvoiceNumber }));
    } catch (err) {
      if (!(err instanceof ApiFailure)) { if (confirm) setConfirmNotice(L("حدث خطأ. حاول مرة أخرى.", "Something went wrong. Try again.")); else setCompleteMsg(L("حدث خطأ. حاول مرة أخرى.", "Something went wrong. Try again.")); }
      else {
        if (!(err.status === 0 || err.status >= 500 || err.error.message === "saveInProgress")) completeKey.current = newSaveKey();
        const v = err.error.values ?? {}, m = err.error.message;
        // A refusal about the choice or the money stays in the window, with the new numbers; anything else closes it and is said on the page.
        if (confirm) {
          const aboutChoice = ["priceChangedWhileConfirming", "confirmChoiceInvalid", "notEnoughCash", "priceExpired", "noGoldPriceToday"].includes(m) || (m === "invalidFields" && ((err.error.fields ?? []) as { field: string }[]).some((f) => f.field === "payments" || f.field === "paymentMethods" || f.field === "cash" || f.field === "choice"));
          if (aboutChoice) {
            setConfirmNotice(v.paid !== undefined && v.total !== undefined && m === "invalidFields"
              ? L(`المدفوع ${piastresText(Number(v.paid))} ولازم يبقى ${piastresText(Number(v.total))} بالظبط.`, `Paid ${piastresText(Number(v.paid))}; it must be exactly ${piastresText(Number(v.total))}.`)
              : completeRefusal(m, v, L) ?? tr.errorText(err.error));
            void pp.refetch();
            return;
          }
          setConfirming(false);
        }
        const ppMsg = completeRefusal(m, v, L);
        if (ppMsg) { setCompleteMsg(ppMsg); void pp.refetch(); }
        else if (m === "draftItemsMismatch") {
          setMismatch(Array.isArray(v.items) ? (v.items as Row[]) : []);
          const ce: Record<string, string> = {};
          for (const f of ((err.error.fields ?? []) as { field: string }[])) { const r = /^lines\.(\d+)\.pieceCode$/.exec(f.field); if (r && scanned[+r[1]]) ce[scanned[+r[1]].code] = tr.errorText({ message: m }); }
          setCodeErr(ce); setCompleteMsg(tr.errorText(err.error));
        } else if (((err.error.fields ?? []) as { field: string }[]).some((f) => f.field === "operation")) setCompleteMsg(d("refused.operation"));
        else if (((err.error.fields ?? []) as { field: string }[]).some((f) => f.field === "payments")) setPayRefusal({ total: Number(v.total ?? 0), paid: Number(v.paid ?? 0) });
        else {
          const ce: Record<string, string> = {};
          for (const f of ((err.error.fields ?? []) as { field: string }[])) { const r = /^lines\.(\d+)\.pieceCode$/.exec(f.field); if (r && scanned[+r[1]]) ce[scanned[+r[1]].code] = tr.errorText(err.error); }
          setCodeErr(ce); setCompleteMsg(tr.errorText(err.error));
          if (m === "draftCompleted" || m === "draftLocked") api(`/sales-drafts/${draft.id}`).then(fill).catch(() => {});
        }
      }
    } finally { setCompleting(false); }
  }

  // «كمّل الفاتورة»: in the accountant step it opens the same window as the sales «تأكيد الدفع» (the numbers are read again first); a draft with no gate is completed as before.
  async function startComplete() {
    if (!acct) { void complete(); return; }
    setConfirmNotice(""); setConfirmBusy(true);
    try {
      const fresh = (await pp.refetch()).data;
      if (fresh?.confirmGate) setConfirming(true); else await complete();
    } finally { setConfirmBusy(false); }
  }

  if (!loaded) return <p className="help" role="status">{t("common", "loading")}</p>;
  if (gone) return <div className="note warn" role="alert">{tr.errorText({ message: "salesDraftNotFound" })}</div>;

  const branchLabel = draft?.branchName ?? (isUser ? ownBranch : branches.find((b) => b.id === branchId)?.branchName) ?? "";
  // The seller (اسم البائع) and the creator (اسم المستخدم), kept apart since backend #223. A saved draft: its own (an older one's seller is its creator).
  const sellerName = (draft ? draft.sellerName || draft.employeeName : sellers.find((x) => x.id === sellerId)?.name as string | undefined) ?? "";
  const creatorName = (draft ? draft.employeeName : me?.name) ?? "";
  // The message shows the price the customer paid (owner, 2026-12-08): the current one on a new draft, the agreed one on a saved draft.
  const msg = agreedAt && !fixedDraft ? alt : quote;
  const waText = msg ? buildDeskMessage(messageInput(form, msg.q, msg.cash, { refund, date: today(), branch: branchLabel, channel: channelName, seller: sellerName, customer: cust.customerName.trim(), nationalId: latinNumber(cust.nationalId.trim()), passport: passportText(cust.passportNumber), ...(receiver.on ? { receiverName: receiver.name.trim(), receiverNationalId: latinNumber(receiver.nationalId.trim()) } : {}), phone: latinNumber(cust.customerPhone.trim()), type, rows: payRows(cash, banks), delivery: shipping && governorate && !noGovernorate ? { name: governorateName(governorate, true), amount: fee } : undefined })) : "";

  const waShown = shownMessage(waText, waNote);
  const ppBlock = completeBlock(pp.data, L, buy);
  const typedManual = manualPrice(rsv ? "" : operation === "sell" ? manual.sell : manual.buy);
  const typeLabels: Record<string, string> = { sale: d("typeSale"), delivery: L("تسليم", "Delivery"), handover: L("تسليم", "Hand over"), shipping: L("توصيل", "Shipping"), reservation: L("حجز", "Reservation") };
  // The account is picked on the payment line (owner, 2026-12-07). Only a read-only form (a draft sent to the accountant, or locked) asks it here, for a line saved
  // without one before: its rows cannot be edited, and it may still be completed.
  const shownAmount = (b: { method: string; amount?: unknown }) => typedPiastres(String(b.amount).trim()) ?? 0;
  const receivedInto = banks.map((b, i) => (readonly && !b.bankAccountId && String(b.amount ?? "").trim() !== "")
    ? <div className="w-64 max-w-full" key={`pt${i}`} data-k={`bank${i}Account`} data-err={errs[`bank${i}Account`] ? "" : undefined}>
        <Field htmlFor={`pt${i}-btn`} error={errs[`bank${i}Account`]} label={L(`الحساب اللي استلم ${d(`desk.pay.${b.method}`)} (${piastresText(shownAmount(b))})`, `Account that received ${d(`desk.pay.${b.method}`)} (${piastresText(shownAmount(b))})`)}>
          <Select id={`pt${i}-btn`} options={accountOptions(accounts).map(([v, t]) => ({ value: String(v), label: t }))} value={payTo[i] ?? ""} placeholder={sg(tr, "choose")} onChange={(v: string) => { setPayTo({ ...payTo, [i]: v }); setErrs(withoutPayErrors); }} />
        </Field>
      </div> : null);
  const pick = (patch: () => void) => { touch(); patch(); };
  // The totals: of a saved draft, and of a new shipping one, so its delivery shows before the first save.
  const bar = draft || (shipping && quote) ? (() => { const paid = against.planned, ship = shipping ? { delivery: fee } : {};
    if (quote && !kept) { const q = quote.q, c = quote.cash ?? q, disc = Math.max(0, c.beforeDiscountPiastres - c.totalPiastres); return { gold: q.beforeDiscountPiastres - q.feeTotalPiastres, making: q.feeTotalPiastres, gross: q.beforeDiscountPiastres, discount: disc, makingLeft: q.feeTotalPiastres - disc, paid, left: total - paid, ...ship }; }
    if (!draft) return null;
    const tt = draft.totals;
    return { gold: tt.goldTotal, making: tt.makingTotal, gross: tt.grossTotal, discount: tt.discount, makingLeft: tt.makingTotal - tt.discount, paid, left: tt.total - paid, ...(draft.invoiceType === "shipping" ? { delivery: tt.deliveryFee } : {}) }; })() : null;
  // The colour of «المتبقي للدفع» (owner, 2026-12-09): a selling draft with price protection, in the sales and the accountant step.
  const tolShort = ppSettings.data?.toleranceMorePiastres ?? ppSettings.data?.tolerancePiastres ?? 0;
  const tolOver = ppSettings.data?.toleranceLessPiastres ?? ppSettings.data?.tolerancePiastres ?? 0;
  const leftTone = bar && draft && pp.data?.stage && !buy && draft.status === "open" && ppSettings.data ? remainingTone(bar.left, tolShort, tolOver) : undefined;
  // Admin / Super admin, a desk-wide role (even on another user's draft), or the action complete-sales-draft (own draft only); hidden until the person is known; a Buy draft is a quote only
  const canComplete = canCompleteDraft(me, draft?.status, buy, draft?.invoiceType) && (!foreign || accountantEdits);
  // one main button at a time on a reservation (owner, 2026-11-26): Save when new or changed, Confirm when saved and unchanged
  const buttons = draftButtons({ saved: Boolean(draft), reservation: rsv || shipping, dirty });
  const canConfirm = canConfirmReservation(me, draft) && buttons.confirm;
  const canCompleteBuy = canCompleteBuyDraft(me, draft) && (!foreign || accountantEdits);
  // Price protection: a sale, a reservation and a Buy draft alike (price-protection.md §3.3); an older draft has no price stage.
  const ppOn = Boolean(pp.data?.stage);
  // A price-protected draft's payment may go above the total by the "customer paid more" allowance (owner, 2026-12-03): the accountant types
  // the money that arrived, and Complete absorbs that much. Beyond it, or on a draft without protection, it stays refused, as the backend does.
  const overBy = against.planned - total;
  const overAllowed = ppOn || isNew ? (ppSettings.data?.toleranceLessPiastres ?? ppSettings.data?.tolerancePiastres ?? 0) : 0;
  // Whoever completes takes the payment here: typing it is not a change of the draft. A protected reservation's Confirm sends it too.
  const takesPayment = canComplete || canCompleteBuy || (canConfirm && ppOn);
  const mayOpenInvoice = Boolean(me?.screens.some((s: string) => s === INVOICES_KEY || s === "gold-sales/sales-invoices-list"));
  const allScanned = draft ? (draft.lines as Row[]).every((l) => need(l) === l.quantity) && scanned.length === draft.totals.quantity : false;

  const rowItem = (id: string) => { const it = items.find((x) => x.id === id) ?? (draft?.lines ?? []).find((x: Row) => x.itemId === id); return { name: String(it?.itemName ?? ""), karat: String(it?.karat ?? "") }; };
  // A piece already on the ticket counts up (one line per item, up to 999); a new piece adds a line.
  const addItem = (id: string) => {
    if (!id) return;
    const at = lines.findIndex((l) => l.itemId === id);
    if (at >= 0) { pick(() => setLines((ls) => ls.map((x, j) => (j === at ? { ...x, count: String(Math.min(999, (parseInt(latinNumber(x.count), 10) || 0) + 1)) } : x)))); return; }
    if (lines.length < LINES_MAX) pick(() => setLines((ls) => [...ls, { itemId: id, count: "1" }]));
  };
  const step = (i: number, by: number) => { const n = Math.min(999, Math.max(1, (parseInt(latinNumber(lines[i].count), 10) || 0) + by)); touch(); setLines((ls) => ls.map((x, j) => (j === i ? { ...x, count: String(n) } : x))); };
  const dropLine = (i: number) => { touch(); setErrs({}); setLeaving(i); setTimeout(() => { setLines((ls) => ls.filter((_, j) => j !== i)); setLeaving(null); }, 180); };
  const side = buy ? "buy" : "sell";
  // Typing a price by hand is the sales-manual-price action (owner, 2026-12-02). Without it the row is gone; a price already typed on the draft still shows, read only.
  const mayManual = hasAction(me, "sales-manual-price");
  const manualOpen = (mayManual && typing) || manual[side] !== "";
  const listPrice: Row | null | undefined = fixedDraft ? (pp.data?.current ? listOfHeld({ at: pp.data.current.startsAt, price: pp.data.current.price }) : null) : held ? listOfHeld(held) : price;   // the held price while the timer runs, else the live list
  const shownPrice = (s: "sell" | "buy") => (listPrice ? piastresText(metal === "silver" ? (s === "sell" ? listPrice.silverSellPrice : listPrice.silverBuyPrice) : s === "sell" ? listPrice.sellPrice : listPrice.buyPrice) : "—");
  // Karat 24 beside karat 21 (owner, 2026-11-18): the 21 price x 24 / 21, half up, the same rule every price uses (pricePerGram).
  const shown24 = (s: "sell" | "buy") => { const p21 = listPrice ? (s === "sell" ? listPrice.sellPrice : listPrice.buyPrice) : null; const p = p21 == null ? null : pricePerGram({ sellPrice: p21, silverSellPrice: null }, "24"); return p === null ? "—" : piastresText(Number(p)); };
  const totalText = kept || quote ? piastresText(total) : "—";
  const statusText = price ? d("desk.priceOk") : price === null ? d("goldNone") : d("desk.priceReading");
  const clash = idClash(tr, cust);   // both IDs typed: said while typing (owner, 2026-12-03)
  const custErr = Boolean(clash.nationalId || errs.customerName || errs.nationalId || errs.passportNumber || errs.customerPhone || errs.deliveryGovernorate);
  // Progressive steps (owner, 2026-11-08): the branch first, then the pieces, then the customer and saving. A saved draft, and any error, shows everything.
  const payErr = Object.keys(errs).some((k) => k === "cash" || k === "sum" || k === "cashDiscount" || k.startsWith("bank"));
  const stepBranch = !(isNew && !isUser) || Boolean(branchId);
  const showMore = !isNew || lines.length > 0 || custErr || payErr;


  // ── Desk one: "the counter slip". The work on one side (setup, pieces, then customer, payment and complete as they become relevant) and one slip on the
  // other that always holds the price, the total, the WhatsApp text and Save; on a phone the total, Copy and Save ride in a bar pinned to the bottom.
  const locked = readonly;
  // Once the payment is confirmed the pieces are fixed for everyone, the accountant and admins too (owner, 2026-12-07); the rest of the form is as before.
  const linesLocked = linesLockedOf(locked, pp.data?.stage) || moneyLocked;
  const setupLocked = !isNew || locked;
  const opItems = [{ id: "sell" as Operation, label: L("بيع", "Sell") }, { id: "buy" as Operation, label: L("شراء", "Buy") }];
  const metalItems = [{ id: "gold" as Metal, label: L("دهب", "Gold") }, { id: "silver" as Metal, label: L("فضة", "Silver") }];
  const typeItems = deskTypes(type, isNew, noSale).map((k) => ({ id: k, label: typeLabels[k] ?? k }));
  // The priced governorates; a saved draft's own governorate and price stay offered even when the list no longer prices it, or prices it differently.
  const savedGov = draft?.deliveryGovernorate && (keptFee || listFee === undefined) ? [{ governorate: String(draft.deliveryGovernorate), pricePiastres: Number(draft.totals?.deliveryFee ?? 0) }] : [];
  const govOptions = [...savedGov, ...delivery.prices.filter((p) => p.governorate !== savedGov[0]?.governorate)].map((p) => ({ value: p.governorate, label: `${governorateName(p.governorate, tr.isAr)} · ${piastresText(p.pricePiastres)}` }));
  const sellerOptions = sellers.map((u) => ({ value: String(u.id), label: String(u.name ?? "") }));
  const title = draft ? L(`مسودة رقم ${draft.draftNumber}`, `Draft ${draft.draftNumber}`) : rsv ? L("حجز جديد", "New reservation") : L("مسودة جديدة", "New draft");
  const saveText = saving ? L("بنحفظ…", "Saving…") : !isNew ? L("احفظ التعديلات", "Save changes") : rsv ? L("احفظ الحجز", "Save reservation") : L("احفظ المسودة", "Save the draft");
  const priceState = price ? "live" : price === null ? "none" : "unknown";
  const quoteLine = (id: string) => quote?.q.lines.find((x) => x.itemId === id);
  const left = (id: string) => stock?.get(id);
  const full = lines.length >= LINES_MAX;
  // A reservation and a shipping draft (owner, 2026-12-13) take any item, in stock or not, and show no stock.
  const tileOff = (id: string) => full || (!buy && !rsv && !shipping && stock !== undefined && (left(id) ?? 0) <= 0);
  const visual = pickable.length > 0 && pickable.length <= 12;
  const q = quote?.q;
  const base = quote ? quote.cash ?? quote.q : null;
  const discountShown = base ? Math.max(0, base.beforeDiscountPiastres - base.totalPiastres) : 0;
  const visaUplift = q && quote?.cash ? q.totalPiastres - quote.cash.totalPiastres : 0;
  const countOf = (l: DeskLine) => parseInt(latinNumber(l.count), 10) || 0;
  const fx = fixedDraft && draft?.totals ? draft.totals : null;   // a finished draft: its own saved amounts
  const breakdown: [string, string][] = q ? [
    [L("قبل الخصم", "Before discount"), piastresText(fx ? fx.grossTotal : q.beforeDiscountPiastres)],
    [buy ? L("الكاش باك", "Cashback") : L("المصنعية", "Workmanship"), piastresText(fx ? fx.makingTotal : q.feeTotalPiastres)],
    ...(!buy ? [[L("الخصم", "Discount"), (fx ? fx.discount : discountShown) ? `− ${piastresText(fx ? fx.discount : discountShown)}` : piastresText(0)] as [string, string]] : []),
    ...(payment === "visa" ? [[L(`فيزا +${VISA_PERCENT}٪`, `Visa +${VISA_PERCENT}%`), piastresText(visaUplift)] as [string, string]] : []),
    ...(shipping ? [[L("التوصيل", "Delivery"), piastresText(fee)] as [string, string]] : []),
    [L("الوزن", "Weight"), `${milligramsText(q.weightMg)} ${L("جم", "g")}`],
    [L("عدد القطع", "Units"), String(q.units)],
  ] : [];

  const opLabel = opItems.find((o) => o.id === operation)?.label ?? "";
  const metalLabel = metalItems.find((o) => o.id === metal)?.label ?? "";
  // Stock shows a word, never a number (owner, 2026-11-25); the out-of-stock block (tileOff) is unchanged.
  const stockChip = (n: number | undefined) => n === undefined || rsv || shipping ? null : n <= 0
    ? <Chip tone="carnelian">{L("مش متاح", "Out of stock")}</Chip> : <Chip tone="malachite">{L("متاح", "In stock")}</Chip>;
  const value = (v: string, strong?: boolean) => <span dir="ltr" className={`block text-end tabular-nums ${strong ? "font-semibold text-label" : "text-secondary"}`}>{v}</span>;
  const errLine = (m: string | undefined | false) => m ? <p role="alert" className="text-meta font-medium text-danger">{m}</p> : null;
  const completeReady = Boolean((canComplete && draft && allScanned && !dirty && !completeBlock(pp.data, L)) || ((canCompleteBuy || canConfirm) && !dirty));
  const discOn = (may || accountantEdits) && !locked;

  // A new draft by address (/sales/desk?new=draft) without the action (owner, 2026-12-20): a notice, never the blank form. An opened draft is never refused here.
  if (!row?.id && me && !mayCreateDraft(me)) {
    return (
      <div className="hallmark one-desk" data-no-create>
        <Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />}>{L("مش مسموحلك تعمل مسودة جديدة. اطلب الصلاحية من الأدمن.", "You can't create a new draft. Ask an Admin for the permission.")}</Banner>
        <div className="mt-3"><Button variant="soft" size="sm" icon={<Icons.ArrowLeft aria-hidden className="rtl:rotate-180" />} onClick={close}>{d("backToList")}</Button></div>
      </div>
    );
  }

  return (
    <div className={`hallmark one-desk${locked ? " is-locked" : ""}`} data-op={operation} data-metal={metal}>
      {dialog}
      {confirmation.dialog}
      {confirming && (confirmGate ?? acctGate) && draft && (
        <HmConfirmPayment key={`${(confirmGate ?? acctGate)!.totalPiastres}-${(confirmGate ?? acctGate)!.case}`} tr={tr} gate={(confirmGate ?? acctGate)!} title={acctGate ? L("كمّل الفاتورة", "Complete the invoice") : undefined} karats={[...new Set<string>((draft.lines ?? []).map((l: Row) => (draft.metal === "silver" ? "999" : String(l.karat))))]}notice={confirmNotice} busy={confirmBusy || completing} onClose={() => setConfirming(false)} onConfirm={(sent) => void (acctGate ? complete(sent) : sendConfirm(sent))}
          cash={cash} banks={banks} accounts={accountOptions(accounts)} methodLabel={(m) => d(`desk.pay.${m}`)} noCash={noCashPay(me)} payByVisa={Boolean(draft.payByVisa)} />
      )}
      <header id="sd-head" data-draft-number={draft?.draftNumber} className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {rsv && <Chip tone="gold">{draft ? L("حجز", "Reservation") : title}</Chip>}
          {branchLabel && <Chip>{branchLabel}</Chip>}
          {draft && <span data-seller><Chip>{L("اسم البائع", "Seller")}: {sellerName || "—"}</Chip></span>}
          {draft && <span data-creator><Chip>{L("اسم المستخدم", "Typed by")}: {creatorName || "—"}</Chip></span>}
          <Chip><span dir="ltr">{String(draft?.createdDay ?? today())}</span></Chip>
        </div>
        <Button variant="soft" size="sm" icon={<Icons.ArrowLeft aria-hidden className="rtl:rotate-180" />} onClick={close}>{d("backToList")}</Button>
      </header>

      <div className="mb-3 grid gap-2 empty:hidden">
        {note && note.state !== "editable" && (
          <div id="sd-lock">
            <Banner tone={note.state === "completed" || note.state === "reserved" ? "ok" : "warn"} icon={note.state === "completed" || note.state === "reserved" ? <Icons.Check aria-hidden /> : <Icons.TriangleAlert aria-hidden />} live
              action={note.state === "reserved" ? (
                <span className="flex items-center gap-2" id="sd-reserved">
                  {draft?.reservationNumber ? <Chip tone="malachite">{shipping ? L("توصيل", "Delivery") : L("حجز", "Reservation")} <span dir="ltr">{code6(draft.reservationNumber)}</span></Chip> : <Chip tone="carnelian">{shipping ? L("التوصيل اللي اتعمل من المسودة دي اتمسح", "The delivery made from this draft was deleted") : L("الحجز اللي اتعمل من المسودة دي اتمسح", "The reservation made from this draft was deleted")}</Chip>}
                  {draft?.reservationNumber && canOpen(me, ["gold-sales/reservations-list"]) && <Button variant="soft" size="sm" onClick={() => router.push(`/sales/${shipping ? "deliveries" : "reservations"}?open=${draft.reservationId}`)}>{shipping ? L("افتح التوصيل", "Open the delivery") : L("افتح الحجز", "Open the reservation")}</Button>}
                </span>) : note.state === "completed" && draft?.salesInvoiceNumber ? (
                <span className="flex items-center gap-2">
                  <Chip tone="malachite">{L("فاتورة", "Invoice")} <span dir="ltr">{code6(draft.salesInvoiceNumber)}</span></Chip>
                  {mayOpenInvoice && draft.salesInvoiceId && <Button variant="soft" size="sm" onClick={() => router.push(`/sales/sales-invoices?open=${draft.salesInvoiceId}`)}>{L("افتح الفاتورة", "Open the invoice")}</Button>}
                </span>) : undefined}>
              {note.text}
            </Banner>
          </div>
        )}
        {refund > 0 && <div id="sd-refund"><Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />}>{L(`العميل له ${piastresText(refund)} جنيه تترجعله كاش من خزنة الفرع.`, `The customer gets ${piastresText(refund)} back in cash from the branch safe.`)}</Banner></div>}
        {foreign && !accountantEdits && <Banner tone="info" icon={<Icons.Eye aria-hidden />} live>{L("دي مسودة زميل: تقدر تشوفها بس.", "Another person's draft: view only.")}</Banner>}
        {buy && draft?.status === "open" && <div id="sd-buynote"><Banner tone="info" icon={<Icons.Info aria-hidden />} live>{L("الشراء بيتحفظ كمسودة، ولما يتم بيتدفع للعميل وتدخل القطع المخزون.", "A Buy is saved as a draft; on Complete the customer is paid and the pieces go into stock.")}</Banner></div>}
        {shipping && isNew && <Banner tone="info" icon={<Icons.Info aria-hidden />}>{L("التوصيل بيتحفظ كمسودة، وتقدر تختار أي قطعة حتى لو مش في المخزون. بيبقى توصيل لما المحاسب أو المدير يأكّده، وبعدها القطع والفاتورة بيتعملوا من صفحة التوصيل.", "A delivery is saved as a draft, any piece in stock or not. It becomes a delivery once the accountant or a manager confirms it; its pieces and invoice are then made on the Deliveries page.")}</Banner>}
        {rsv && isNew && <Banner tone="info" icon={<Icons.Info aria-hidden />}>{L("الحجز بيتحفظ كمسودة مدفوعة بالكامل، وتقدر تختار أي قطعة حتى لو مش في المخزون. بيبقى حجز لما المحاسب أو المدير يأكّده.", "A reservation is saved as a draft paid in full, any piece in stock or not. It becomes a reservation once the accountant or a manager confirms it.")}</Banner>}
      </div>

      <div className="one-grid">
        <div className="one-work">
          <Group title={<span id="one-setup-h">{L("العملية", "Operation")}</span>}>
            <div className="grid gap-3 p-3" role="group" aria-labelledby="one-setup-h">
              {setupLocked ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Chip>{opLabel}</Chip><Chip>{metalLabel}</Chip>{!buy && <Chip>{typeLabels[type] ?? type}</Chip>}
                  {metal === "silver" && !rsv && !linesLocked && <Segmented size="sm" label={L("التغليف", "Wrapping")} value={wrapping} onChange={(v) => pick(() => setWrapping(v))}
                    options={[{ value: "wrapped" as Wrapping, label: L("متغلفة", "Wrapped") }, { value: "unwrapped" as Wrapping, label: L("من غير تغليف", "Unwrapped") }]} />}
                  {metal === "silver" && !rsv && linesLocked && <Chip>{wrapping === "wrapped" ? L("متغلفة", "Wrapped") : L("من غير تغليف", "Unwrapped")}</Chip>}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <Segmented label={L("بيع ولا شراء", "Sell or buy")} value={operation} options={opItems.map((o) => ({ value: o.id, label: o.label }))}
                    onChange={(v) => pick(() => { setOperation(v); if (v === "buy") { setType("sale"); setKind("amount"); setDisc(""); } setBanks([]); })} />
                  <Segmented label={L("المعدن", "Metal")} value={metal} options={metalItems.map((o) => ({ value: o.id, label: o.label }))}
                    onChange={(v) => pick(() => { setMetal(v); setLines([]); })} />
                  {!buy && (isNew && carried.type
                    ? <Chip>{typeLabels[type] ?? type}</Chip>   // from an accepted request: fixed
                    : <Segmented label={L("النوع", "Type")} value={type} options={typeItems.map((o) => ({ value: o.id, label: o.label }))} onChange={(v) => { if (v !== type) pick(() => { setType(v); setLines([]); setErrs({}); }); }} />)}
                  {metal === "silver" && !rsv && <Segmented label={L("التغليف", "Wrapping")} value={wrapping} onChange={(v) => pick(() => setWrapping(v))}
                    options={[{ value: "wrapped" as Wrapping, label: L("متغلفة", "Wrapped") }, { value: "unwrapped" as Wrapping, label: L("من غير تغليف", "Unwrapped") }]} />}
                </div>
              )}
              <div className="flex flex-wrap items-start gap-3">
                {isNew && !isUser && (
                  <div className="w-56 max-w-full" data-k="branchId" data-err={errs.branchId ? "" : undefined}>
                    <Field label={d("branch")} htmlFor="branchId-btn" error={errs.branchId}>
                      <Select id="branchId-btn" options={branches.map((b) => ({ value: String(b.id), label: String(b.branchName) }))} value={branchId} invalid={!!errs.branchId} placeholder={sg(tr, "choose")}
                        onChange={(v) => pick(() => { setBranchId(v); setLines([]); })} />
                    </Field>
                  </div>
                )}
                {/* The seller: picked by everyone on a new draft, required, nothing preselected; fixed once saved (backend #223). */}
                {isNew && (
                  <div className="w-56 max-w-full" data-k="sellerId" data-seller data-err={errs.sellerId ? "" : undefined}>
                    <Field label={`${L("اسم البائع", "Seller")} *`} htmlFor="sellerId-btn" error={errs.sellerId}
                      hint={branchId && !sellers.length ? L("مفيش بياع في الفرع ده: ادّي مستخدم دور كول سنتر أو مبيعات الفرع من شاشة المستخدمين.", "No seller in this branch: give a user the call center or branch sales role on the Users screen.") : undefined}>
                      <Select id="sellerId-btn" options={sellerOptions} value={sellerId} invalid={!!errs.sellerId} disabled={saving || !sellers.length} placeholder={sg(tr, "choose")}
                        onChange={(v) => { touch(); setSellerId(v); setErrs(({ sellerId: _gone, ...rest }) => rest); }} />
                    </Field>
                  </div>
                )}
                {isNew && (
                  <div className="w-56 max-w-full" data-creator>
                    <Field label={L("اسم المستخدم", "Typed by")} htmlFor="creatorName">
                      <Input id="creatorName" readOnly disabled value={creatorName} />
                    </Field>
                  </div>
                )}
                <div className="w-56 max-w-full" data-k="salesChannelId" data-err={errs.salesChannelId ? "" : undefined}>
                  <Field label={L("قناة البيع", "Sales channel")} htmlFor="salesChannelId-btn" error={errs.salesChannelId}>
                    <Select id="salesChannelId-btn" options={channels.map(([v, t]) => ({ value: String(v), label: t }))} value={channelId} disabled={!isNew || locked} invalid={!!errs.salesChannelId} placeholder={sg(tr, "choose")}
                      onChange={(v) => pick(() => setChannelId(v))} />
                  </Field>
                </div>
              </div>
            </div>
            {!(isNew && !isUser) && <ListRow label={d("branch")}>{value(branchLabel || "—", true)}</ListRow>}
          </Group>

          <div id="lineRows" data-k="lines" data-err={errs.lines ? "" : undefined}>
            <Group title={L("القطع", "Pieces")}
              action={lines.length > 0 && !linesLocked ? <Button variant="soft" size="sm" onClick={() => pick(() => { setLines([]); setErrs({}); })}>{L("امسح الكل", "Clear all")}</Button> : undefined}>
              {!stepBranch ? <div className="meta px-3 py-3">{L("اختار الفرع الأول، وبعدين ضيف القطع.", "Pick the branch first, then add the pieces.")}</div> : !linesLocked && (
                visual ? (
                  <div className="one-tiles p-3" role="group" aria-label={L("ضيف قطعة", "Add a piece")}>
                    {pickable.map((it) => (
                      <Button key={it.id} variant="soft" className="one-tile" disabled={tileOff(it.id)} onClick={() => addItem(it.id)} data-item={it.id}>
                        <span className="text-[0.9375rem] font-semibold tabular-nums" dir="ltr">{milligramsText(it.weight)} g</span>
                        <span className="text-meta text-secondary">{it.itemName}</span>
                        <span className="flex flex-wrap items-center gap-1.5"><Chip><span dir="ltr">{it.karat}K</span></Chip>{stockChip(left(it.id))}</span>
                      </Button>
                    ))}
                  </div>
                ) : (
                  <div className="p-3">
                    <Field label={L("ضيف قطعة", "Add a piece")} htmlFor="sd-item-btn">
                      <ItemPicker id="sd-item" name="sd-item" value="" items={pickable} stock={stock} mode={buy || rsv || shipping ? "buy" : "sell"} extra={onDraft} disabled={full} onChange={addItem} />
                    </Field>
                  </div>
                )
              )}
              {full && !linesLocked && <div className="meta px-3 py-2">{L(`وصلت لآخر عدد سطور (${LINES_MAX}).`, `The lines limit (${LINES_MAX}) is reached.`)}</div>}
              {errs.lines && <div className="px-3 py-2">{errLine(errs.lines)}</div>}
              {lines.length === 0 ? (
                stepBranch && <div className="meta px-3 py-3">{linesLocked ? L("مفيش قطع.", "No pieces.") : L("لسه مفيش قطع: دوس على قطعة من فوق تتضاف هنا.", "No pieces yet: press a piece above to add it here.")}</div>
              ) : lines.map((l, i) => {
                const it = rowItem(l.itemId), ql = quoteLine(l.itemId), msg = lineMsg[String(i)] || errs[`line${i}Item`] || errs[`line${i}Count`];
                const n = left(l.itemId);
                return (
                  <div key={`${l.itemId}-${i}`} data-line={i} className={`one-line px-3 py-2${leaving === i ? " leaving" : ""}`}>
                    <div className="grid min-w-0 gap-1">
                      <b className={`font-semibold ${msg ? "text-danger" : "text-label"}`}>{it.name}</b>
                      <span className="flex flex-wrap items-center gap-1.5">
                        <Chip><span dir="ltr">{it.karat}K</span></Chip>
                        {ql && <Chip><span dir="ltr">{milligramsText(ql.weightMg)} g</span></Chip>}
                        {ql && <Chip>{buy ? L("كاش باك", "Cashback") : L("مصنعية", "Making")} <span dir="ltr">{piastresText(ql.feePerGram)}</span> / {L("جم", "g")}</Chip>}
                        {stockChip(n)}
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-1 rounded-full bg-fill p-0.5" role="group" aria-label={L("العدد", "Count")}>
                      <Button size="sm" iconOnly label={L("أقل", "Fewer")} icon={<Icons.Minus aria-hidden />} disabled={linesLocked || countOf(l) <= 1} onClick={() => step(i, -1)} />
                      <Input id={`line${i}Count`} inputMode="numeric" dir="ltr" maxLength={3} value={l.count} disabled={linesLocked} aria-label={L("العدد", "Count")} aria-invalid={!!errs[`line${i}Count`]}
                        className="!min-h-7 !w-11 !px-1 text-center tabular-nums !min-h-7 h-7" onChange={(e) => { touch(); const v = e.target.value; setLines((ls) => ls.map((x, j) => (j === i ? { ...x, count: v } : x))); }} />
                      <Button size="sm" iconOnly label={L("أكتر", "More")} icon={<Icons.Plus aria-hidden />} disabled={linesLocked || countOf(l) >= 999} onClick={() => step(i, 1)} />
                    </div>
                    <b className="one-line-price text-end font-semibold tabular-nums" dir="ltr">{kept && draft?.lines?.[i] ? piastresText(draft.lines[i].linePrice) : ql ? piastresText(ql.pricePiastres) : "—"}</b>
                    {!linesLocked && <Button size="sm" variant="quiet" iconOnly label={L(`شيل ${it.name}`, `Remove ${it.name}`)} icon={<Icons.Trash2 aria-hidden />} onClick={() => dropLine(i)} />}
                    {msg && <div className="col-span-full">{errLine(msg)}</div>}
                  </div>
                );
              })}
            </Group>
          </div>

          {showMore && (
            <>
              <Group title={L("الزبون", "Customer")}>
                <div className="flex flex-wrap items-start gap-3 p-3">
                  <TextBox name="customerPhone" kind="phone" label={`${L("الموبايل", "Phone")} *`} value={cust.customerPhone} ltr maxLength={PHONE_LENGTH} disabled={locked} error={errs.customerPhone}
                    help={L("11 رقم يبدأ بـ 010 أو 011 أو 012 أو 015", "11 digits starting 010, 011, 012 or 015")} onChange={(v) => { touch(); setCust({ ...cust, customerPhone: v }); setErrs({ ...errs, customerPhone: "" }); }} />
                  <TextBox name="customerName" label={`${L("الاسم", "Name")} *`} value={cust.customerName} disabled={locked} error={errs.customerName}
                    onChange={(v) => { touch(); setCust({ ...cust, customerName: v }); setErrs({ ...errs, customerName: "" }); }} />
                  {/* A National ID or a passport / residence number, at least one (owner, 2026-12-02). */}
                  <TextBox name="nationalId" label={L("الرقم القومي", "National ID")} value={cust.nationalId} ltr maxLength={14} disabled={locked} error={clash.nationalId || errs.nationalId}
                    help={nationalIdHelp(tr)} onChange={(v) => { touch(); setCust({ ...cust, nationalId: v }); setErrs({ ...errs, nationalId: "", passportNumber: "" }); }} />
                  <TextBox name="passportNumber" label={L("جواز السفر أو الإقامة", "Passport or residence no.")} value={cust.passportNumber} ltr maxLength={24} disabled={locked} error={clash.passportNumber || errs.passportNumber}
                    help={passportHelp(tr)} onChange={(v) => { touch(); setCust({ ...cust, passportNumber: v }); setErrs({ ...errs, nationalId: "", passportNumber: "" }); }} />
                  <div className="w-full" data-k="note">
                    <Field label={L("ملاحظة (بتتضاف لرسالة الواتساب)", "Note (added to the WhatsApp message)")} htmlFor="sd-note" error={errs.note || undefined}>
                      <TextArea id="sd-note" value={waNote} maxLength={1000} disabled={locked} onChange={(e) => { touch(); setWaNote(e.target.value); setErrs({ ...errs, note: "" }); }} />
                    </Field>
                  </div>
                  {/* Another receiver (owner, 2026-12-06): the same switch an invoice and a reservation have; Complete and Confirm carry it on. */}
                  <div className="w-full"><HmReceiverFields value={receiver} onChange={(v) => { touch(); setReceiver(v); setReceiverErr({}); }} errors={receiverErr} disabled={locked || saving} /></div>
                  {/* In the accountant step the bottom save is gone (owner, 2026-12-13): the customer's own changes are saved here. */}
                  {acct && dirty && !locked && <div className="w-full"><Button variant="primary" id="sd-save-customer" pending={saving} onClick={() => void save()}>{L("احفظ تعديلات العميل", "Save the customer changes")}</Button></div>}
                  {shipping && (
                    <div className="w-56 max-w-full" data-k="deliveryGovernorate" data-err={errs.deliveryGovernorate ? "" : undefined}>
                      <Field label={`${L("المحافظة", "Governorate")} *`} htmlFor="deliveryGovernorate-btn" error={errs.deliveryGovernorate}
                        hint={delivery.failed ? L("مقدرناش نقرا أسعار التوصيل.", "Could not read the delivery prices.")
                          : delivery.loaded && !govOptions.length ? L("مفيش محافظة ليها سعر. ضيفها من صفحة أسعار التوصيل.", "No governorate has a price yet. Add it on the Delivery charges page.")
                          : L("سعر التوصيل بيتضاف على الإجمالي.", "The delivery price is added to the total.")}>
                        <Select id="deliveryGovernorate-btn" options={govOptions} value={governorate} invalid={!!errs.deliveryGovernorate} disabled={locked || saving || moneyLocked} placeholder={sg(tr, "choose")}
                          onChange={(v) => { touch(); setGovernorate(v); setErrs(({ deliveryGovernorate: _gone, ...rest }) => rest); }} />
                      </Field>
                    </div>
                  )}
                </div>
              </Group>

              <Group title={rsv ? L("الدفع", "Payment") : L("الدفع المتوقع", "Planned payment")}>
                <div className="grid gap-3 p-3">
                  {acct && <div id="sd-acct-money"><Banner tone="info" icon={<Icons.Info aria-hidden />}>{L("الدفع اتأكد من المبيعات وبقى للقراءة بس. لو السعر اتغير هتختار من نافذة «كمّل الفاتورة».", "The payment was confirmed by sales and is read-only. If the price changed, you choose in the «Complete the invoice» window.")}</Banner></div>}
                  {moneyLocked && !acct && <div id="sd-money-locked"><Banner tone="info" icon={<Icons.Info aria-hidden />}>{L("القطع والدفع والخصم اتقفلوا بعد الحفظ. دوس «تأكيد الدفع» عشان تكمّل.", "The pieces, payment and discount are fixed after the save. Press “Payment confirmation” to continue.")}</Banner></div>}
                  {priceChanged && !acct && <div id="sd-price-changed"><Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />} live>{L(`السعر اتغير: العميل لازم يدفع ${piastresText(latestTotal!)} (السعر الحالي) بالظبط.`, `The price changed: the customer must pay exactly ${piastresText(latestTotal!)} (current price).`)}</Banner></div>}
                  {!priceChanged && !acct && latestTotal !== undefined && <p className="meta" id="sd-pay-exact">{L(`المدفوع لازم يساوي ${piastresText(latestTotal)} بالظبط.`, `The payment must be exactly ${piastresText(latestTotal)}.`)}</p>}
                  <HmPayRows tr={tr} cash={cash} onCash={(v) => { if (takesPayment) setGeneral(""); else touch(); setCash(v); setErrs(withoutPayErrors); }} banks={banks} onBanks={(r) => { if (takesPayment) setGeneral(""); else touch(); setBanks(r as DeskBank[]); setErrs(withoutPayErrors); }}
                    accounts={accountOptions(accounts)} methods={bankMethodChoices(operation)} methodLabel={(m) => d(`desk.pay.${m}`)} blank={() => blankDeskBank(operation)}
                    total={quote || kept ? total : undefined} paid={against.planned} errors={errs} disabled={locked || moneyLocked || acct}
                    noCash={noCashPay(me) && cash.trim() === ""} repeat={!buy} />{/* the call center takes no cash (owner, 2026-12-03); a cash amount already saved stays shown, to be cleared */}
                  {rsv && receivedInto}
                  {rsv && errLine(completeMsg)}
                  {!newSelling && !moneyLocked && !acct && against.over && (overBy <= overAllowed
                    ? <p className="meta" id="over-ok">{L(`المدفوع أكتر من الإجمالي بـ ${piastresText(overBy)}: جوه المسموح لو العميل دفع أكتر (${piastresText(overAllowed)})، فالمحل بياخده.`, `Paid ${piastresText(overBy)} above the total: within the "customer paid more" allowance (${piastresText(overAllowed)}), so the shop keeps it.`)}</p>
                    : errLine(overAllowed > 0 ? L(`المدفوع أكتر من الإجمالي بـ ${piastresText(overBy)}، والمسموح لو العميل دفع أكتر ${piastresText(overAllowed)} بس.`, `Paid ${piastresText(overBy)} above the total; the "customer paid more" allowance is only ${piastresText(overAllowed)}.`) : d("plannedOver")))}
                  {payRefusal && <Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />}>{L(`المدفوع ${piastresText(payRefusal.paid)} والإجمالي ${piastresText(payRefusal.total)}: لازم يبقوا قد بعض.`, `Paid ${piastresText(payRefusal.paid)} against a total of ${piastresText(payRefusal.total)}: they must match.`)}</Banner>}
                </div>
                {!buy && (
                  <div className="grid gap-1.5 p-3" data-k="cashDiscount" data-err={errs.cashDiscount ? "" : undefined}>
                    <label htmlFor="cashDiscount" className="text-body font-semibold text-label">{L("خصم كاش", "Cash discount")}</label>
                    {(locked || moneyLocked || acct) && draft ? (
                      <Input id="cashDiscount" disabled readOnly dir="ltr" className="!w-36 text-end tabular-nums" value={piastresText(Number(draft.totals?.discount ?? 0))} />
                    ) : !discOn ? (
                      <><Input id="cashDiscount" disabled readOnly dir="ltr" className="!w-36 text-end tabular-nums" value={piastresText(0)} /><p className="meta">{sg(tr, "cashDiscountNotAllowed")}</p></>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <Segmented label={sg(tr, "cashDiscountKind")} value={kind} onChange={(k) => { touch(); setKind(k); }}
                            options={(["amount", "percent"] as const).map((k) => ({ value: k, label: sg(tr, k === "amount" ? "discountAmount" : "discountPercent") }))} />
                          <Input id="cashDiscount" dir="ltr" inputMode="decimal" autoComplete="off" maxLength={13} placeholder="0" value={disc} aria-invalid={!!errs.cashDiscount}
                            className="!w-36 text-end tabular-nums" onChange={(e) => { touch(); setDisc(e.target.value); setErrs({ ...errs, cashDiscount: "" }); }} />
                        </div>
                        <div id="discErr">{errLine(errs.cashDiscount)}</div>
                      </>
                    )}
                  </div>
                )}
              </Group>

              {bar && <HmTotals tr={tr} bar={bar} leftTone={leftTone} />}
              {draft && ppOn && pp.data?.stage === "accountant" && <Settlement pp={pp.data} L={L} buy={buy} refund={refund} />}

              {canComplete && draft && (
                <Group title={<span id="one-done-h">{L("كمّل الفاتورة", "Complete the invoice")}</span>}>
                  {dirty && <div className="p-3"><Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />} live>{L("المسودة اتغيرت: احفظها الأول عشان الأسعار تبقى مظبوطة.", "The draft changed: save it first so the prices are current.")}</Banner></div>}
                  {(draft.lines as Row[]).map((l, i) => (
                    <ListRow key={i} label={<span>{l.itemName} <span dir="ltr">{l.karat}K</span></span>}>
                      <span className="flex items-center justify-end gap-2"><Chip tone={need(l) === l.quantity ? "malachite" : "neutral"}><span dir="ltr">{need(l)} / {l.quantity}</span>{need(l) === l.quantity && <Icons.Check aria-hidden />}</Chip>
                        {need(l) < l.quantity && <Button size="sm" variant="soft" data-first={l.itemName} pending={seeking === l.itemId} disabled={Boolean(seeking)} onClick={() => void firstAvailable(l)}>{L("أول قطعة متاحة", "First available")}</Button>}</span>
                    </ListRow>
                  ))}
                  <div className="grid gap-2 p-3">
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="w-48 max-w-full" data-err={pcErr ? "" : undefined}>
                        <Field label={L("كود القطعة", "Piece code")} htmlFor="sd-code">
                          <Input id="sd-code" dir="ltr" value={pc} disabled={adding} aria-invalid={!!pcErr} onChange={(e) => { setPc(e.target.value); setPcErr(""); }}
                            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void addCode(); } }} />
                        </Field>
                      </div>
                      <Button variant="soft" icon={<Icons.Plus aria-hidden />} pending={adding} disabled={!pc.trim()} onClick={() => void addCode()}>{L("ضيف", "Add")}</Button>
                      <Button variant="soft" icon={<Icons.Camera aria-hidden />} onClick={() => setScanning(true)}>{L("بالكاميرا", "Camera")}</Button>
                    </div>
                    {errLine(pcErr)}
                  </div>
                  {scanning && <PieceScanner label={L("القطعة", "the piece")} onClose={() => setScanning(false)} onCode={(c) => { setScanning(false); void addCode(c); }} />}
                  {scanned.map((s) => (
                    <div key={s.code} className="flex flex-wrap items-center gap-2 px-3 py-1.5">
                      <Chip tone={codeErr[s.code] ? "carnelian" : "neutral"}><span dir="ltr">{s.code}</span></Chip>
                      <span className="min-w-0 flex-1 text-secondary">{s.itemName} · {s.karat}</span>
                      <Button size="sm" variant="quiet" iconOnly label={L(`شيل ${s.code}`, `Remove ${s.code}`)} icon={<Icons.X aria-hidden />} onClick={() => { setScanned((x) => x.filter((y) => y.code !== s.code)); setCodeErr({}); setMismatch([]); }} />
                      {codeErr[s.code] && <div className="basis-full">{errLine(codeErr[s.code])}</div>}
                    </div>
                  ))}
                  {mismatch.map((m, i) => (
                    <ListRow key={`m${i}`} label={<span className="text-danger">{String(m.itemName ?? "")} · {String(m.karat ?? "")}</span>}>
                      <span className="flex justify-end"><Chip tone="carnelian"><span dir="ltr">{String(m.scanned ?? m.got ?? "")} / {String(m.quantity ?? m.needed ?? "")}</span></Chip></span>
                    </ListRow>
                  ))}
                  {(dirty || !allScanned || ppBlock) && <div className="meta px-3 py-2" id="sd-complete-why">{dirty ? L("احفظ المسودة الأول عشان تقدر تكمّل.", "Save the draft first to complete it.") : ppBlock || L("امسح كود كل القطع الأول عشان تقدر تكمّل.", "Scan every piece's code first to complete it.")}</div>}
                  {(receivedInto.some(Boolean) || completeMsg) && <div className="grid gap-2 p-3">{receivedInto}{errLine(completeMsg)}</div>}
                </Group>
              )}
              {canCompleteBuy && draft && <HmCompleteBuy key={draft.id} tr={tr} draft={draft} state={buyDone} todayTotal={kept && quote && quote.q.totalPiastres !== total ? quote.q.totalPiastres : undefined} />}
              {draft?.status === "completed" && draft.operation === "buy" && <HmBoughtPieces tr={tr} draft={draft} me={me} />}
            </>
          )}
        </div>

        <div className="one-slip" role="complementary" aria-label={L("الحساب", "The quote")}>
          {/* the price-hold timer, its own card on top (owner, 2026-11-26): the server's window once saved, none before (2026-12-10) */}
          {/* the timer stays on screen while the page scrolls (owner, 2026-12-20): the pin is sticky inside the whole-height slip column (desk-one.css) */}
          <div className="one-pin empty:hidden">
          {draft && (ppOn && !hideAccountant && pp.data?.current && pp.data.stage && !pp.data.off
            ? <HmHoldTimer stage={pp.data.stage} state={pp.data.state} windowNumber={pp.data.current.windowNumber} startsAt={pp.data.current.startsAt} endsAt={pp.data.current.endsAt} left={pp.left} locale={tr.locale} L={L}
                silver={metal === "silver"} held={metal === "silver" ? pp.data.current.price.silverSell : pp.data.current.price.sell21}
                note={pp.isError ? <Chip tone="amber">{L("مش قادر أحدّث", "Can't update")}</Chip> : pp.isFetching ? <Chip>{L("بيتحدّث…", "Updating…")}</Chip> : undefined} />
            : ppOn && pp.isError && <Banner tone="error" icon={<Icons.TriangleAlert aria-hidden />} live action={<Button size="sm" variant="soft" onClick={() => void pp.refetch()}>{L("حاول تاني", "Try again")}</Button>}>{L("مش قادر أقرا السعر المثبّت", "Could not read the held price")}</Banner>)}
          </div>
          <div id="sec-prices" aria-live="polite" hidden={fixedDraft && !listPrice}>
            <Group
              title={fixedDraft ? <Chip>{L("السعر وقت الإتمام", "Price when it was made")}</Chip> : <span className="flex flex-wrap items-center gap-1.5"><Chip tone={priceState === "live" ? "malachite" : priceState === "none" ? "amber" : "neutral"}>{statusText}</Chip>{readAt && <Chip><span dir="ltr">{readAt}</span></Chip>}</span>}
              action={fixedDraft ? undefined : <Button size="sm" variant="soft" iconOnly label={L("اقرا السعر تاني", "Read the price again")} icon={<Icons.RefreshCw aria-hidden />} onClick={readPrice} />}>
              {price === undefined && !readAt ? <div className="p-3"><Skeleton lines={4} /></div> : metal === "silver" ? (
                <>
                  <ListRow label={L("فضة · بيع", "Silver · sell")}>{value(shownPrice("sell"), side === "sell")}</ListRow>
                  <ListRow label={L("فضة · شراء", "Silver · buy")}>{value(shownPrice("buy"), side === "buy")}</ListRow>
                </>
              ) : (
                <>
                  <ListRow label={L("عيار 21 · بيع", "Karat 21 · sell")}>{value(shownPrice("sell"), side === "sell")}</ListRow>
                  <ListRow label={L("عيار 21 · شراء", "Karat 21 · buy")}>{value(shownPrice("buy"), side === "buy")}</ListRow>
                  <ListRow label={L("عيار 24 · بيع", "Karat 24 · sell")}>{value(shown24("sell"))}</ListRow>
                  <ListRow label={L("عيار 24 · شراء", "Karat 24 · buy")}>{value(shown24("buy"))}</ListRow>
                </>
              )}

              {!rsv && !locked && !moneyLocked && (mayManual || manualOpen) && (manualOpen ? (
                <div className="p-3" data-err={typedManual.invalid ? "" : undefined}>
                  <Field label={buy ? L("سعر شراء بإيدك", "Typed buy price") : L("سعر بيع بإيدك", "Typed sell price")} htmlFor="sd-manual" error={typedManual.invalid ? d("desk.manualInvalid") : undefined}>
                    <Input id="sd-manual" dir="ltr" inputMode="decimal" value={manual[side]} aria-invalid={typedManual.invalid} autoFocus={typing && manual[side] === ""} readOnly={!mayManual} className="!w-40 text-end tabular-nums"
                      onChange={(e) => { touch(); setManual({ ...manual, [side]: e.target.value }); }} onBlur={() => setTyping(false)} />
                  </Field>
                </div>
              ) : (
                <div className="flex min-h-[2.375rem] items-center gap-3 px-3 py-1.5">
                  <span className="meta min-w-0 flex-1" id="sd-sellmode">{q ? (q.manualPriceUsed ? L("محسوب بالسعر اللي كتبته", "Using the typed price") : L("محسوب بسعر القائمة", "Using the list price")) : L("سعر بإيدك", "Typed price")}
                    {q && <> · <span dir="ltr" className="tabular-nums">{piastresText(q.goldPriceUsed)}</span></>}</span>
                  <Button size="sm" variant="soft" id="sd-typeprice" icon={<Icons.Pencil aria-hidden />} onClick={() => setTyping(true)}>{L("اكتب سعر", "Type a price")}</Button>
                </div>
              ))}
            </Group>
          </div>

          <Group>
            <div className="grid gap-1 p-3" id="sd-total" aria-live="polite">
              <span className="meta">{L("الإجمالي", "Total")}</span>
              {quote ? (
                <b className="one-total text-[1.75rem] font-bold leading-tight tracking-[-0.02em] tabular-nums" dir="ltr"><RollingTotal pp={ppOn ? pp.data : undefined}>{totalText}</RollingTotal><small className="ms-1 text-meta font-medium text-tertiary">EGP</small></b>
              ) : <span className="text-secondary">{L("ضيف قطعة عشان يظهر الإجمالي", "Add a piece to see the total")}</span>}
              {q && <span className="meta">{L(`${q.units} قطعة`, `${q.units} units`)}</span>}
              {moneyLocked && draft?.agreedTotalPiastres != null && Number(draft.agreedTotalPiastres) !== total && <span className="meta" id="sd-paid-at">{L(`العميل دفع على سعر ${piastresText(Number(draft.agreedTotalPiastres))}`, `The customer paid at ${piastresText(Number(draft.agreedTotalPiastres))}`)}</span>}
            </div>
            {(quoteMsg || general) && <div className="grid gap-2 p-3" id="sd-msgs">
              {quoteMsg && <Banner tone="error" icon={<Icons.TriangleAlert aria-hidden />} live action={<Button size="sm" variant="soft" onClick={readPrice}>{L("حاول تاني", "Try again")}</Button>}>{quoteMsg}</Banner>}
              {general && <Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />} live action={!locked ? <Button size="sm" variant="soft" pending={saving} onClick={() => void save()}>{L("حاول تاني", "Try again")}</Button> : undefined}>{general}</Banner>}
            </div>}
          </Group>

          {/* kept after Complete or Confirm, as it ended (owner, 2026-12-07) */}
          {draft && (pp.data?.history?.length ?? 0) > 0 && <PriceHistory pp={pp.data} locale={tr.locale} L={L} silver={metal === "silver"} />}

          {breakdown.length > 0 && (
            <Group title={L("اتحسب إزاي", "How it is worked out")}>
              {breakdown.map(([k, v]) => <ListRow key={k} label={k}>{value(v)}</ListRow>)}
            </Group>
          )}

          <div id="sec-wa">
            <Group title={L("رسالة الواتساب", "WhatsApp message")}
              action={<CopyButton id="sd-copy" className="one-copy" text={waShown} disabled={!waShown} label={L("انسخ الرسالة", "Copy the message")}>{L("انسخ", "Copy")}</CopyButton>}>
              <div id="wa-text" dir="auto" className={`msg p-3 text-meta leading-relaxed ${waText ? "text-secondary" : "text-tertiary"}`}>
                {waShown || L("الرسالة هتظهر هنا أول ما تضيف قطعة.", "The message shows here once you add a piece.")}
              </div>
            </Group>
          </div>
        </div>
      </div>

      {sentWhy && draft && !locked && <div id="pp-sent-why"><Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />} live>{sentWhy}</Banner></div>}

      <ActionBar label={L("الإجمالي والحفظ", "Total and save")}
        summary={<span className="flex items-baseline gap-1.5"><span className="meta">{L("الإجمالي", "Total")}</span><b dir="ltr" className="text-title font-bold tabular-nums">{totalText}<small className="ms-1 text-meta font-medium text-tertiary">EGP</small></b></span>}>
        <CopyButton className="one-copy" text={waShown} disabled={!waShown} label={L("انسخ الرسالة", "Copy the message")}>{L("انسخ", "Copy")}</CopyButton>
        {draft && note?.state === "editable" && mayDeleteDraft(me, draft) && <Button variant="danger" icon={<Icons.Trash2 aria-hidden />} onClick={() => void remove()}>{L("امسح المسودة", "Delete")}</Button>}
        {draft && !locked && ppOn && pp.data?.stage === "sales" && (sending !== null
          ? <Button variant="soft" id="pp-undo" icon={<Icons.Undo2 aria-hidden />} onClick={undoSent}>{L("تراجع", "Undo")}</Button>
          : <Button variant="soft" id="pp-sent" pending={sendBusy || confirmBusy} icon={<Icons.Send aria-hidden />} onClick={draft.agreedAt ? () => void openConfirm() : customerSent} disabled={Boolean(sentWhy)} aria-describedby={sentWhy ? "pp-sent-why" : undefined}>{L("تأكيد الدفع", "Payment confirmation")}</Button>)}
        {canComplete && draft && <Button variant={completeReady ? "primary" : "soft"} id="sd-complete" aria-describedby={dirty || !allScanned || ppBlock ? "sd-complete-why" : undefined} pending={completing || confirmBusy} disabled={!allScanned || dirty || Boolean(ppBlock)} onClick={() => void startComplete()}>
          {completing ? L("بنكمّل…", "Completing…") : L("كمّل الفاتورة", "Complete")}</Button>}
        {canConfirm && <Button variant="primary" id="sd-confirm-reservation" pending={confirmation.confirming} icon={<Icons.Check aria-hidden />} onClick={() => {
          setCompleteMsg("");
          if (!ppOn) { void confirmation.run(draft!); return; }
          // a protected reservation is confirmed with the payment on the draft, as the accountant corrected it (owner, 2026-12-03)
          const money = paidInto();
          const p = paymentErrors(cash, money, "none", !buy);
          if (Object.keys(p).length) { setErrs(payErrorTexts(tr, p)); revealFirstError(); return; }
          void sayDifference().then((go) => { if (go) void confirmation.run(draft!, { ...(cashPaid(cash) > 0 ? { cash: cashPaid(cash) } : {}), bankPayments: sentBanks(money) }); });
        }}>{shipping ? L("تأكيد التوصيل", "Confirm the delivery") : L("تأكيد الحجز", "Confirm the reservation")}</Button>}
        {canCompleteBuy && <Button variant={!dirty ? "primary" : "soft"} id="sd-complete-buy" pending={buyDone.completing} icon={<Icons.Check aria-hidden />} onClick={() => void sayDifference().then((go) => { if (go) void buyDone.run(); })}>
          {buyDone.completing ? L("بنكمّل…", "Completing…") : L("كمّل الشراء", "Complete the purchase")}</Button>}
        {!locked && !acct && buttons.save && <Button variant={completeReady ? "soft" : "primary"} id="sd-save" pending={saving} onClick={() => void save()}>{saveText}</Button>}
      </ActionBar>
    </div>
  );
}
