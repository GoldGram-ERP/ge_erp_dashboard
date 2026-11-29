"use client";
import { ActionBar, Banner, Button, Chip, ErrorState, Group, Icons, Input, Skeleton, Table, Td } from "@/components/hallmark";
import { HmLabelsCard } from "@/components/ui/HmLabelsCard";
// Purchase coding for one invoice, as a full page (forms.code). Port of gold-purchases-coding.js.
// Each line not yet coded gets one piece per unit of its quantity. One source (owner, 2026-11-04): a piece takes the item's weight and
// workmanship per gram, typed on the Items screen only; here they are read only and nothing is typed. The piece code is the system's.
// Save codes all open lines at once (POST /purchase-coding/invoices/{id}); an inactive or incomplete item is refused (itemInactive).
// Coding closes the invoice for editing, for everyone. Deleting the last live piece of a line opens it again (backend).
// Then the labels of the pieces just made are offered, and every coded piece can be printed again or deleted.
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import type { CustomFormProps, Row } from "@/lib/engine-types";
import { dateText, milligramsText, piastresText, typedPiastres } from "@/lib/format";
import { comparePieceCodes, unitsBefore } from "@/lib/piece-code";
import { toast, useConfirm } from "@/components/engine";
import { revealFirstError } from "@/lib/submit-guard";
import { hasAction } from "@/lib/actions";
import { useSession } from "@/stores/session";
import { labelOf } from "./purchases-labels";
import { itemsById } from "./gold-purchases-invoice";
import { itemProblem } from "./purchases-rules";

import { code6 as code6 } from "@/lib/code6";

const ROWS_SHOWN = 20;   // pieces drawn per line

