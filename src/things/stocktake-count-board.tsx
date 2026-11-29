"use client";
// The live board of one stock count (owner, 2026-11-05: "detailed as much as possible ... so they can see it live").
// Reads GET /stock-counts/:id/live (expected / counted / remaining in pieces, grams and 24K grams; by karat, item, category)
// and GET /stock-counts/:id/pieces (counted, remaining, no longer in stock; paged, searched on the server).
// Live: every few seconds while the page is visible and online (react-query pauses the interval when the tab is hidden and
// when offline), and at once after each scan (the scan invalidates ["stock-count", id]). A closed count is frozen: no polling.
// Rendered on the Hallmark kit (inset groups, chips, big tabular numbers, like the desk's quote column).
import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { milligramsText, timeText } from "@/lib/format";
import { useT } from "@/lib/t";
import { Button, Checkbox, Chip, Group, Icons, Progress, SearchPill, Segmented, Table, Td } from "@/components/hallmark";
import { CopyButton } from "@/components/shell/copy-button";

export const LIVE_EVERY_MS = 5000;
type Tally = { pieces: number; weightMg: number; weight24Mg: number };
type Line = { expected: Tally; counted: Tally; remaining: Tally };
type ItemLine = Line & { itemId: string; itemCode: number; itemName: string; categoryId: string; categoryName: string; karat: string };
type CategoryLine = Line & { categoryId: string; categoryName: string };
type KaratLine = Line & { karat: string };
export type Live = { id: string; status: "open" | "closed"; asOf: string; progressPercent: number | null; totals: Line & { outside: Tally }; byKarat: KaratLine[]; byItem: ItemLine[]; byCategory: CategoryLine[] };
export type BoardPiece = { pieceCode: string; itemCode: number; itemName: string; categoryName: string; karat: string; weightMg: number; scannedAt: string | null; scannedByName: string | null };
type PiecesPage = { items: BoardPiece[]; page: number; pageSize: number; total: number };

const useM = () => {
  const tr = useT();
  return { ...tr, m: (k: string, v?: Record<string, string | number>) => tr.t("gold-stocktake", `stockCount.${k}`, v) };
};

export function useLive(id: string, open: boolean) {
  return useQuery({ queryKey: ["stock-count", id, "live"], queryFn: () => api(`/stock-counts/${id}/live`) as Promise<Live>, refetchInterval: open ? LIVE_EVERY_MS : false, placeholderData: keepPreviousData });
}

function Grams({ mg }: { mg: number }) {
  const { m } = useM();
  return <span dir="ltr" className="tabular-nums [unicode-bidi:isolate]">{m("grams", { w: milligramsText(mg) })}</span>;
}

const NUM = "text-end tabular-nums";
const SUB = "mb-1.5 px-3 text-[0.75rem] font-semibold text-secondary";

function Pager({ prefix, page, pages, setPage }: { prefix: string; page: number; pages: number; setPage: (n: number) => void }) {
  const { m } = useM();
  if (pages <= 1) return null;
  return (
    <div className="mt-2 flex items-center justify-between gap-2 px-1">
      <span className="meta tabular-nums">{m("pageOf", { page, pages })}</span>
      <span className="flex gap-1.5">
        <Button size="sm" variant="soft" id={`${prefix}-prev`} disabled={page <= 1} onClick={() => setPage(page - 1)}>{m("prevPage")}</Button>
        <Button size="sm" variant="soft" id={`${prefix}-next`} disabled={page >= pages} onClick={() => setPage(page + 1)}>{m("nextPage")}</Button>
      </span>
    </div>
  );
}
const CodeCell = ({ p }: { p: BoardPiece }) => <span className="inline-flex items-center gap-0.5 font-mono"><span dir="ltr">{p.pieceCode}</span><CopyButton text={p.pieceCode} size={16} /></span>;
const ItemCell = ({ p }: { p: BoardPiece }) => <><span dir="ltr" className="text-tertiary tabular-nums">{p.itemCode}</span> {p.itemName}</>;
const Wt = ({ mg }: { mg: number }) => <span dir="ltr" className="whitespace-nowrap">{milligramsText(mg)}</span>;

