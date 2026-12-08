"use client";
// فواتير المبيعات: sales/invoices (sales-invoices, sales-invoices-list, sales-report, sales-by-period, unpaid-invoices, find-invoice).
// Ported from docs/nav-preview/app/things/sales-invoices.js. History first (find-invoice is its search box), three reports as views,
// "new" opens the invoice form as a page, a row opens the invoice (lines, payments, totals, print, delete).
// Decisions kept from the HTML: cash discount sent as cashDiscount {kind,value}; line limit 100; a saved invoice is edited only through the Edit button (issue #175: a user on the day it was made, an Admin any time);
// the list pages at 20 and refuses unknown params (the history strips pageSize/order before asking; sort and dir pass through, see serverSort).
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import { differenceLine } from "@/lib/price-difference";
import { hasAction } from "@/lib/actions";
import { SortedTable, Status, Td, Tr } from "@/components/ui";
import type { Column, MakeConfig, Row, ThingConfig } from "@/lib/engine-types";
import { addDays, dateTimeText, intText, latinNumber, milligramsText, monthStart, piastresText, today } from "@/lib/format";
import { useSession } from "@/stores/session";
import { Kv, Ltr, Section, ThingPage, cellNode } from "@/components/engine";
import { downloadInvoicePdf, openPrint } from "./sales-invoices-print";
import { GiftPrintBox } from "./sales-gift";
import { CustomPrintBox } from "@/components/invoice/CustomPrintBox";
import { ChangeInvoiceBranch } from "@/components/fields/ChangeInvoiceBranch";
import { SwitchPieces } from "@/components/fields/SwitchPieces";
import { SalesInvoiceForm } from "./sales-invoices-form";
import { historyLoader, readCounterList } from "./sales-invoices-list";
import { useAccess } from "./sales-access";
import { ReceiverSection } from "@/components/fields/ReceiverSection";
import { BankKvs, TotalsBar, bankNamesOf, savedBar } from "./payment-block";
import { governorateName } from "@/lib/governorates";
import { INVOICE_PAGE_KINDS, kindFilters } from "./sales-invoices-filters";

import { code6 as code6 } from "@/lib/code6";
const branchSpec = { path: "/branches", value: "id", label: "branchName", query: { pageSize: undefined } };
const userSpec = { path: "/users", value: "id", label: (r: Row) => [r.firstName, r.familyName].filter(Boolean).join(" ") || r.username, query: { pageSize: undefined } };
const bankAccountSpec = { path: "/bank-accounts", value: "id", label: (r: Row) => `${r.accountName} · ${r.bankName}`, query: { pageSize: undefined } };
const categorySpec = { path: "/categories", value: "id", label: "categoryName", query: { pageSize: undefined } };

// The invoice types that are confirmed with the Taslem button.
const TASLEM_TYPES = ["delivery", "handover", "shipping"];
/** The Cairo day an invoice was delivered; an older backend sends only the Taslem stamp. */
const deliveredDay = (r: Row): string | null => { const at = r.deliveredAt ?? r.taslemAt; return at ? dateTimeText(at).slice(0, 10) : null; };

