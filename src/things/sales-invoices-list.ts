// How the invoice lists load (Sales invoices and Delivery invoices). A number (1-7 digits) or a phone (8+) goes to the list; a piece code
// (a letter in it, or digits the list does not know) to /find-invoice.
import { api, ApiFailure } from "@/lib/api";
import type { Row } from "@/lib/engine-types";
import { latinNumber } from "@/lib/format";
import { PIECE_CODE } from "@/lib/piece-code";

const asListItem = (inv: Row) => ({ branchChangedAt: inv.branchChange?.changedAt ?? null, id: inv.id, invoiceType: inv.invoiceType, employeeId: inv.employeeId, sellerName: inv.employeeName, invoiceNumber: inv.invoiceNumber, branchId: inv.branchId, invoiceDate: inv.invoiceDate, customerName: inv.customerName, customerPhone: inv.customerPhone, isGift: inv.isGift, lineCount: inv.totals.lineCount, cashTotal: inv.cashTotal, createdAt: inv.createdAt, deletedAt: inv.deletedAt, taslemAt: inv.taslemAt ?? null, deliveredAt: inv.deliveredAt ?? inv.taslemAt ?? null });
const nothingFound = () => ({ items: [], page: 1, pageSize: 20, total: 0, totals: { invoices: 0, pieces: 0, totalPiastres: 0 } });
/** `only`: the list holds one invoice type, so a piece sold on an invoice of another type is not shown there. */
async function findByPiece(code: string, signal?: AbortSignal, only?: string) {
  try {
    const inv = await api("/find-invoice", { query: { pieceCode: code }, signal });
    if (only && inv.invoiceType !== only) return nothingFound();
    return { items: [asListItem(inv)], page: 1, pageSize: 20, total: 1, totals: { invoices: 1, pieces: inv.totals.lineCount, totalPiastres: inv.cashTotal } };
  } catch (e) {
    if (e instanceof ApiFailure && e.status === 404) return nothingFound();
    throw e;
  }
}
type ReadList = (query: Record<string, any>, signal?: AbortSignal) => Promise<any>;
const refusesCounterOnly = (e: unknown) => e instanceof ApiFailure && e.status === 400 && Array.isArray(e.error.fields) && e.error.fields.some((f: any) => f?.field === "counterOnly");
/** The Sales invoices list is بيع and تسليم (owner, 2026-12-01). A search finds any invoice: the home and the global search open this list with one.
 *  A backend that does not know counterOnly yet refuses it: then the list is read without it, so the page works between the two deployments. */
export const readCounterList: ReadList = async (query, signal) => {
  if (String(query.search ?? "").trim()) return api("/sales-invoices", { query, signal });
  try { return await api("/sales-invoices", { query: { ...query, counterOnly: "true" }, signal }); }
  catch (e) { if (!refusesCounterOnly(e)) throw e; return api("/sales-invoices", { query, signal }); }
};
export const historyLoader = (read: ReadList, only?: string) => async (query: Record<string, any>, { signal }: { signal?: AbortSignal }) => {
  const { pageSize: _p, order: _o, ...q } = query;          // the list takes neither: its page is fixed; sort/dir (serverSort) go on
  const s = String(q.search ?? "").trim();
  const code = PIECE_CODE.test(latinNumber(s)) ? latinNumber(s) : "";
  if (code && /[A-Za-z]/.test(code)) return findByPiece(code, signal, only);
  const list = await read(q, signal);
  return list.total === 0 && code && s ? findByPiece(code, signal, only).then((f) => (f.total ? f : list)) : list;
};