// ───── Summary: progress, and expected / counted / remaining in pieces, grams and 24K grams ─────
export function Summary({ live, updatedAt, paused }: { live: Live; updatedAt: number; paused: boolean }) {
  const { m, locale } = useM();
  const closed = live.status === "closed";
  const { totals } = live;
  const pct = live.progressPercent;
  const tile = (key: string, label: string, tally: Tally, tone: "" | "good" | "warn" = "") => (
    <div className="flex min-w-0 flex-col gap-0.5 px-3 py-2.5" id={`sc-sum-${key}`}>
      <span className="text-meta font-semibold text-tertiary">{label}</span>
      <strong className={`text-[1.75rem] font-bold leading-tight tracking-[-0.02em] tabular-nums ${tone === "good" ? "text-malachite" : tone === "warn" ? "text-amber" : "text-label"}`}>{tally.pieces.toLocaleString("en-US")}</strong>
      <span className="text-meta text-secondary"><Grams mg={tally.weightMg} /></span>
      {tally.weight24Mg > 0 && <small dir="ltr" className="text-meta text-tertiary tabular-nums">{m("grams24", { w: milligramsText(tally.weight24Mg) })}</small>}
    </div>
  );
  const left = totals.remaining.pieces;
  const when = m("liveUpdated", { time: `⁦${timeText(updatedAt, locale, true)}⁩` });   // isolated so "4:06 PM" keeps its order inside Arabic
  return (
    <Group title={<span id="sc-sum-title">{m("liveTitle")}</span>} action={
      <span role="status" id="sc-updated">
        {paused ? <Chip tone="amber" icon={<Icons.WifiOff aria-hidden />}>{m("livePaused")}</Chip>
          : closed ? <Chip tone="neutral" icon={<Icons.Lock aria-hidden />}>{when}</Chip>
          : <Chip tone="malachite" icon={<span className="size-1.5 rounded-full bg-current" aria-hidden />}>{when}</Chip>}
      </span>
    }>
      <section id="sc-summary" aria-labelledby="sc-sum-title">
        {pct === null ? <p className="meta px-3 py-2.5">{m("noneExpected")}</p> : (
          <div className="flex items-center gap-3 border-b border-line px-3 py-2.5">
            <div className="flex-1"><Progress value={pct} label={m("progress", { percent: pct })} /></div>
            <span className="text-body font-bold tabular-nums" id="sc-pct">{m("progress", { percent: pct })}</span>
          </div>
        )}
        <div className="grid grid-cols-3 [&>*+*]:border-s [&>*+*]:border-line">
          {tile("expected", m("actual"), totals.expected)}
          {tile("counted", m("counted"), totals.counted, "good")}
          {tile("remaining", closed ? m("missing") : m("remaining"), totals.remaining, left > 0 ? "warn" : "good")}
        </div>
        {totals.outside.pieces > 0 && <div className="border-t border-line">{tile("outside", m("outside"), totals.outside, "warn")}<p className="meta px-3 pb-2.5">{m("outsideHelp")}</p></div>}
        {!closed && pct !== null && left === 0 && <p className="flex items-center gap-1.5 border-t border-line px-3 py-2.5 font-semibold text-malachite" role="status"><Icons.Check className="size-4" aria-hidden />{m("allDone")}</p>}
      </section>
    </Group>
  );
}

