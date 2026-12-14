"use client";
// المرتجعات: sales/returns (returns, returns-list, find-return). Ported from docs/nav-preview/app/things/sales-returns.js.
// The list takes only search, fromDate, toDate, deleted, page (20 a page). /find-return takes pieceCode, or branchId + returnNumber.
import { api, ApiFailure } from "@/lib/api";
import type { Column, MakeConfig, Row, ThingConfig, ViewConfig } from "@/lib/engine-types";
import { latinNumber, piastresText } from "@/lib/format";
import { Kv, Ltr, Section, ThingPage } from "@/components/engine";
import { downloadReturnPdf, openReturnPrint, type ReturnKey } from "./sales-returns-print";
import { ReturnForm } from "./sales-returns-form";
import { useAccess } from "./sales-access";
import { BankKvs, bankNamesOf } from "./payment-block";
import { makeConfig as makeReturnedPieces } from "./customer-pieces";

import { code6 as code6 } from "@/lib/code6";
const branchSpec = { path: "/branches", value: "id", label: "branchName", query: { pageSize: undefined } };

const RETURNED_PIECES_KEYS = ["gold-accounts/purchase-coding"];

export const makeConfig: MakeConfig = (tr): ThingConfig => {
  const { t, L } = tr;
  const m = (k: string, v?: Record<string, string>) => t("gold-sales", `returns.${k}`, v);
  const si = (k: string) => t("gold-sales", `salesInvoices.${k}`);
  const fr = (k: string) => t("gold-sales", `findReturn.${k}`);
  const rep = (k: string) => t("common", `report.${k}`);
  const ALL = rep("all");

  // A return holds many pieces (owner, 2026-11-10): the list sends their codes, the one-return answers (record, find) send the lines.
  const codesOf = (r: Row): string[] => (r.pieceCodes ?? (r.lines ?? []).map((l: Row) => l.pieceCode)) as string[];
  const columns = (): Column[] => [
    { key: "returnNumber", label: m("returnNumber"), render: (r) => <><Ltr>{code6(r.returnNumber)}</Ltr>{r.deletedAt && <> <span className="st off"><i />{si("deletedBadge")}</span></>}</> },
    { key: "date", label: m("date"), type: "date" },
    { key: "pieceCode", label: m("pieceCode"), render: (r) => <Ltr>{codesOf(r).join("، ")}</Ltr> },
    { key: "refundTotal", label: m("refundTotal"), type: "money" },
  ];
  const history: ViewConfig = {
    id: "list", label: m("listTitle"), keys: ["gold-sales/returns-list"],
    endpoint: "/returns", rowKey: "id",
    search: { param: "search", placeholder: m("searchPlaceholder") },
    chips: [{ id: "all", label: ALL }, { id: "deleted", label: si("deletedOnly"), query: { deleted: "only" } }],
    filters: [{ name: "fromDate", label: si("fromDate"), type: "date" }, { name: "toDate", label: si("toDate"), type: "date", validate: (v, all) => (v && all.fromDate && v < all.fromDate ? rep("toBeforeFrom") : null) }],
    paging: { sizeParam: null, sizes: [20], size: 20 },
    serverSort: { on: true, columns: { date: "date", returnNumber: "returnNumber", refundTotal: "refundTotal" } },   // backend SALES_RETURN_SORT
    columns: columns(),
    rowClass: (r) => (r.deletedAt ? "deleted" : ""),
  };
  // فواتير المرتجعات (owner, 2026-12-13): every document that took pieces back, from our own sales or from outside (a purchase of returned pieces we did
  // not sell), each marked with its kind. A click opens the details of the invoice: a return of ours its record, one from outside its own details.
  // Where a piece came from (owner, 2026-12-13): next to every piece of an invoice.
  const sourceTag = (source: string) => (source === "outside"
    ? <span className="st info" data-piece-source="outside"><i />{L("من خارج", "From outside")}</span>
    : <span className="st good" data-piece-source="sales"><i />{L("من مبيعاتنا", "From our sales")}</span>);
  // The invoice a record names: a sales return alone (its record), or what the read route answers for a purchase alone or for both.
  const isRead = (r: Row) => r.kind === "outside" || r.kind === "both";
  const keyOf = (r: Row): ReturnKey => (isRead(r) ? { salesReturnId: r.salesReturnId, purchaseId: r.purchaseId } : { salesReturnId: String(r.id) });
  const invoicesView: ViewConfig = {
    ...history, id: "return-invoices", label: L("فواتير المرتجعات", "Return invoices"), endpoint: "/returns/invoices", rowKey: "id", serverSort: undefined,
    columns: [
      { key: "number", label: m("returnNumber"), render: (r) => <><Ltr>{code6(r.number)}</Ltr>{r.deletedAt && <> <span className="st off"><i />{si("deletedBadge")}</span></>}</> },
      { key: "date", label: m("date"), type: "date" },
      { key: "pieceCode", label: m("pieceCode"), render: (r) => <Ltr>{((r.pieces ?? []) as { code: string }[]).map((p) => p.code).join("، ")}</Ltr> },
      { key: "total", label: m("refundTotal"), type: "money" },
    ],
    onRow: (row, h) => h.open(row),   // a click opens the details of the invoice, whichever its kind (owner, 2026-12-13)
  };

  // Find return: one return by the piece it took back, or by branch + return number. 404 = none.
  const find: ViewConfig = {
    id: "find", label: fr("title"), keys: ["gold-sales/find-return"], rowKey: "id", runLabel: rep("run"),
    filters: [
      { name: "pieceCode", label: fr("pieceCode"), type: "text", maxLength: 20, validate: (v, all) => (v || (all.branchId && all.returnNumber) ? null : fr("needCriteria")) },
      { name: "branchId", label: si("branch"), type: "select", optionsFrom: branchSpec, placeholder: ALL },
      { name: "returnNumber", label: fr("returnNumber"), type: "number", min: 1, max: 9999999, toQuery: (v) => (v ? { returnNumber: v } : {}) },
    ],
    async load(query, { signal }) {
      const q = { pieceCode: query.pieceCode ? latinNumber(String(query.pieceCode)) : undefined, branchId: query.branchId, returnNumber: query.returnNumber };
      try { return { items: [await api("/find-return", { query: q, signal })], total: 1 }; }
      catch (e) { if (e instanceof ApiFailure && e.status === 404) return { items: [], total: 0 }; throw e; }
    },
    paging: false,
    columns: columns(),
  };

  // The third tab: a customer's piece we did not sell (the Returned pieces screen), composed whole from its own config: its list, its record sheet, its form.
  // Only people holding the screen the backend gates it under (Purchase coding) see it. Its Add button replaces the page's Add return on that tab.
  const returnedPieces = makeReturnedPieces(tr);
  const piecesView: ViewConfig = {
    ...returnedPieces.views[0], id: "returned-pieces", label: t("nav", "item.returned-pieces"), keys: RETURNED_PIECES_KEYS,
    record: returnedPieces.record,
    create: (returnedPieces.create ?? []).map((c) => ({ ...c, form: "createReturnedPiece" })),
  };

  const config: ThingConfig = {
    id: "returns",
    title: m("title"),
    unit: L("مرتجع", "return"),
    keys: ["gold-sales/returns", "gold-sales/returns-list", "gold-sales/find-return", ...RETURNED_PIECES_KEYS],
    views: [history, invoicesView, find, piecesView],
    create: [{ form: "create", label: m("add"), keys: ["gold-sales/returns"] }],
    forms: {
      create: { title: m("new"), display: "page", fields: [], path: () => "/returns", custom: ReturnForm },
      // Edit (issue #175): how the refund is paid; the piece, branch and date stay. The same form with the saved return.
      edit: { title: m("new"), display: "page", fields: [], path: (r) => `/returns/${r?.id}`, method: "PUT", custom: (p) => <ReturnForm {...p} /> },
      createReturnedPiece: returnedPieces.forms!.create,
    },
    record: {
      title: (r) => `${m("recordNo")} ${r.returnNumber === undefined ? "" : code6(r.returnNumber)}`,
      // The Edit button shows only when the server says this user may edit it now (not deleted, the day lock does not hold them).
      actions: [
        { id: "edit", label: t("common", "edit"), icon: "edit", when: (r) => !!r.editable && !r.deletedAt, run: (r, h) => { h.close(); h.openForm("edit", r); } },
        // The return invoice (owner, 2026-12-13): A5 print, and as a PDF file.
        { id: "print-return", label: L("طباعة فاتورة المرتجع", "Print the return invoice"), icon: "print", when: (r) => !r.deletedAt, run: (r) => { void openReturnPrint(keyOf(r), tr); } },
        { id: "pdf-return", label: L("تحميل PDF", "Download PDF"), icon: "download", when: (r) => !r.deletedAt, run: (r) => downloadReturnPdf(keyOf(r), tr) },
      ],
      endpoint: (r) => `/returns/${r.id}`,
      enrich: async (r) => ({
        branchName: await api(`/branches/${r.branchId}`).then((b) => b.branchName).catch(() => ""),
        bankNames: await bankNamesOf(r.bankPayments),
      }),
      render: (r) => <>
        {r.deletedAt && <div className="note warn">{si("deletedBadge")}</div>}
        <Section title={m("details")}>
          <Kv k={m("returnNumber")}><Ltr>{code6(r.returnNumber)}</Ltr></Kv><Kv k={si("branch")}>{r.branchName ?? ""}</Kv>
          <Kv k={m("date")}><Ltr>{String(r.date).slice(0, 10)}</Ltr></Kv>
        </Section>
        {/* who bought the pieces: from the sale each came from (owner, 2026-11-29); one box per sale */}
        {((r.customers ?? []) as Row[]).map((c, i, all) => (
          <Section key={String(c.salesInvoiceId ?? i)} title={all.length > 1 ? `${L("العميل", "Customer")} ${i + 1}` : L("العميل", "Customer")}>
            <Kv k={si("customerName")}>{c.customerName || "—"}</Kv>
            <Kv k={si("customerPhone")}><Ltr>{c.customerPhone || "—"}</Ltr></Kv>
            <Kv k={si("nationalId")}><Ltr>{c.nationalId || "—"}</Ltr></Kv>
            {c.invoiceNumber != null && <Kv k={L("رقم فاتورة البيع", "Sales invoice no.")}><Ltr>{code6(c.invoiceNumber)}</Ltr></Kv>}
            {/* each customer's own pieces sit under that customer, so two buyers never mix (owner, 2026-12-14) */}
            {((c.pieceCodes ?? []) as string[]).map((code) => {
              const i = codesOf(r).indexOf(code);
              return <Kv key={code} k={m("pieceCode")}><Ltr>{code}</Ltr>{r.lines?.[i] ? <> · <Ltr>{piastresText(r.lines[i].refundTotal)}</Ltr></> : null} {sourceTag("sales")}</Kv>;
            })}
          </Section>
        ))}
        <Section title={m("refund")}>
          <Kv k={m("cashRefund")}><Ltr>{piastresText(r.cashRefund)}</Ltr></Kv>
          <BankKvs tr={tr} rows={r.bankPayments} names={r.bankNames} />
          <Kv k={m("refundTotal")}><Ltr>{piastresText(r.refundTotal)}</Ltr></Kv>
        </Section>
      </>,
      // Delete undoes the return; the backend refuses with returnSaleDeleted / returnPieceNotFree (409) and the engine shows that.
      remove: { when: (r) => !r.deletedAt, path: (r) => `/returns/${r.id}`, confirm: (r) => ({ title: m("deleteTitle", { code: code6(r.returnNumber) }), text: m("deleteBody") }) },
    },
  };

  // The details of a purchase of returned pieces we did not sell (kind outside, owner 2026-12-13): the same data as its print, read from
  // /returns/outside/:id. It has no edit and no delete here; those pieces are managed on the "returned pieces" tab.
  const base = config.record!;
  const PieceKv = ({ l }: { l: Row }) => <Kv k={String(l.itemName || "")}><Ltr>{l.pieceCode}</Ltr> · <Ltr>{l.karat}</Ltr> · <Ltr>{piastresText(l.refund)}</Ltr> {sourceTag(String(l.source))}</Kv>;
  // The pieces of one customer box: a sold piece goes under the buyer of its sale, outside pieces under the only outside customer. A piece that cannot be matched is listed apart, never under the wrong customer.
  // A return invoice holds ONE customer (owner, 2026-12-14): every piece is theirs. An older invoice with several buyers is split by the sale of each piece.
  const piecesOf = (r: Row, c: Row) => ((r.lines ?? []) as Row[]).filter((l) => (((r.customers ?? []) as Row[]).length === 1 ? true : c.saleNumber != null
    ? l.source === "sales" && l.saleNumber === c.saleNumber
    : l.source === "outside" && ((r.customers ?? []) as Row[]).filter((x) => x.saleNumber == null).length === 1));
  const leftOver = (r: Row) => ((r.lines ?? []) as Row[]).filter((l) => !((r.customers ?? []) as Row[]).some((c) => piecesOf(r, c).includes(l)));
  const readDetails = (r: Row) => <>
    <Section title={m("details")}>
      <Kv k={r.kind === "outside" ? L("رقم الفاتورة", "Invoice number") : m("returnNumber")}><Ltr>{code6(r.returnNumber)}</Ltr></Kv><Kv k={si("branch")}>{r.branchName ?? ""}</Kv>
      <Kv k={m("date")}><Ltr>{String(r.returnDate).slice(0, 10)}</Ltr></Kv>
    </Section>
    {((r.customers ?? []) as Row[]).map((c, i, all) => (
      <Section key={i} title={all.length > 1 ? `${L("العميل", "Customer")} ${i + 1}` : L("العميل", "Customer")}>
        <Kv k={si("customerName")}>{c.customerName || "—"}</Kv>
        <Kv k={si("customerPhone")}><Ltr>{c.customerPhone || "—"}</Ltr></Kv>
        {c.saleNumber != null && <Kv k={L("رقم فاتورة البيع", "Sales invoice no.")}><Ltr>{code6(c.saleNumber)}</Ltr></Kv>}
        {piecesOf(r, c).map((l) => <PieceKv key={String(l.pieceCode)} l={l} />)}
      </Section>
    ))}
    {leftOver(r).length > 0 && <Section title={L("القطع", "Pieces")}>
      {leftOver(r).map((l) => <PieceKv key={String(l.pieceCode)} l={l} />)}
    </Section>}
    <Section title={m("refund")}>
      {((r.payments ?? []) as Row[]).map((p, i) => <Kv key={i} k={p.kind === "cash" ? m("cashRefund") : String(p.label ?? "")}><Ltr>{piastresText(p.amount)}</Ltr></Kv>)}
      <Kv k={m("refundTotal")}><Ltr>{piastresText(r.total)}</Ltr></Kv>
    </Section>
  </>;
  const invoiceRecord: NonNullable<ThingConfig["record"]> = {
    ...base,
    title: (r) => (isRead(r) ? `${r.kind === "outside" ? L("فاتورة شراء قطع مرتجعة رقم", "Returned pieces purchase no.") : L("فاتورة مرتجع رقم", "Return invoice no.")} ${r.returnNumber === undefined ? "" : code6(r.returnNumber)}` : base.title(r)),
    // A sales return alone opens its own record (edit and delete stay there); a purchase alone, or an invoice of both, is read from the read route.
    endpoint: (r) => (r.kind === "outside" || r.kind === "both" ? `/returns/invoices/read?${[r.salesReturnId && `salesReturnId=${r.salesReturnId}`, r.purchaseId && `purchaseId=${r.purchaseId}`].filter(Boolean).join("&")}` : `/returns/${r.id}`),
    enrich: async (r) => (isRead(r) ? {} : base.enrich!(r)),
    render: (r, ctx) => (isRead(r) ? readDetails(r) : base.render!(r, ctx)),
    actions: (base.actions ?? []).map((a) => ({ ...a, when: (r: Row) => (isRead(r) ? a.id.endsWith("-return") : (a.when ? a.when(r) : true)) })),
    remove: base.remove && { ...base.remove, when: (r) => !isRead(r) && base.remove!.when!(r) },
  };
  config.views = config.views.map((v) => (v.id === "return-invoices" ? { ...v, record: invoiceRecord } : v));
  return config;
};

export default function Page() { return <ThingPage make={makeConfig} access={useAccess()} />; }
