"use client";
// التوصيل: sales/deliveries (owner, 2026-12-13). A delivery is a reservation of kind "delivery" (the same items, pieces, payment in full and invoice),
// with the governorate and its price paid with the items, and a life after its invoice with the shipping company. The tabs:
//   1 the list · 2 without pieces · 3 ready for the invoice · 4 ready to hand over to the shipping company · 5 with the shipping company
//   6 the customer received it · 7 sent back by the shipping company · 8 the delivery invoices · 9 and 10 the two reports.
// It is the reservations page (sales-reservations.tsx) with `kind: "delivery"` on every list: the record, the forms and the pieces step are the
// reservation's own, which read the kind from the row.
import { useMemo } from "react";
import { api } from "@/lib/api";
import type { Column, CustomFormProps, MakeConfig, Row, ThingConfig, ViewConfig } from "@/lib/engine-types";
import { dateTimeText, latinNumber, piastresText } from "@/lib/format";
import { governorateName } from "@/lib/governorates";
import { canOpen } from "@/nav/tree";
import { useSession } from "@/stores/session";
import { useMe } from "@/lib/session";
import type { Tr } from "@/lib/t";
import { Kv, Ltr, Section, ThingPage, cellNode } from "@/components/engine";
import { Td } from "@/components/ui";
import { ShippingButton } from "@/components/fields/ShippingButton";
import { code6 } from "./sales-form-parts";
import { ReservationForm } from "./sales-reservation-form";
import { makeConfig as reservationsConfig } from "./sales-reservations";
import { makeConfig as invoicesConfig } from "./sales-invoices";
import { historyLoader } from "./sales-invoices-list";