// ───── Details: every piece the count expects, one row each, the unfinished first; paged and searched on the server (list=all) ─────
export function Breakdown({ id, live }: { id: string; live: Live }) {
  const { m, locale } = useM();
  const closed = live.status === "closed";
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [notDoneFirst, setNotDoneFirst] = useState(true);
  useEffect(() => { const t = setTimeout(() => { setSearch(typed.trim()); setPage(1); }, 250); return () => clearTimeout(t); }, [typed]);
  const q = useQuery({
    queryKey: ["stock-count", id, "pieces", "all", search, page, notDoneFirst],
    queryFn: () => api(`/stock-counts/${id}/pieces`, { query: { list: "all", page, remainingFirst: String(notDoneFirst), ...(search ? { search } : {}) } }) as Promise<PiecesPage>,
    refetchInterval: closed ? false : LIVE_EVERY_MS,
    placeholderData: keepPreviousData,
  });
  const data = q.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const leftLabel = closed ? m("missing") : m("remaining");
  const { totals } = live;
  return (
    <section aria-labelledby="sc-bd-title" id="sc-breakdown">
      <h3 id="sc-bd-title" className={SUB}>{m("breakdown")}</h3>
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <SearchPill id="sc-bd-search" value={typed} onChange={setTyped} placeholder={m("searchPieces")} label={m("searchPieces")} />
        <Checkbox id="sc-bd-notdone" checked={notDoneFirst} onChange={(v) => { setNotDoneFirst(v); setPage(1); }} label={m("notDoneFirst")} />
      </div>
      {/* a server-paged list whose order is the list itself (the remaining first, or by code) and the backend takes no sort */}
      <div id="sc-bd-table" aria-busy={q.isFetching}>
        <Table head={[m("pieceCode"), m("item"), m("category"), m("karat"), <span key="w" className="block text-end">{m("weight")}</span>, m("status"), m("scannedAt"), m("scannedBy")]}>
          {!data && <tr><Td colSpan={8}><span className="block h-3 w-1/2 animate-pulse rounded-full bg-fill-strong motion-reduce:animate-none" /></Td></tr>}
          {data && data.items.length === 0 && <tr><Td colSpan={8}><span className="meta">{m("noPieces")}</span></Td></tr>}
          {data?.items.map((p) => (
            <tr key={p.pieceCode}>
              <Td><CodeCell p={p} /></Td>
              <Td><ItemCell p={p} /></Td>
              <Td>{p.categoryName}</Td>
              <Td><span dir="ltr">{p.karat}</span></Td>
              <Td className={NUM}><Wt mg={p.weightMg} /></Td>
              <Td>{p.scannedAt ? <Chip tone="malachite">{m("counted")}</Chip> : <Chip tone={closed ? "carnelian" : "amber"}>{leftLabel}</Chip>}</Td>
              <Td><span dir="ltr" className="whitespace-nowrap tabular-nums">{p.scannedAt ? timeText(p.scannedAt, locale, true) : "—"}</span></Td>
              <Td>{p.scannedByName ?? "—"}</Td>
            </tr>
          ))}
          {data && data.items.length > 0 && (
            <tr className="bg-fill font-semibold">
              <Td colSpan={4}>{m("actual")}: <span className="tabular-nums">{totals.expected.pieces.toLocaleString("en-US")}</span></Td>
              <Td className={NUM}><Wt mg={totals.expected.weightMg} /></Td>
              <Td colSpan={3}>{m("counted")}: <span className="tabular-nums">{totals.counted.pieces.toLocaleString("en-US")}</span> · {leftLabel}: <span className="tabular-nums">{totals.remaining.pieces.toLocaleString("en-US")}</span></Td>
            </tr>
          )}
        </Table>
      </div>
      <Pager prefix="sc-bd" page={page} pages={pages} setPage={setPage} />
    </section>
  );
}

// ───── Piece lists: counted (newest first), remaining (by code), no longer in stock; paged and searched on the server ─────
type ListKey = "counted" | "remaining" | "outside";

export function PieceLists({ id, live }: { id: string; live: Live }) {
  const { m, locale } = useM();
  const closed = live.status === "closed";
  const [list, setList] = useState<ListKey>("counted");
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => { const t = setTimeout(() => { setSearch(typed.trim()); setPage(1); }, 250); return () => clearTimeout(t); }, [typed]);
  const q = useQuery({
    queryKey: ["stock-count", id, "pieces", list, search, page],
    queryFn: () => api(`/stock-counts/${id}/pieces`, { query: { list, page, ...(search ? { search } : {}) } }) as Promise<PiecesPage>,
    refetchInterval: closed ? false : LIVE_EVERY_MS,
    placeholderData: keepPreviousData,
  });
  const showOutside = !closed && (live.totals.outside.pieces > 0 || list === "outside");
  const tabs: [ListKey, string][] = [
    ["counted", m("listCounted", { count: live.totals.counted.pieces })],
    ["remaining", m(closed ? "listMissing" : "listRemaining", { count: live.totals.remaining.pieces })],
    ...(showOutside ? [["outside", m("listOutside", { count: live.totals.outside.pieces })] as [ListKey, string]] : []),
  ];
  const data = q.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const scanned = list !== "remaining";
  const span = scanned ? 7 : 5;
  return (
    <section aria-labelledby="sc-pl-title" id="sc-pieces">
      <h3 id="sc-pl-title" className={SUB}>{m("piecesTitle")}</h3>
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <Segmented size="sm" label={m("piecesTitle")} value={list} onChange={(k) => { setList(k); setPage(1); }} options={tabs.map(([k, label]) => ({ value: k, label: <span id={`sc-pl-${k}`}>{label}</span> }))} />
        <SearchPill id="sc-pl-search" value={typed} onChange={setTyped} placeholder={m("searchPieces")} label={m("searchPieces")} />
      </div>
      {/* a server-paged list whose order is the list itself (newest scan / by code) and the backend takes no sort */}
      <div id="sc-pl-table" aria-busy={q.isFetching}>
        <Table head={[m("pieceCode"), m("item"), m("category"), m("karat"), <span key="w" className="block text-end">{m("weight")}</span>, ...(scanned ? [m("scannedAt"), m("scannedBy")] : [])]}>
          {!data && <tr><Td colSpan={span}><span className="block h-3 w-1/2 animate-pulse rounded-full bg-fill-strong motion-reduce:animate-none" /></Td></tr>}
          {data && data.items.length === 0 && <tr><Td colSpan={span}><span className="meta">{m("noPieces")}</span></Td></tr>}
          {data?.items.map((p) => (
            <tr key={p.pieceCode}>
              <Td><CodeCell p={p} /></Td>
              <Td><ItemCell p={p} /></Td>
              <Td>{p.categoryName}</Td>
              <Td><span dir="ltr">{p.karat}</span></Td>
              <Td className={NUM}><Wt mg={p.weightMg} /></Td>
              {scanned && <><Td><span dir="ltr" className="whitespace-nowrap tabular-nums">{timeText(p.scannedAt, locale, true)}</span></Td><Td>{p.scannedByName ?? "—"}</Td></>}
            </tr>
          ))}
        </Table>
      </div>
      <Pager prefix="sc-pl" page={page} pages={pages} setPage={setPage} />
    </section>
  );
}

