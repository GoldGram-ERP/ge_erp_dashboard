// The filters نوع الفاتورة and حالة التسليم of the invoice list and the sales report (owner, 2026-11-26).
import type { FilterConfig } from "@/lib/engine-types";
import type { Tr } from "@/lib/t";

// The kinds that have a delivery to ask about: a sale is handed over at once (owner, 2026-11-26).
const DELIVERY_KINDS = ["taslem", "shipping", "reservation"];
/** The kinds the Sales invoices list offers (owner, 2026-12-01): توصيل has its own page, حجز the Reservations page. The sales report offers all. */
export const INVOICE_PAGE_KINDS = ["sale", "taslem"];

/** حالة التسليم alone, for a list that is all one kind with a delivery (the Delivery invoices page). */
export const deliveredFilter = ({ t, L }: Pick<Tr, "t" | "L">): FilterConfig => ({
  name: "delivered", label: L("حالة التسليم", "Delivery status"), type: "select", placeholder: t("common", "report.all"),
  options: [["true", L("نعم", "Yes")], ["false", L("لا", "No")]],
});

/** The filters نوع الفاتورة and حالة التسليم of the invoice list and the sales report. The type is the backend's `kind`: تسليم is delivery
 *  and handover together, حجز is an invoice made from a reservation. حالة التسليم shows, and is sent, only for the kinds that have one. */
export const kindFilters = (tr: Pick<Tr, "t" | "L">, kinds?: readonly string[]): FilterConfig[] => {
  const { t, L } = tr;
  const all: [string, string][] = [["sale", t("gold-sales", "salesInvoices.invoiceTypes.sale")], ["taslem", L("تسليم", "Delivery")], ["reservation", L("حجز", "Reservation")], ["shipping", L("توصيل", "Shipping")]];
  return [
    { name: "kind", label: t("gold-sales", "salesInvoices.invoiceType"), type: "select", placeholder: t("common", "report.all"),
      options: all.filter(([value]) => !kinds || kinds.includes(value)) },
    { ...deliveredFilter(tr),
      when: (values) => DELIVERY_KINDS.includes(String(values.kind ?? "")),
      toQuery: (v, values): Record<string, string> => (v && DELIVERY_KINDS.includes(String(values.kind ?? "")) ? { delivered: String(v) } : {}) },
  ];
};
