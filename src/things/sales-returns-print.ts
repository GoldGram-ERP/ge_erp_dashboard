// The return invoice (فاتورة مرتجع, owner, 2026-12-13): GET /returns/{id}/print, drawn in a new window with a Print button, or made into a PDF file.
// Like the sales invoice it is printed in Arabic ONLY, on the shop's pre-printed A5 paper (the same top margin), whatever the language of the page.
import { api, ApiFailure } from "@/lib/api";
import { esc, piastresText } from "@/lib/format";
import { code6 } from "@/lib/code6";
import type { Tr } from "@/lib/t";
import { toast } from "@/components/engine";
import { arabicTr } from "@/lib/arabic-tr";
import { downloadPdf, pdfFileName, printFontCss, PDF_A5 } from "@/lib/pdf";
import { A5_MARGIN } from "./sales-invoices-print";

type PrintLine = { lineNumber: number; source?: "sales" | "outside"; pieceCode: string; itemName: string; karat: string; weight: number; saleNumber: number | null; refund: number };
export type ReturnKind = "sales" | "outside" | "both";
/** An invoice named by its documents: the sales return, the purchase of returned pieces, or both (one Sales desk Buy draft, one number). */
export type ReturnKey = { salesReturnId?: string | null; purchaseId?: string | null };
type PrintData = {
  kind?: ReturnKind;
  shopName: string; branchName: string; returnNumber: number; returnDate: string; returnTime: string;
  customers: { customerName: string | null; customerPhone: string | null; saleNumber: number | null }[];
  lines: PrintLine[]; pieceCount: number; totalWeight: number; total: number;
  payments: { kind: "cash" | "bank"; label: string | null; amount: number }[];
};

// One route for every invoice (owner, 2026-12-13): it takes its sales return, its purchase, or both.
const routeOf = (key: ReturnKey) => `/returns/invoices/print?${[key.salesReturnId && `salesReturnId=${key.salesReturnId}`, key.purchaseId && `purchaseId=${key.purchaseId}`].filter(Boolean).join("&")}`;
const sourceText = (source?: string) => (source === "outside" ? "من خارج" : "من مبيعاتنا");
const ltr = (x: unknown) => `<span dir="ltr">${esc(String(x))}</span>`;
const dmy = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
const gramsText = (mg: number) => `${Math.trunc(mg / 1000)}.${String(mg % 1000).padStart(3, "0")}`;

const CSS = `body{margin:0;background:#e9e4d8;font-family:system-ui,"Segoe UI",Tahoma,sans-serif;color:#1c1912}
.bar{position:sticky;top:0;display:flex;gap:10px;align-items:center;padding:8px 14px;background:#1c1912;color:#fff;font-size:13px}.bar b{margin-inline-end:auto}.bar button{padding:5px 14px;border-radius:999px;border:0;background:#c9a24b;color:#1c1912;font-weight:700;cursor:pointer}
.err{max-width:420px;margin:40px auto;padding:14px;border-radius:10px;background:#fbe9e7;color:#8a1c10}
article{width:148mm;margin:12px auto;padding:6mm 8mm;background:#fff;box-sizing:border-box;box-shadow:0 1px 6px rgba(0,0,0,.2);font-size:11px;line-height:1.5}
.phead{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #1c1912;padding-bottom:6px;margin-bottom:8px}.phead b{font-size:18px;display:block}.phead span.sub{letter-spacing:.2em;color:#8a7a4a;font-size:10px}
dl.meta{margin:0;display:grid;grid-template-columns:auto auto;gap:2px 10px}dl.meta dt{color:#6b6350}dl.meta dd{margin:0;font-weight:600}
h3{margin:10px 0 4px;font-size:12px;border-bottom:1px solid #d8d0b8;padding-bottom:2px}
table{width:100%;border-collapse:collapse}th,td{padding:3px 5px;border-bottom:1px solid #ece6d2;text-align:start}th{background:#f6f1e1;font-size:10px}td.n,th.n{text-align:end}
.sum{display:flex;justify-content:space-between;margin-top:8px;padding:6px 8px;background:#f6f1e1;font-weight:700;font-size:13px}
ul{list-style:none;margin:0;padding:0}li{display:flex;justify-content:space-between;padding:2px 0}
.foot{margin-top:12px;font-size:10px;color:#6b6350}
.logo{display:flex;justify-content:center;margin-bottom:6px}.logo img{height:22mm}
@media print{body{background:#fff}.bar{display:none}article{box-shadow:none;margin:0;width:auto;padding:0}}`;
const PDF_CSS = `body{background:#fff}article{box-shadow:none;margin:0;width:auto}`;