// ───── The last scan, big, next to the scan box ─────
export type LastScan = { at: number; code: string; kind: "ok" | "already" | "refused"; piece?: BoardPiece | null; reason?: string };

export function ScanFeedback({ last }: { last: LastScan }) {
  const { m, locale } = useM();
  const title = last.kind === "ok" ? m("scanOk") : last.kind === "already" ? m("scanAlready") : m("scanRefused");
  const p = last.piece;
  const tone = last.kind === "ok" ? "bg-malachite-b text-malachite" : last.kind === "already" ? "bg-lapis-b text-lapis" : "bg-carnelian-b text-carnelian";
  return (
    <div key={last.at} className={`flex items-start gap-3 rounded-2xl px-4 py-3 ${tone}`} id="sc-last" role="status" aria-live="polite">
      {last.kind === "ok" ? <Icons.CircleCheck className="mt-0.5 size-5 shrink-0" aria-hidden /> : <Icons.CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />}
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-meta font-semibold">{m("lastScan")} · {title}</span>
        <strong dir="ltr" className="self-start font-mono text-[1.5rem] font-bold leading-tight text-label">{last.code}</strong>
        {p && <span className="text-meta text-secondary">{p.itemName} · {p.categoryName} · <span dir="ltr">{p.karat}</span> · <Grams mg={p.weightMg} /></span>}
        {last.kind === "already" && p?.scannedAt && <span className="text-meta text-secondary">{m("scanAlreadyAt", { time: timeText(p.scannedAt, locale), name: p.scannedByName ?? "—" })}</span>}
        {last.reason && <span className="text-meta font-medium">{last.reason}</span>}
      </div>
    </div>
  );
}

// ───── What Save will record as missing, for the confirmation ─────
export function MissingPreview({ live }: { live: Live }) {
  const { m } = useM();
  const left = live.totals.remaining;
  if (left.pieces === 0) return <p id="sc-save-none">{m("saveNothingMissing")}</p>;
  const karats = live.byKarat.filter((l) => l.remaining.pieces > 0);
  const items = live.byItem.filter((l) => l.remaining.pieces > 0);
  const end = (k: string, label: string) => <span key={k} className="block text-end">{label}</span>;
  return (
    <div id="sc-save-preview" className="hallmark flex flex-col gap-3">
      <p><strong>{m("saveMissing", { count: m("scannedCount", { count: left.pieces }), w: milligramsText(left.weightMg) })}</strong></p>
      <Table head={[m("karat"), end("p", m("piecesCol")), end("g", m("gramsCol"))]}>
        {karats.map((l) => <tr key={l.karat}><Td><span dir="ltr">{l.karat}</span></Td><Td className={NUM}>{l.remaining.pieces}</Td><Td className={NUM}><Wt mg={l.remaining.weightMg} /></Td></tr>)}
      </Table>
      <Table className="max-h-64 overflow-y-auto" head={[m("item"), m("karat"), end("p", m("piecesCol")), end("g", m("gramsCol"))]}>
        {items.map((l) => <tr key={`${l.itemId}:${l.karat}`}><Td><span dir="ltr" className="text-tertiary tabular-nums">{l.itemCode}</span> {l.itemName}</Td><Td><span dir="ltr">{l.karat}</span></Td><Td className={NUM}>{l.remaining.pieces}</Td><Td className={NUM}><Wt mg={l.remaining.weightMg} /></Td></tr>)}
      </Table>
      <p className="meta">{m("saveFinal")}</p>
    </div>
  );
}