export const makeConfig: MakeConfig = (tr): ThingConfig => {
  const { t, L } = tr;
  const m = (k: string, v?: Record<string, string>) => t("gold-sales", `salesInvoices.${k}`, v);
  const rep = (k: string) => t("common", `report.${k}`);
  const ALL = rep("all");
  const isPlainUser = useSession.getState().me?.userType === "user";

  const from = () => ({ name: "fromDate", label: m("fromDate"), type: "date" as const });
  const to = () => ({ name: "toDate", label: m("toDate"), type: "date" as const, validate: (v: any, all: Record<string, any>) => (v && all.fromDate && v < all.fromDate ? rep("toBeforeFrom") : null) });
  const branch = () => ({ name: "branchId", label: m("branch"), type: "select" as const, optionsFrom: branchSpec, placeholder: ALL });
  const bankAccount = (label: string) => ({ name: "bankAccountId", label, type: "select" as const, optionsFrom: bankAccountSpec, placeholder: ALL });
  const d = today();
  const quick: Record<string, Record<string, string>> = { today: { fromDate: d, toDate: d }, yesterday: { fromDate: addDays(d, -1), toDate: addDays(d, -1) }, last7: { fromDate: addDays(d, -6), toDate: d }, thisMonth: { fromDate: monthStart(), toDate: d } };
  const quickChips = () => [{ id: "all", label: ALL }, ...Object.keys(quick).map((id) => ({ id, label: t("gold-sales", `salesReport.quick.${id}`), query: quick[id] }))];

  // A totals row under the table: `map` gives the value of the columns that add up; the first cell names it.
  const footerOf = (cols: Column[], name: string, map: (tot: any) => Record<string, unknown>) => (_rows: Row[], answer: any) => {
    const totals = answer?.totals;
    if (!totals) return null;
    const vals = map(totals);
    return cols.map((c, i) => <Td key={c.key} num={["money", "weight", "int"].includes(c.type ?? "")}>{i === 0 ? name : vals[c.key] === undefined ? "" : cellNode({ type: c.type, key: "v" }, { v: vals[c.key] }, tr)}</Td>);
  };

  const historyCols: Column[] = [
    { key: "invoiceNumber", label: m("invoiceNumber"), render: (r) => <><Ltr>{code6(r.invoiceNumber)}</Ltr>{r.isGift && <> <span className="st" data-gift><i />{m("giftBadge")}</span></>}{r.branchChangedAt && <> <Status tone="info" data-moved>{L("اتغير فرعها", "Moved")}</Status></>}{r.deletedAt && <> <Status tone="off">{m("deletedBadge")}</Status></>}</> },
    { key: "invoiceDate", label: m("invoiceDate"), type: "date" },
    { key: "invoiceType", label: m("invoiceType"), get: (r) => m(`invoiceTypes.${r.invoiceType}`) },
    { key: "customerName", label: m("customerName") },
    { key: "customerPhone", label: m("customerPhone") },
    { key: "sellerName", label: m("seller") },
    { key: "lineCount", label: m("lineCount"), type: "int" },
    { key: "cashTotal", label: m("cashTotal"), type: "money" },
    // The day it was delivered, beside a delivered invoice (owner, 2026-12-01); the server does not sort by it.
    { key: "deliveredAt", label: tr.L("تاريخ التسليم", "Delivery date"), type: "date", sortable: false, get: (r) => deliveredDay(r) },
  ];

  const sc = (key: string, type: Column["type"], get: (r: Row) => unknown, extra: Partial<Column> = {}): Column => ({ key, label: t("gold-sales", `salesReport.columns.${key}`), type, get, ...extra });
  const salesCols: Column[] = [
    sc("branch", undefined, (r) => r.branchName), sc("invoiceNumber", undefined, (r) => code6(r.invoiceNumber)), sc("saleDate", "date", (r) => r.saleDate), sc("saleTime", undefined, (r) => r.saleTime),
    sc("employee", undefined, (r) => r.employeeName), sc("pieceCode", undefined, (r) => r.pieceCode), sc("category", undefined, (r) => r.categoryName), sc("description", undefined, (r) => r.description),
    sc("tagPrice", "money", (r) => r.tagPrice), sc("shortCode", undefined, (r) => r.shortCode), sc("karat", undefined, (r) => r.karat), sc("count", "int", (r) => r.count),
    sc("weightBefore", "weight", (r) => r.weightBeforeMg), sc("difference", "weight", (r) => r.differenceMg), sc("weightAfter", "weight", (r) => r.weightAfterMg),
    sc("customerName", undefined, (r) => r.customerName), sc("customerPhone", undefined, (r) => r.customerPhone), sc("nationalId", undefined, (r) => r.nationalId),
    sc("averagePricePerGram", "money", (r) => r.averagePricePerGram), sc("goldPricePerGram", "money", (r) => r.goldPricePerGram),
    sc("discount", "money", (r) => r.discount, { sortable: false }),             // not a sort column of the backend
    sc("totalSalePrice", "money", (r) => r.totalSalePrice),
    sc("deliveredAt", "date", (r) => deliveredDay(r), { sortable: false }),
  ];
  const pc = (key: string, type: Column["type"], get: (r: Row) => unknown): Column => ({ key, label: t("gold-sales", `salesByPeriod.columns.${key}`), type, get });
  const periodCols: Column[] = [pc("date", "date", (r) => r.date), pc("invoices", "int", (r) => r.invoices), pc("pieces", "int", (r) => r.pieces), pc("weight", "weight", (r) => r.weightMg), pc("cash", "money", (r) => r.cash), pc("bank", "money", (r) => r.bank), { ...pc("discount", "money", (r) => r.discount), sortable: false }, pc("total", "money", (r) => r.total)];
  const uc = (key: string, type: Column["type"], get: (r: Row) => unknown, extra: Partial<Column> = {}): Column => ({ key, label: t("gold-sales", `unpaidInvoices.columns.${key}`), type, get, ...extra });
  const unpaidCols: Column[] = [
    uc("branch", undefined, (r) => r.branchName), uc("date", "date", (r) => r.date), uc("invoiceNumber", undefined, (r) => code6(r.invoiceNumber)), uc("customer", undefined, (r) => r.customerName),
    uc("weight", "weight", (r) => r.weightMg), uc("invoiceTotal", "money", (r) => r.invoiceTotal), uc("totalPaid", "money", (r) => r.totalPaid), uc("paidCash", "money", (r) => r.paidCash), uc("paidBank", "money", (r) => r.paidBank),
    uc("remaining", "money", (r) => r.remaining, { render: (r) => <b>{piastresText(r.remaining)}</b> }),     // the column the report is for
  ];
  const paging = { sizes: [10, 25, 50, 100], size: 25 };

  return {
    id: "invoices",
    title: m("title"),
    unit: L("فاتورة", "invoice"),
    keys: ["gold-sales/sales-invoices", "gold-sales/sales-invoices-list", "gold-sales/sales-report", "gold-sales/sales-by-period", "gold-sales/unpaid-invoices", "gold-sales/find-invoice"],
    create: [{ form: "create", label: m("add"), keys: ["gold-sales/sales-invoices"] }],
    views: [
      {
        id: "list", label: m("listTitle"), keys: ["gold-sales/sales-invoices-list", "gold-sales/find-invoice"],
        load: historyLoader(readCounterList), rowKey: "id",
        search: { param: "search", placeholder: `${m("searchPlaceholder")} · ${t("gold-sales", "findInvoice.pieceCode")}` },
        chips: [{ id: "all", label: ALL }, { id: "moved", label: L("تم تغيير الفرع", "Branch changed"), query: { branchChanged: "true" } }, { id: "deleted", label: m("deletedOnly"), query: { deleted: "only" } }],
        // The branch filter is for an Admin and the Super admin; a User sells in their own branch.
        filters: [from(), to(), ...(isPlainUser ? [] : [branch()]), ...kindFilters(tr, INVOICE_PAGE_KINDS), { name: "employeeId", label: m("seller"), type: "select", optionsFrom: userSpec, placeholder: ALL }],
        paging: { sizeParam: null, sizes: [20], size: 20 },
        // The backend (0.1.23) sorts this list on these ids: the column keys. More than one page: the server sorts across pages; one page: the browser.
        serverSort: { on: true, columns: Object.fromEntries(["invoiceNumber", "invoiceDate", "invoiceType", "customerName", "customerPhone", "sellerName", "lineCount", "cashTotal"].map((k) => [k, k])) },
        columns: historyCols,
        rowClass: (r) => (r.deletedAt ? "deleted" : ""),
        footer: footerOf(historyCols, m("invoicesCount"), (tot) => ({ lineCount: tot.pieces, cashTotal: tot.totalPiastres })),
        answerExtra: (a) => `${m("invoicesCount")} ${intText(a?.totals?.invoices ?? 0)}`,
      },
      {
        id: "sales-report", label: t("gold-sales", "salesReport.title"), keys: ["gold-sales/sales-report"],
        endpoint: "/reports/sales-report", rowKey: "_k",
        transform: (rows) => rows.map((r) => ({ ...r, _k: `${r.invoiceId}|${r.lineNumber}` })),   // a sold piece is one line of one invoice
        runLabel: rep("run"), chips: quickChips(),
        filters: [from(), to(), branch(), ...kindFilters(tr), { name: "userId", label: t("gold-sales", "salesReport.userId"), type: "select", optionsFrom: userSpec, placeholder: ALL },
          { name: "karat", label: t("gold-sales", "salesReport.karat"), type: "select", options: ["18", "21", "24", "999"].map((k) => [k, k] as [string, string]), placeholder: ALL },
          { name: "itemType", label: t("gold-sales", "salesReport.itemType"), type: "select", options: ["gold", "other_or_silver"].map((k) => [k, t("gold-accounts", `items.itemTypes.${k}`)] as [string, string]), placeholder: ALL },
          { name: "categoryId", label: t("gold-sales", "salesReport.categoryId"), type: "select", optionsFrom: categorySpec, placeholder: ALL },
          { name: "customerName", label: t("gold-sales", "salesReport.customerName"), type: "text", maxLength: 100 },
          { name: "customerPhone", label: t("gold-sales", "salesReport.customerPhone"), type: "text", maxLength: 20, validate: (v) => (v && !/^\d{1,20}$/.test(latinNumber(v)) ? t("gold-sales", "salesReport.phoneInvalid") : null), toQuery: (v) => (v ? { customerPhone: latinNumber(v) } : {}) }],
        sort: { default: { key: "saleDate", dir: "asc" } }, paging, columns: salesCols,
        // a line opens its invoice
        onRow: (row, h) => h.open({ id: row.invoiceId, _k: row._k }),
        footer: footerOf(salesCols, rep("total"), (tot) => ({ count: tot.count, weightBefore: tot.weightBeforeMg, difference: tot.differenceMg, weightAfter: tot.weightAfterMg, discount: tot.discount, totalSalePrice: tot.totalSalePrice })),
      },
      {
        id: "by-period", label: t("gold-sales", "salesByPeriod.title"), keys: ["gold-sales/sales-by-period"],
        endpoint: "/reports/sales-by-period", rowKey: "date", runLabel: rep("run"),
        filters: [from(), to(), branch(), bankAccount(t("gold-sales", "salesByPeriod.bankAccountId"))],
        sort: { default: { key: "date", dir: "asc" } }, paging, columns: periodCols,
        // a day opens that day's list (same branch)
        onRow: (row, h) => ({ view: "list", filters: { fromDate: row.date, toDate: row.date, branchId: h.filters.branchId || undefined } }),
        footer: footerOf(periodCols, rep("total"), (tot) => ({ invoices: tot.invoices, pieces: tot.pieces, weight: tot.weightMg, cash: tot.cash, bank: tot.bank, discount: tot.discount, total: tot.total })),
      },
      {
        id: "unpaid", label: t("gold-sales", "unpaidInvoices.title"), keys: ["gold-sales/unpaid-invoices"],
        endpoint: "/reports/unpaid-invoices", rowKey: "id", runLabel: rep("run"),
        filters: [branch(), from(), to(), bankAccount(t("gold-sales", "unpaidInvoices.bankAccountId"))],
        sort: { default: { key: "date", dir: "asc" } }, paging, columns: unpaidCols,
        footer: footerOf(unpaidCols, rep("total"), (tot) => ({ weight: tot.weightMg, invoiceTotal: tot.invoiceTotal, totalPaid: tot.totalPaid, paidCash: tot.paidCash, paidBank: tot.paidBank, remaining: tot.remaining })),
      },
    ],
    forms: {
      create: { title: m("new"), display: "page", fields: [], path: () => "/sales-invoices", custom: SalesInvoiceForm },
      // The same form with the saved invoice: the number, date, branch, seller, type and price day stay.
      edit: { title: m("new"), display: "page", fields: [], path: (r) => `/sales-invoices/${r?.id}`, method: "PUT", custom: SalesInvoiceForm },
      // Switch pieces and change branch (owner, 2026-11-29).
      switchPieces: { title: L("تبديل القطع", "Switch pieces"), display: "page", fields: [], path: (r) => `/sales-invoices/${r?.id}/switch-pieces`, method: "POST", custom: SwitchPieces },
      changeBranch: { title: L("تغيير الفرع", "Change branch"), display: "page", fields: [], path: (r) => `/sales-invoices/${r?.id}/change-branch`, method: "POST", custom: ChangeInvoiceBranch },
    },
    record: {
      title: (r) => `${m("recordNo")} ${code6(r.invoiceNumber)}`,
      endpoint: (r) => `/sales-invoices/${r.id}`,        // a Super admin reads a deleted one too
      // The names behind the ids: the branch and each bank account (shown by name when the user may read them).
      enrich: async (r) => ({
        branchName: await api(`/branches/${r.branchId}`).then((b) => b.branchName).catch(() => ""),
        bankNames: await bankNamesOf(r.bankPayments),
      }),
      render: (r) => {
        const tot = r.totals;
        const dash = (v: unknown, f: (x: any) => string) => (v === null || v === undefined ? "—" : f(v));
        return <>
          {r.deletedAt && <div className="note warn">{m("deletedBadge")}</div>}
          {r.branchChange && !r.deletedAt && !r.lines?.length && <div className="note warn" role="status">{L("الفاتورة فاضية بعد تغيير الفرع. اضغط «تعديل» عشان تضيف قطع من الفرع الجديد.", "This invoice is empty after the change of branch. Press Edit to add pieces of the new branch.")}</div>}
          <Section title={m("details")}>
            <Kv k={m("invoiceNumber")}><Ltr>{code6(r.invoiceNumber)}</Ltr></Kv><Kv k={m("branch")}>{r.branchName ?? ""}</Kv>
            <Kv k={m("invoiceDate")}><Ltr>{String(r.invoiceDate).slice(0, 10)}</Ltr></Kv><Kv k={m("seller")}>{r.employeeName ?? ""}</Kv>
            <Kv k={m("invoiceType")}>{m(`invoiceTypes.${r.invoiceType}`)}</Kv>
            {r.deliveryGovernorate && <Kv k={tr.L("المحافظة", "Governorate")}>{governorateName(r.deliveryGovernorate, tr.isAr)}</Kv>}
            {r.branchChange && <>
              <Kv k={L("اتنقلت من", "Moved from")}><span id="inv-moved">{r.branchChange.fromBranchName} · <Ltr>{code6(r.branchChange.fromInvoiceNumber)}</Ltr></span></Kv>
              <Kv k={L("غيّر الفرع", "Moved by")}>{r.branchChange.changedBy} · <Ltr>{dateTimeText(r.branchChange.changedAt, tr.locale)}</Ltr></Kv>
            </>}
            {r.taslemAt && <Kv k={m("taslem")}><span id="inv-taslem">{m("taslemStamp", { name: r.taslemBy ?? "", at: dateTimeText(r.taslemAt, tr.locale) })}</span></Kv>}
            {r.isGift && <Kv k={m("gift")}><span className="st" data-gift><i />{m("giftBadge")}</span></Kv>}
            <Kv k={m("priceKarat")}><Ltr>{r.priceKarat}</Ltr></Kv><Kv k={m("priceDate")}><Ltr>{String(r.priceDate).slice(0, 10)}</Ltr></Kv><Kv k={m("goldPrice21k")}><Ltr>{piastresText(r.goldPrice21k)}</Ltr></Kv>
          </Section>
          {r.isGift && <Section title={m("giftRecipient")}>
            <Kv k={m("recipientName")}>{r.giftRecipientName ?? ""}</Kv><Kv k={m("recipientPhone")}><Ltr>{r.giftRecipientPhone ?? ""}</Ltr></Kv>
          </Section>}
          <Section title={r.isGift ? m("buyerInternal") : m("customer")}>
            <Kv k={m("customerName")}>{r.customerName ?? ""}</Kv><Kv k={m("customerPhone")}><Ltr>{r.customerPhone ?? ""}</Ltr></Kv><Kv k={m("nationalId")}><Ltr>{r.nationalId ?? ""}</Ltr></Kv>
            {r.passportNumber ? <Kv k={L("جواز السفر أو الإقامة", "Passport or residence no.")}><Ltr>{r.passportNumber}</Ltr></Kv> : null}
          </Section>
          <ReceiverSection row={r} />
          <Section title={m("pieces")} wide>
            <SortedTable tableId="invoice-lines" rows={r.lines as Row[]} rowKey={(l) => String(l.lineNumber)} cols={[
              { key: "n", label: m("lineHeading"), kind: "number", get: (l) => l.lineNumber, show: (l) => l.lineNumber },
              { key: "pc", label: m("pieceCode"), kind: "text", get: (l) => l.pieceCode, show: (l) => l.pieceCode, ltr: true },
              { key: "item", label: m("item"), kind: "text", get: (l) => l.itemName, show: (l) => l.itemName },
              { key: "karat", label: m("karat"), kind: "text", get: (l) => l.karat, show: (l) => l.karat, ltr: true },
              { key: "w", label: m("weight"), kind: "number", get: (l) => l.weight, show: (l) => milligramsText(l.weight), num: true },
              { key: "w24", label: m("weight24"), kind: "number", get: (l) => l.weight24Mg, show: (l) => dash(l.weight24Mg, milligramsText), num: true },
              { key: "p24", label: m("pricePerGram24"), kind: "number", get: (l) => l.pricePerGram24, show: (l) => dash(l.pricePerGram24, piastresText), num: true },
              { key: "gv", label: m("goldValue"), kind: "number", get: (l) => l.goldValue, show: (l) => piastresText(l.goldValue), num: true },
              { key: "mc", label: m("makingCharge"), kind: "number", get: (l) => l.makingCharge, show: (l) => piastresText(l.makingCharge), num: true },
              { key: "cd", label: m("cashDiscount"), kind: "number", get: (l) => l.cashDiscount, show: (l) => piastresText(l.cashDiscount), num: true },
              { key: "lp", label: m("linePrice"), kind: "number", get: (l) => l.linePrice, show: (l) => piastresText(l.linePrice), num: true }]} />
          </Section>
          <Section title={m("payments")}>
            {r.reservation && <><Kv k={m("reservation")}><Ltr>{code6(r.reservation.reservationNumber)}</Ltr></Kv><Kv k={m("paidAhead")}><Ltr>{piastresText(r.reservation.paid)}</Ltr></Kv></>}
            <Kv k={m("cash")}><Ltr>{piastresText(r.cash)}</Ltr></Kv>
            <BankKvs tr={tr} rows={r.bankPayments} names={r.bankNames} />
            {Number(r.cashRefund ?? 0) > 0 && <Kv k={L("اترجع للعميل كاش", "Cash given back")}><Ltr>{piastresText(r.cashRefund)}</Ltr></Kv>}
          </Section>
          <Section title={m("totals")}>
            <Kv k={m("lineCount")}><Ltr>{tot.lineCount}</Ltr></Kv><Kv k={m("totalWeight")}><Ltr>{milligramsText(tot.weight)}</Ltr></Kv>
          </Section>
          <Section title={m("amounts")} wide><TotalsBar tr={tr} bar={{ ...savedBar(tot), ...(r.invoiceType === "shipping" ? { delivery: tot.deliveryFee } : {}) }} />
            {/* Completed with a price difference (owner, 2026-12-07): the amounts are what was paid; this only says who carried the difference */}
            {differenceLine(r.absorbedPiastres, L) && <p className="help" data-difference>{differenceLine(r.absorbedPiastres, L)}</p>}</Section>
          {!r.deletedAt && (r.lines?.length ?? 0) > 1 && <CustomPrintBox key={`custom-${r.id}`} row={r} tr={tr} />}
          {!r.deletedAt && (r.lines?.length ?? 0) > 0 && <GiftPrintBox key={r.id} row={r} tr={tr} />}
        </>;
      },
      // Print: one button per layout in a new window; the gift layout has its own box above (recipient and prices), so it is not one of them.
      actions: [{ id: "taslem", label: m("taslem"), icon: "check", when: (r: Row) => !r.deletedAt && !r.taslemAt && (r.lines?.length ?? 0) > 0 && TASLEM_TYPES.includes(r.invoiceType) && hasAction(useSession.getState().me, "confirm-taslem"),   // a plain sale (بيع) is handed over at once: only a delivery or hand-over invoice (both read تسليم) has the Taslem button (owner, 2026-11-24)
          confirm: { title: m("taslemTitle"), text: m("taslemAsk") },
          run: async (r: Row, h: { close: () => void; reload: () => void; toast: (msg: string, o?: { error?: boolean }) => void }) => { await api(`/sales-invoices/${r.id}/taslem`, { method: "POST", saveKey: newSaveKey() }); h.close(); h.toast(m("taslemDone")); h.reload(); } },
        { id: "edit", label: t("common", "edit"), icon: "edit", when: (r: Row) => !!r.editable && !r.deletedAt, run: (r: Row, h: { close: () => void; openForm: (id: string, row?: Row | null) => void }) => { h.close(); h.openForm("edit", r); } },
        // Switch pieces: shown when the server says this user may now (as Edit, with pieces, not handed over, not from a reservation).
        { id: "switch", label: L("تبديل القطع", "Switch pieces"), icon: "refresh", when: (r: Row) => !!r.switchable, run: (r: Row, h: { close: () => void; openForm: (id: string, row?: Row | null) => void }) => { h.close(); h.openForm("switchPieces", r); } },
        { id: "branch", label: L("تغيير الفرع", "Change branch"), icon: "refresh", when: (r: Row) => !!r.branchMovable && hasAction(useSession.getState().me, "change-invoice-branch"), run: (r: Row, h: { close: () => void; openForm: (id: string, row?: Row | null) => void }) => { h.close(); h.openForm("changeBranch", r); } },
        // the A5 invoice only: no thermal, receipt or star print (owner, 2026-12-07). Reservation and delivery invoices take these actions too.
        { id: "print-a4", label: t("gold-sales", "prints.layouts.a4"), icon: "print", when: (r: Row) => !r.deletedAt && (r.lines?.length ?? 0) > 0, run: (r: Row) => { openPrint(r.id, "a4", tr); } },
        // Download as PDF (owner, 2026-12-02): the A5 invoice as a file.
        { id: "pdf", label: L("تحميل PDF", "Download PDF"), icon: "download", when: (r: Row) => !r.deletedAt && (r.lines?.length ?? 0) > 0, run: (r: Row) => downloadInvoicePdf(r.id, "a4", tr) }],   // awaited: the button waits while the file is made
      // Edit (issue #175) is the first action, shown when the server says this user may edit it now. Delete marks it, puts its pieces back for sale and gives back cash and bank.
      remove: { when: (r) => !r.deletedAt, path: (r) => `/sales-invoices/${r.id}`, confirm: (r) => ({ title: m("deleteTitle", { code: code6(r.invoiceNumber) }), text: m("deleteBody") }) },
    },
  };
};

export default function Page() { return <ThingPage make={makeConfig} access={useAccess()} />; }