export const makeConfig = (tr: Tr): ThingConfig => {
  const { t, L } = tr;
  const m = (k: string, v?: Record<string, string>) => t("gold-sales", `reservations.${k}`, v);
  const si = (k: string, v?: Record<string, string>) => t("gold-sales", `salesInvoices.${k}`, v);
  const rr = (k: string, v?: Record<string, string>) => t("gold-sales", `reservationReport.${k}`, v);
  const rep = (k: string) => t("common", `report.${k}`);
  const ALL = rep("all");
  const base = reservationsConfig(tr);
  const KIND = { kind: "delivery" };
  const branchSpec = { path: "/branches", value: "id", label: "branchName", query: { pageSize: undefined } };
  const categorySpec = { path: "/categories", value: "id", label: "categoryName", query: { pageSize: undefined } };
  const itemSpec = { path: "/items", value: "id", label: "itemName", query: { pageSize: undefined } };
  const badge = (cls: string, label: string) => <span className={`st ${cls}`}><i />{label}</span>;
  // Pieces held out of pieces asked for. An invoiced delivery sold its pieces (its holds closed when the invoice took them): all of them.
  const piecesText = (r: Row) => (r.salesInvoiceId ? `${r.piecesTotal} / ${r.piecesTotal}` : `${r.piecesHeld} / ${r.piecesTotal}`);
  const governorateOf = (r: Row) => (r.deliveryGovernorate ? governorateName(String(r.deliveryGovernorate), tr.isAr) : "");

  const dateFilters = [
    { name: "fromDate", label: si("fromDate"), type: "date" as const },
    { name: "toDate", label: si("toDate"), type: "date" as const, validate: (v: any, all: any) => (v && all.fromDate && v < all.fromDate ? rep("toBeforeFrom") : null) },
  ];
  const searchBox = { param: "search", placeholder: m("searchPlaceholder") };

  const numberColumn: Column = { key: "reservationNumber", label: L("رقم التوصيل", "Delivery number"), render: (r) => <><Ltr>{code6(r.reservationNumber)}</Ltr>{r.deletedAt ? <> {badge("off", si("deletedBadge"))}</> : null}</> };
  const head: Column[] = [
    numberColumn,
    { key: "date", label: m("date"), type: "date" },
    { key: "customerName", label: si("customerName") },
    { key: "customerPhone", label: si("customerPhone") },
    { key: "governorate", label: L("المحافظة", "Governorate"), sortable: false, render: (r) => governorateOf(r) },
  ];
  const held: Column = { key: "held", label: L("القطع المحجوزة", "Pieces held"), render: (r) => <Ltr>{piecesText(r)}</Ltr> };
  const total: Column = { key: "total", label: si("total"), type: "money", get: (r) => r.totals.total };
  const paid: Column = { key: "paid", label: m("paid"), type: "money", get: (r) => r.totals.paid };
  const invoiceColumn: Column = { key: "salesInvoiceNumber", label: m("invoicedBy"), render: (r) => <Ltr>{r.salesInvoiceNumber === null || r.salesInvoiceNumber === undefined ? "" : code6(r.salesInvoiceNumber)}</Ltr> };

  // One list of the life of a delivery: the endpoint is the reservations', the kind is fixed.
  const lifeView = (id: string, label: string, query: Record<string, string>, cols: Column[], onRow: ViewConfig["onRow"]): ViewConfig => ({
    id, label, keys: ["gold-sales/reservations-list"],
    endpoint: "/reservations", rowKey: "id", query: { ...KIND, ...query },
    search: searchBox,
    chips: [{ id: "all", label: ALL }],
    filters: dateFilters,
    paging: { sizeParam: null, sizes: [20], size: 20 },
    columns: cols,
    onRow,
  });
  const open: ViewConfig["onRow"] = (row, h) => h.open(row);

  const historyView: ViewConfig = {
    ...lifeView("list", L("سجل التوصيل", "Delivery list"), {}, [...head, held, total, paid], open),
    chips: [{ id: "all", label: ALL }, { id: "deleted", label: si("deletedOnly"), query: { deleted: "only" } }],
    rowClass: (r) => (r.deletedAt ? "deleted" : ""),
  };
  const needsPiecesView = lifeView("needs-pieces", L("توصيل بدون قطع", "Deliveries without pieces"), { needsPieces: "true", order: undefined as unknown as string }, [...head, held, total], (row, h) => h.openForm("assignPieces", row));
  const readyView = lifeView("ready-for-invoice", L("جاهزة للفاتورة", "Ready for the invoice"), { readyForInvoice: "true" }, [...head, held, total, paid], open);
  const handOverColumn = (key: string, step: "ship"): Column => ({ key, label: L("شركة الشحن", "Shipping company"), sortable: false, render: (r) => <ShippingButton row={r} tr={tr} step={step} /> });
  const readyToShipView = lifeView("ready-to-ship", L("جاهزة للتسليم لشركة الشحن", "Ready for the shipping company"), { shipping: "ready" }, [...head, invoiceColumn, total, handOverColumn("ship", "ship")], open);
  const withCompanyView = lifeView("with-company", L("مع شركة الشحن", "With the shipping company"), { shipping: "shipped" }, [...head, invoiceColumn,
    { key: "shippedAt", label: L("سُلّمت للشركة", "Handed over"), type: "datetime" },
    { key: "outcome", label: L("النتيجة", "Result"), sortable: false, render: (r) => <span className="inline-flex flex-wrap gap-1.5"><ShippingButton row={r} tr={tr} step="received" /><ShippingButton row={r} tr={tr} step="returned" /></span> }], open);
  const receivedView = lifeView("received", L("العميل استلم", "Received by the customer"), { shipping: "received" }, [...head, invoiceColumn,
    { key: "deliveredAt", label: L("تاريخ الاستلام", "Received on"), type: "datetime" }, { key: "deliveredByName", label: L("سجّله", "Recorded by") }], open);
  const returnedView = lifeView("returned", L("مرتجعة من شركة الشحن", "Sent back by the shipping company"), { shipping: "returned" }, [...head, invoiceColumn,
    { key: "returnedAt", label: L("تاريخ الرجوع", "Sent back on"), type: "datetime" }, handOverColumn("reship", "ship")], open);

  // فواتير التوصيل: the shipping invoices (GET /sales-invoices?kind=shipping), the Sales invoices list and record. The record keeps what needs no form of
  // this page (Taslem, the prints, delete); edit, switch pieces and change branch open the invoice on the Sales invoices page.
  const invoices = invoicesConfig(tr);
  const invoiceList = invoices.views[0];
  const invoiceRecord = invoices.record!;
  const invoicesView: ViewConfig = {
    ...invoiceList,
    id: "delivery-invoices", label: L("فواتير التوصيل", "Delivery invoices"), keys: ["gold-sales/sales-invoices-list"],
    load: historyLoader((query, signal) => api("/sales-invoices", { query: { ...query, kind: "shipping" }, signal }), "shipping"),
    filters: (invoiceList.filters ?? []).filter((f) => f.name !== "kind"),
    onRow: (row, h) => h.open(row),
    record: {
      ...invoiceRecord,
      actions: [
        // No «افتح في فواتير المبيعات» here (owner, 2026-12-13).
        ...(invoiceRecord.actions ?? []).filter((a) => !["edit", "switch", "branch"].includes(a.id)),
      ],
    },
  };

  // The two reports (Reserved pieces and Cancelled reservations of the deliveries): one row per delivery line.
  const footerOf = (cols: Column[], name: string, map: (tot: any) => Record<string, unknown>) => (_rows: Row[], answer: any) => {
    const totals = answer?.totals;
    if (!totals) return null;
    const vals = map(totals);
    return cols.map((c, i) => <Td key={c.key} num={["money", "weight", "int"].includes(c.type ?? "")}>{i === 0 ? name : vals[c.key] === undefined ? "" : cellNode({ key: "v", type: c.type }, { v: vals[c.key] }, tr)}</Td>);
  };
  const reportView = (id: string, keyName: string, label: string, endpoint: string, own: (c: (key: string, type: Column["type"], get: (r: Row) => unknown) => Column) => Column): ViewConfig => {
    const c = (key: string, type: Column["type"], get: (r: Row) => unknown): Column => ({ key, label: rr(`columns.${key}`), type, get });
    const cols: Column[] = [
      c("reservationNumber", undefined, (r) => code6(r.reservationNumber)), c("reservationDate", "date", (r) => r.reservationDate), c("description", undefined, (r) => r.description),
      c("karat", undefined, (r) => r.karat), c("quantity", "int", (r) => r.quantity), c("customerPhone", undefined, (r) => r.customerPhone),
      c("paidCash", "money", (r) => r.paidCash), c("paidCard", "money", (r) => r.paidCard), c("totalPaid", "money", (r) => r.totalPaid),
      c("customerName", undefined, (r) => r.customerName), c("linePrice", "money", (r) => r.linePrice), own(c),
    ];
    return {
      id, label, keys: [`gold-sales/${keyName}`],
      endpoint, rowKey: "_k", query: { ...KIND },
      transform: (rows) => rows.map((r) => ({ ...r, _k: `${r.reservationId}|${r.lineNumber}` })),
      runLabel: rep("run"),
      filters: [
        { name: "branchId", label: rr("branchId"), type: "select", optionsFrom: branchSpec, placeholder: ALL },
        { name: "karat", label: rr("karat"), type: "select", options: ["18", "21", "24", "999"].map((k) => [k, k]), placeholder: ALL },
        { name: "itemType", label: rr("itemType"), type: "select", options: ["gold", "other_or_silver"].map((k) => [k, t("gold-accounts", `items.itemTypes.${k}`)]), placeholder: ALL },
        { name: "itemId", label: rr("itemId"), type: "select", picker: "item", optionsFrom: itemSpec, placeholder: ALL },
        { name: "categoryId", label: rr("categoryId"), type: "select", optionsFrom: categorySpec, placeholder: ALL },
        { name: "customerName", label: rr("customerName"), type: "text", maxLength: 100 },
        { name: "customerPhone", label: rr("customerPhone"), type: "text", maxLength: 20, validate: (v) => (v && !/^\d{1,20}$/.test(latinNumber(v)) ? rr("phoneInvalid") : null), toQuery: (v) => (v ? { customerPhone: latinNumber(v) } : {}) },
        { name: "fromDate", label: rr("fromDate"), type: "date" },
        { name: "toDate", label: rr("toDate"), type: "date", validate: (v: any, all: any) => (v && all.fromDate && v < all.fromDate ? rep("toBeforeFrom") : null) },
      ],
      sort: { default: { key: "reservationDate", dir: "asc" } },
      paging: { sizes: [10, 25, 50, 100], size: 25 },
      columns: cols,
      onRow: (row, h) => h.open({ id: row.reservationId }),     // a line opens its delivery
      footer: footerOf(cols, rep("total"), (tot) => ({ quantity: tot.quantity, paidCash: tot.paidCash, paidCard: tot.paidCard, totalPaid: tot.totalPaid, linePrice: tot.linePrice })),
    };
  };

  const baseRecord = base.record!;
  const shippingNote = (r: Row) => {
    if (r.shippingStatus === "shipped") return <div className="note">{L("مع شركة الشحن", "With the shipping company")} · <Ltr>{dateTimeText(r.shippedAt)}</Ltr></div>;
    if (r.shippingStatus === "returned") return <div className="note warn">{L("رجّعتها شركة الشحن", "Sent back by the shipping company")} · <Ltr>{dateTimeText(r.returnedAt)}</Ltr></div>;
    return null;
  };

  return {
    ...base,
    id: "deliveries",
    title: L("التوصيل", "Deliveries"),
    unit: L("توصيل", "delivery"),
    keys: ["gold-sales/reservations", "gold-sales/reservations-list", "gold-sales/reserved-pieces", "gold-sales/cancelled-reservations", "gold-sales/sales-invoices-list"],
    create: [{ form: "create", label: L("إضافة توصيل", "Add a delivery"), keys: ["gold-sales/reservations"] }],
    views: [
      historyView,
      needsPiecesView,
      readyView,
      readyToShipView,
      withCompanyView,
      receivedView,
      returnedView,
      invoicesView,
      reportView("reserved-pieces", "reserved-pieces", L("تقرير القطع المحجوزة للتوصيل", "Reserved pieces for delivery"), "/reports/reserved-pieces", (c) => c("daysReserved", "int", (r) => r.daysReserved)),
      reportView("cancelled-reservations", "cancelled-reservations", L("تقرير قطع التوصيل الملغية", "Cancelled delivery pieces"), "/reports/cancelled-reservations", (c) => c("cancelledDate", "date", (r) => r.cancelledDate)),
    ],
    record: {
      ...baseRecord,
      title: (r) => `${L("توصيل رقم", "Delivery no.")} ${r.reservationNumber === undefined ? "" : code6(r.reservationNumber)}`,
      render: (r, ctx) => (
        <>
          {shippingNote(r)}
          <Section title={L("التوصيل", "Delivery")}>
            <Kv k={L("المحافظة", "Governorate")}>{governorateOf(r)}</Kv>
            <Kv k={L("سعر التوصيل", "Delivery price")}><Ltr>{piastresText(r.totals?.deliveryFee ?? 0)}</Ltr></Kv>
          </Section>
          {baseRecord.render!(r, ctx)}
        </>
      ),
      // «إضافة القطع» goes once every piece is added (owner, 2026-12-13): the delivery then waits for its invoice.
      actions: (baseRecord.actions ?? []).map((a) => (a.id === "assignPieces" ? { ...a, when: (r: Row) => !r.piecesComplete && (a.when ? a.when(r) : true) } : a)),
      remove: baseRecord.remove && { ...baseRecord.remove, confirm: (r) => ({ title: L(`إلغاء التوصيل رقم ${code6(r.reservationNumber)}`, `Cancel delivery number ${code6(r.reservationNumber)}`), text: L("هيتلغي التوصيل والفلوس اللي اندفعت هترجع، والقطع المحجوزة هترجع المخزون.", "The delivery is cancelled, the money paid goes back out and its held pieces return to stock.") }) },
    },
    forms: {
      create: { ...base.forms!.create, title: L("توصيل جديد", "New delivery"), custom: (p: CustomFormProps) => <ReservationForm {...p} docKind="delivery" /> },
      edit: { ...base.forms!.edit, title: L("تعديل التوصيل", "Edit the delivery") },
      assignPieces: { ...base.forms!.assignPieces, title: L("إضافة قطع إلى التوصيل", "Add pieces to the delivery") },
    },
  };
};

export default function Page() {
  const { data: me } = useMe();
  const access = { canOpen: (keys?: string[]) => !keys || canOpen(me, keys), isSuper: me?.userType === "super_admin" };
  const make = useMemo<MakeConfig>(() => (tr) => makeConfig(tr), []);
  return <ThingPage make={make} access={access} />;
}
