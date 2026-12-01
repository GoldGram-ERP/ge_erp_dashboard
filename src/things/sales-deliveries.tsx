"use client";
// فواتير التوصيل: sales/deliveries (owner, 2026-12-01): the shipping invoices, on their own page under Reservations. The same invoices as
// Sales invoices (sales-invoices.tsx): one list that is always `kind=shipping`, the same record (Taslem, edit, print, delete) and the same
// invoice form with its type fixed to توصيل. Seen by whoever may see the invoices list; adding needs the Sales invoices screen.
import { api } from "@/lib/api";
import type { MakeConfig, ThingConfig } from "@/lib/engine-types";
import { ThingPage } from "@/components/engine";
import { ShippingInvoiceForm } from "@/components/fields/ShippingInvoiceForm";
import { useAccess } from "./sales-access";
import { makeConfig as invoicesConfig } from "./sales-invoices";
import { deliveredFilter } from "./sales-invoices-filters";
import { historyLoader } from "./sales-invoices-list";

export const makeConfig: MakeConfig = (tr): ThingConfig => {
  const { L } = tr;
  const invoices = invoicesConfig(tr);
  const list = invoices.views[0];
  return {
    ...invoices,
    id: "deliveries",
    title: L("فواتير التوصيل", "Delivery invoices"),
    keys: ["gold-sales/sales-invoices", "gold-sales/sales-invoices-list"],
    create: [{ form: "create", label: L("إضافة فاتورة توصيل", "Add a delivery invoice"), keys: ["gold-sales/sales-invoices"] }],
    views: [{
      ...list,
      keys: ["gold-sales/sales-invoices-list"],
      load: historyLoader((query, signal) => api("/sales-invoices", { query: { ...query, kind: "shipping" }, signal }), "shipping"),
      // One kind only, so no type filter, and every row has a delivery to ask about.
      filters: [...(list.filters ?? []).filter((f) => f.name !== "kind" && f.name !== "delivered"), deliveredFilter(tr)],
    }],
    forms: { ...invoices.forms, create: { ...invoices.forms!.create, title: L("فاتورة توصيل جديدة", "New delivery invoice"), custom: ShippingInvoiceForm } },
  };
};

export default function Page() { return <ThingPage make={makeConfig} access={useAccess()} />; }
