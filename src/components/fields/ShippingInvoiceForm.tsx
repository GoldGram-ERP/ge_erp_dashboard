"use client";
// The sales invoice form of the Delivery invoices page: its type is fixed to توصيل.
import type { CustomFormProps } from "@/lib/engine-types";
import { SalesInvoiceForm } from "@/things/sales-invoices-form";

export function ShippingInvoiceForm(props: CustomFormProps) { return <SalesInvoiceForm {...props} fixedType="shipping" />; }