/** The invoice as HTML (styles included): the same drawing as the print window, without the window. For tests and for the PDF. */
export function renderReturnInvoice(d: PrintData, origin = "", options: { pdf?: boolean } = {}): string {
  const year = d.returnDate.slice(0, 4);
  // One serial for every kind (owner, 2026-12-13): RET/year/number; only a purchase of outside pieces alone keeps its own title.
  const outside = d.kind === "outside";
  const title = outside ? "فاتورة شراء قطع مرتجعة" : "فاتورة مرتجع";
  const rows = d.lines.map((l) => `<tr><td>${ltr(l.lineNumber)}</td><td>${ltr(l.pieceCode)}</td><td>${esc(l.itemName)}</td><td>${esc(l.karat)}</td><td>${ltr(gramsText(l.weight))}</td><td>${esc(sourceText(l.source))}</td><td>${l.saleNumber === null ? "" : ltr(code6(l.saleNumber))}</td><td class="n">${ltr(piastresText(l.refund))}</td></tr>`).join("");
  const buyers = d.customers.length
    ? `<h3>العميل</h3><ul>${d.customers.map((c) => `<li><span>${esc(c.customerName || "—")} · ${ltr(c.customerPhone || "—")}</span>${c.saleNumber === null ? "" : `<span>فاتورة البيع ${ltr(code6(c.saleNumber))}</span>`}</li>`).join("")}</ul>`
    : "";
  const payments = d.payments.length
    ? `<h3>طريقة رد المبلغ</h3><ul>${d.payments.map((p) => `<li><span>${esc(p.kind === "cash" ? "نقدي" : (p.label ?? "بنك"))}</span>${ltr(piastresText(p.amount))}</li>`).join("")}</ul>`
    : "";
  const body = `<article>${options.pdf ? `<div class="logo"><img src="${esc(origin)}/goldgram-logo.png" alt="GoldGram"></div>` : ""}
    <div class="phead"><div><b>${title}</b><span class="sub">${outside ? "RETURNED PIECES" : "RETURN"}</span></div>
      <dl class="meta"><dt>${outside ? "رقم الشراء" : "رقم المرتجع"}</dt><dd>${ltr(`RET/${year}/${code6(d.returnNumber)}`)}</dd><dt>التاريخ</dt><dd>${ltr(`${dmy(d.returnDate)}${d.returnTime ? " · " + d.returnTime : ""}`)}</dd><dt>الفرع</dt><dd>${esc(d.branchName)}</dd></dl></div>
    ${buyers}
    <h3>القطع المرتجعة</h3>
    <table><thead><tr><th>#</th><th>كود القطعة</th><th>الصنف</th><th>العيار</th><th>الوزن (جم)</th><th>المصدر</th><th>${outside ? "" : "فاتورة البيع"}</th><th class="n">${outside ? "المبلغ المدفوع" : "المبلغ المردود"}</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="sum"><span>الإجمالي · ${ltr(d.pieceCount)} قطعة · ${ltr(gramsText(d.totalWeight))} جم</span>${ltr(piastresText(d.total))}</div>
    ${payments}
    <p class="foot">${outside ? "تم شراء القطع الموضحة أعلاه من العميل ودفع قيمتها له. يُرجى الاحتفاظ بأصل هذا المستند." : "تم استلام القطع المرتجعة الموضحة أعلاه ورد قيمتها للعميل. يُرجى الاحتفاظ بأصل هذا المستند."}</p></article>`;
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${title} ${d.returnNumber}</title><style>${printFontCss(origin)}${CSS}${options.pdf ? PDF_CSS : ""}@page{size:A5;margin:${A5_MARGIN}}</style></head><body><main>${body}</main></body></html>`;
}

/** Opens the print window straight from the click (no pop-up blocker objects), then fills it with the return invoice and a Print button. */
export async function openReturnPrint(key: ReturnKey, pageTr: Tr): Promise<void> {
  const tr = arabicTr(pageTr);
  const { L } = tr;
  const w = window.open("", "_blank");
  if (!w) { toast(L("اسمح بالنوافذ المنبثقة للطباعة.", "Allow pop-ups to print."), { error: true }); return; }
  const write = (html: string) => { w.document.open(); w.document.write(html); w.document.close(); };
  write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>فاتورة مرتجع</title></head><body><p style="text-align:center;margin-top:40px">جارٍ التحميل…</p></body></html>`);
  try {
    const d: PrintData = await api(routeOf(key));
    const html = renderReturnInvoice(d, window.location.origin);
    const bar = `<div class="bar"><b>${esc(tr.t("common", "report.printPreview"))} · ${d.kind === "outside" ? "فاتورة شراء قطع مرتجعة" : "فاتورة مرتجع"}</b><span>A5</span><button onclick="print()">${esc(tr.t("common", "print"))}</button></div>`;
    write(html.replace("<main>", `${bar}<main>`));
  } catch (e) {
    // A refusal of the backend (not found) is the answer, said in its own words.
    write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>${CSS}</style></head><body><main><div class="err">${esc(e instanceof ApiFailure ? tr.errorText(e.error) : "حدث خطأ. حاول مرة أخرى.")}</div></main></body></html>`);
  }
}

/** The return invoice as a PDF file (A5), made in the browser from the same data and drawing. */
export async function downloadReturnPdf(key: ReturnKey, pageTr: Tr): Promise<void> {
  const tr = arabicTr(pageTr);
  try {
    const d: PrintData = await api(routeOf(key));
    await downloadPdf(renderReturnInvoice(d, window.location.origin, { pdf: true }), pdfFileName(`${d.kind === "outside" ? "returned-pieces" : "return"}-${d.returnNumber}`), PDF_A5);
  } catch (e) {
    toast(e instanceof ApiFailure ? tr.errorText(e.error) : tr.L("مقدرناش نعمل ملف PDF. حاول تاني.", "Could not make the PDF. Try again."), { error: true });
  }
}