export function CodingForm({ row, tr }: CustomFormProps) {
  const { t } = tr;
  const m = (k: string, v?: Record<string, string | number>) => t("gold-accounts", `purchaseCoding.${k}`, v);
  const c = (k: string) => t("common", k);
  const [confirm, dialog] = useConfirm();
  const qc = useQueryClient();
  const [coding, setCoding] = useState<Row | null>(null);
  const [items, setItems] = useState<Map<string, Row>>(new Map());
  const [loadError, setLoadError] = useState("");
  const [made, setMade] = useState<Row[]>([]);
  const [shown, setShown] = useState<Row[]>([]);
  const [banner, setBanner] = useState("");
  const [busy, setBusy] = useState(false);
  const saveKey = useRef(newSaveKey());

  // The pieces of each line in code order: 74, 75, 76, 77 (the backend sends them so; this keeps the page right whatever arrives).
  const ordered = (d: Row): Row => ({ ...d, lines: (d.lines as Row[]).map((l) => ({ ...l, pieces: [...((l.pieces ?? []) as Row[])].sort((a, b) => comparePieceCodes(a.pieceCode, b.pieceCode)) })) });
  const start = (data: Row) => {
    setCoding(ordered(data));
    itemsById((data.lines as Row[]).filter((l) => !l.coded).map((l) => l.itemId)).then(setItems).catch(() => {});
  };
  const read = async () => { const d = await api(`/purchase-coding/invoices/${row!.invoiceId}`); start(d); return d; };
  useEffect(() => {
    read().catch((e) => setLoadError(e instanceof ApiFailure && e.status === 404 ? m("invoiceNotFound") : tr.errorText(e instanceof ApiFailure ? e.error : { message: "unexpected" })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const openLines = ((coding?.lines ?? []) as Row[]).filter((l) => !l.coded);
  // The code each unit will probably get: the next code, then one more for every unit, line after line (all units count, drawn or not).
  const offsets = unitsBefore(openLines.map((l) => Number(l.quantity)));
  const nextCode = useQuery({ enabled: openLines.length > 0, retry: false, queryKey: ["next-number", "piece_code"], queryFn: () => api<{ next: number }>("/document-numbers/next", { query: { documentType: "piece_code" } }) });

  if (loadError) return <ErrorState message={loadError} onRetry={() => { setLoadError(""); read().catch((e) => setLoadError(e instanceof ApiFailure && e.status === 404 ? m("invoiceNotFound") : tr.errorText(e instanceof ApiFailure ? e.error : { message: "unexpected" }))); }} />;
  if (!coding) return <div className="grid max-w-[920px] gap-4" aria-busy="true"><Skeleton lines={2} /><Skeleton lines={5} /></div>;

  async function save() {
    if (busy) return;
    setBanner("");
    setBusy(true);
    try {
      // Nothing typed: each unit is one piece, and the backend gives it the item's weight and workmanship and the next code.
      const body = { lines: openLines.map((l) => ({ lineId: l.lineId, pieces: Array.from({ length: l.quantity }, () => ({})) })) };
      const sent = new Set(body.lines.map((l) => l.lineId));
      const data = await api(`/purchase-coding/invoices/${coding!.id}`, { method: "POST", body, saveKey: saveKey.current });
      const pieces = (data.lines as Row[]).filter((l) => sent.has(l.lineId)).flatMap((l) => l.pieces as Row[]).sort((a, b) => comparePieceCodes(a.pieceCode, b.pieceCode));
      setMade(pieces); setShown([]); saveKey.current = newSaveKey(); start(data);
      qc.invalidateQueries({ queryKey: ["next-number", "piece_code"] });   // the numbers are used: the preview moves on
      qc.invalidateQueries({ queryKey: ["thing", "purchases"], refetchType: "all" });   // the lists behind this page (coding: Waiting, 0 pieces; piece list) were stale; reload() would close the page and its labels
      toast(`${tr.L("تم الحفظ", "Saved")}: ${m("labelCount", { count: pieces.length })}`);
    } catch (e) {
      setBanner(tr.errorText(e instanceof ApiFailure ? e.error : { message: "serverUnreachable" })); revealFirstError();   // itemInactive, lineCoded, pieceCodeTaken ...
      if (e instanceof ApiFailure && e.error.message === "itemInactive") itemsById(openLines.map((l) => l.itemId), true).then(setItems).catch(() => {});   // re-read the items: the refused line then says why
    } finally { setBusy(false); }
  }

  async function removePiece(p: Row) {
    if (!(await confirm({ title: m("deleteTitle", { code: p.pieceCode }), text: m("deleteBody"), ok: c("delete"), danger: true }))) return;
    try {
      await api(`/pieces/${p.id}`, { method: "DELETE" });   // pieceSold / pieceNotAvailable refuse
      toast(m("pieceDeleted"));
      await read(); setMade([]); setShown([]); qc.invalidateQueries({ queryKey: ["next-number", "piece_code"] });   // a line left with no live piece is open again
      qc.invalidateQueries({ queryKey: ["thing", "purchases"], refetchType: "all" });
    } catch (e) { toast(tr.errorText(e instanceof ApiFailure ? e.error : { message: "unexpected" }), { error: true }); }
  }

  const lines = coding.lines as Row[];
  const codedLines = lines.filter((l) => l.coded);
  const allPieces = codedLines.flatMap((l) => l.pieces as Row[]);
  const gram = m("gram");
  const mayDelete = hasAction(useSession.getState().me, "delete-records");
  // Kit render (Hallmark, like the purchase invoice): the invoice as chips, each open line as a white group with its pieces as rows
  // of read-only wells, the coded pieces as the kit table with pill actions, Save in the floating ActionBar. The logic above is unchanged.
  const well = "!h-7 !w-28 !rounded-full text-end tabular-nums";
  return (
    <div className="grid max-w-[920px] gap-4 pb-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="ink">{m("invoiceNo")} <span dir="ltr" className="tabular-nums">{code6(coding.invoiceNumber)}</span></Chip>
          <Chip><span dir="ltr">{dateText(coding.date)}</span></Chip>
          {openLines.length ? <Chip tone="amber">{tr.L(`${openLines.length} سطر مستني التكويد`, `${openLines.length} ${openLines.length === 1 ? "line" : "lines"} to code`)}</Chip> : <Chip tone="malachite" icon={<Icons.Check aria-hidden />}>{tr.L("متكوّدة كلها", "All coded")}</Chip>}
        </div>
        <Button id="cd-pieces" size="sm" variant="soft" icon={<Icons.Boxes aria-hidden />} onClick={() => window.location.assign(`/${tr.locale}/buy/purchases?view=pieces&invoiceNumber=${coding.invoiceNumber}`)}>{m("invoicePieces")}</Button>
      </div>
      {made.length > 0 && <div id="cd-made"><HmLabelsCard tr={tr} title={m("madeLabels")} labels={made.map(labelOf)} /></div>}
      {openLines.length ? (
        <>
          <div id="cd-form" className="grid gap-2">
            {banner && <div id="cd-alert"><div role="alert" data-field-error><Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />}>{banner}</Banner></div></div>}
            <p className="meta px-1">{m("toCode")} · {m("fromItem")}</p>
          </div>
          {openLines.map((open, i) => {
            const it = items.get(open.itemId);
            const problem = it && itemProblem(it);
            const label = `${code6(open.itemCode)} · ${open.itemName}`;
            const weight = it?.weight ? milligramsText(it.weight) : "";
            const making = it?.workmanshipValue ? piastresText(typedPiastres(it.workmanshipValue)) : "";
            return (
              <div data-line={i} key={open.lineId}>
                <Group title={<span className="flex flex-wrap items-center gap-2">{m("lineNumber", { number: open.lineNumber })} · <bdi dir="auto">{open.itemName}</bdi> <Chip><span dir="ltr">{code6(open.itemCode)}</span></Chip></span>}
                  action={<span className="flex items-center gap-1.5"><Chip>{m("lineQuantity", { count: open.quantity })}</Chip><Chip>{m("lineWeight")} <span dir="ltr" className="tabular-nums">{milligramsText(open.weight)} {gram}</span></Chip></span>}>
                  {problem && <div className="p-2" role="alert" data-field-error data-item-problem={i}><Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />}>{t("gold-accounts", `purchaseInvoices.${problem === "inactive" ? "itemInactive" : "itemIncomplete"}`, { item: label })}</Banner></div>}
                  <div className="hidden grid-cols-[2.5rem_1fr_1fr_1fr] gap-3 border-b border-line px-3 py-1.5 text-meta font-semibold text-tertiary sm:grid">
                    <span>#</span><span>{m("pieceCode")}</span><span>{m("weight")}</span><span>{m("makingChargePerGram")}</span>
                  </div>
                  {/* Every unit is the same piece; past ROWS_SHOWN a line (up to 100,000 units) says so in one sentence instead of drawing thousands of boxes. */}
                  {Array.from({ length: Math.min(open.quantity, ROWS_SHOWN) }, (_, j) => (
                    <div role="group" key={j} aria-label={m("pieceNumber", { number: j + 1 })} className="grid grid-cols-[2.5rem_1fr] items-center gap-x-3 gap-y-1.5 border-t border-line px-3 py-2 first:border-t-0 sm:grid-cols-[2.5rem_1fr_1fr_1fr]">
                      <span className="meta tabular-nums">{j + 1}</span>
                      <label className="flex items-center gap-2"><span className="meta sm:sr-only">{m("pieceCode")}</span>
                        <Input id={i === 0 && j === 0 ? "pc-next" : `pc-${i}-${j}`} disabled dir="ltr" readOnly className={`${well} !text-start`} value={nextCode.data ? String(nextCode.data.next + offsets[i] + j) : m("codeAuto")} /></label>
                      <label className="col-start-2 flex items-center gap-2 sm:col-start-auto"><span className="meta sm:sr-only">{m("weight")}</span>
                        <Input id={`w-${i}-${j}`} data-f="weight" dir="ltr" readOnly placeholder="—" className={well} value={weight} /></label>
                      <label className="col-start-2 flex items-center gap-2 sm:col-start-auto"><span className="meta sm:sr-only">{m("makingChargePerGram")}</span>
                        <Input id={`m-${i}-${j}`} data-f="makingChargePerGram" dir="ltr" readOnly placeholder="—" className={well} value={making} /></label>
                    </div>
                  ))}
                  {!nextCode.data && <p className="meta border-t border-line px-3 py-2">{m("codeAuto")}</p>}
                  {open.quantity > ROWS_SHOWN && <p className="meta border-t border-line px-3 py-2" data-more={i}>{nextCode.data ? m("moreUnitsTo", { count: open.quantity - ROWS_SHOWN, last: nextCode.data.next + offsets[i] + open.quantity - 1 }) : m("moreUnits", { count: open.quantity - ROWS_SHOWN })}</p>}
                </Group>
              </div>
            );
          })}
          <ActionBar label={tr.L("التكويد", "Coding")} summary={<span className="flex items-baseline gap-1.5"><span className="meta">{tr.L("قطع", "Pieces")}</span><b className="text-title font-bold tabular-nums">{openLines.reduce((n, l) => n + Number(l.quantity), 0)}</b></span>}>
            <Button variant="primary" id="cd-save" pending={busy} disabled={busy} aria-busy={busy || undefined} icon={<Icons.Check aria-hidden />} onClick={save}>{c("save")}</Button>
          </ActionBar>
        </>
      ) : <Banner tone="ok" icon={<Icons.CircleCheck aria-hidden />}>{m("allCoded")}</Banner>}
      {shown.length > 0 && <div id="cd-shown"><HmLabelsCard tr={tr} title={m("pieceLabel")} labels={shown.map(labelOf)} /></div>}
      {codedLines.length > 0 && (
        <section className="grid gap-4">
          <h3 className="px-1 text-meta font-semibold text-secondary">{m("codedLines")}</h3>
          {codedLines.map((line) => (
            <div key={line.lineId} className="grid gap-1.5"><h4 className="flex flex-wrap items-center gap-2 px-3 text-[0.75rem] font-semibold text-secondary">{m("lineNumber", { number: line.lineNumber })} · <bdi dir="auto">{line.itemName}</bdi> <Chip><span dir="ltr">{code6(line.itemCode)}</span></Chip></h4>
              <Table head={[m("pieceCode"), m("weight"), m("makingChargePerGram"), m("weight21"), m("totalWage"), <span key="a" className="sr-only">{m("actions")}</span>]}>
                {(line.pieces as Row[]).map((p) => (
                  <tr key={p.id} data-piece={p.pieceCode}>
                    <Td><Chip><span dir="ltr" className="tabular-nums">{p.pieceCode}</span></Chip></Td>
                    <Td className="tabular-nums"><span dir="ltr">{milligramsText(p.weight)}</span></Td>
                    <Td className="tabular-nums"><span dir="ltr">{p.makingChargePerGram == null ? "—" : piastresText(p.makingChargePerGram)}</span></Td>
                    <Td className="tabular-nums"><span dir="ltr">{p.weight21 == null ? "—" : milligramsText(p.weight21)}</span></Td>
                    <Td className="tabular-nums"><span dir="ltr">{p.totalWage == null ? "—" : piastresText(p.totalWage)}</span></Td>
                    <Td>
                      <span className="flex justify-end gap-1.5">
                        <Button size="sm" variant="soft" data-print-piece={p.id} aria-label={m("printPiece", { code: p.pieceCode })} icon={<Icons.Printer aria-hidden />} onClick={() => { setShown([allPieces.find((x) => x.id === p.id)!]); setMade([]); }}>{c("print")}</Button>
                        {mayDelete && <Button size="sm" variant="danger" data-del-piece={p.id} aria-label={m("deletePiece", { code: p.pieceCode })} icon={<Icons.Trash aria-hidden />} onClick={() => removePiece(p)}>{c("delete")}</Button>}
                      </span>
                    </Td>
                  </tr>))}
              </Table>
            </div>))}
        </section>
      )}
      {dialog}
    </div>
  );
}
