"use client";
// The page of one stock count: details, scan box (typed / hand scanner + Enter / camera), scanned pieces, Save and close, Delete.
// Open = scan more; Save closes it for good; Delete only marks it. Ported from docs/nav-preview/app/things/stocktake-count-scan.js.
// Writes: POST /stock-counts/:id/scan, POST /stock-counts/:id/save (one key per attempt, renewed after a failure), DELETE /stock-counts/:id.
// The live board (stocktake-count-board.tsx) sits under the scan box: the last scan big, the summary, the breakdowns, the pieces.
// Refusals (alreadyCounted, pieceOutsideCount, pieceNotInBranch, inTransit, pieceNotFound, countClosed) show in the last-scan card; the typed text stays.
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import type { Row } from "@/lib/engine-types";
import { ActionBar, Banner, Button, Chip, ErrorState, Group, Icons, Input, Row as ListRow, Skeleton } from "@/components/hallmark";
import { Icon, Ltr, ToastHost, toast, useConfirm } from "@/components/engine";
import { FieldError } from "@/components/fields/FieldError";
import { revealFirstError } from "@/lib/submit-guard";
import { useT } from "@/lib/t";
import { hasAction } from "@/lib/actions";
import { useSession } from "@/stores/session";
import { Breakdown, MissingPreview, PieceLists, ScanFeedback, Summary, useLive, type BoardPiece, type LastScan, type Live } from "./stocktake-count-board";
import { CopyButton } from "@/components/shell/copy-button";
import { CameraBox } from "./stocktake-count-camera";
import { code6, nameOf } from "./stocktake-shared";

// The dashboard's readPieceCode: trim, Arabic-Indic and Persian digits to Latin, must be 1..20 of letters, digits, space, dot.
export function readPieceCode(raw: string): { code?: string; problem?: "arabicLayout" | "notOurs" } {
  const code = String(raw).trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  if (/^[A-Za-z0-9 .]{1,20}$/.test(code)) return { code };
  return { problem: /[؀-ۿ]/.test(code) ? "arabicLayout" : "notOurs" };
}

const gone = (e: unknown) => e instanceof ApiFailure && e.status === 404;

export function ScanPage({ id, onClose }: { id: string; onClose: () => void }) {
  const tr = useT();
  const { t, L } = tr;
  const m = (k: string, v?: Record<string, string | number>) => t("gold-stocktake", `stockCount.${k}`, v);
  const [confirm, dialog] = useConfirm();
  const [data, setData] = useState<Row | null>(null);
  const [names, setNames] = useState<{ branch: string; category: string; item: string }>({ branch: "", category: "", item: "" });
  const [loadErr, setLoadErr] = useState("");
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState("");
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [camera, setCamera] = useState(false);
  const [camNote, setCamNote] = useState("");
  const [online, setOnline] = useState(true);
  const saveKey = useRef(newSaveKey());
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [last, setLast] = useState<LastScan | null>(null);
  const [refused, setRefused] = useState<LastScan[]>([]);
  const qc = useQueryClient();
  const open = data?.status === "open" && !data.deletedAt;
  const live = useLive(id, !!open);
  const board = live.data as Live | undefined;
  const fresh = () => qc.invalidateQueries({ queryKey: ["stock-count", id] });

  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync(); window.addEventListener("online", sync); window.addEventListener("offline", sync);
    return () => { window.removeEventListener("online", sync); window.removeEventListener("offline", sync); };
  }, []);
  const leaveGone = useCallback(() => { toast(m("notFound"), { error: true }); onClose(); }, [onClose]);   // eslint-disable-line react-hooks/exhaustive-deps
  const failText = (e: ApiFailure, fallback: string) => { const x = tr.errorText(e.error); return x === tr.errorText({ message: "unexpected" }) ? tr.errorText({ message: fallback }) : x; };
  const generic = L("حدث خطأ. حاول مرة أخرى.", "Something went wrong. Try again.");

  const load = useCallback(async (first: boolean) => {
    try {
      const d = await api(`/stock-counts/${id}`);
      const [branch, category, item] = await Promise.all([nameOf("/branches", d.branchId, "branchName"), nameOf("/categories", d.categoryId, "categoryName"), nameOf("/items", d.itemId, "itemName")]);
      setNames({ branch, category, item }); setLoadErr(""); setData(d);
      if (first && d.status === "open" && !d.deletedAt) setTimeout(() => input.current?.focus(), 0);
    } catch (e) {
      if (gone(e)) return leaveGone();
      setLoadErr(e instanceof ApiFailure ? tr.errorText(e.error) : t("common", "couldNotLoad"));
    }
  }, [id, leaveGone]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(true); }, [load]);
  useEffect(() => { if (data && !open) setCamera(false); }, [data, open]);
  // Saved or deleted on another device: the board says so first; read the count again.
  useEffect(() => { if (board && data && board.status !== data.status) load(false); }, [board?.status]);   // eslint-disable-line react-hooks/exhaustive-deps

  async function scanCode(raw: string) {
    if (!raw.trim()) { setProblem("empty"); revealFirstError(); return; }
    if (!navigator.onLine) { setProblem("offline"); revealFirstError(); return; }
    const r = readPieceCode(raw);
    setProblem(r.problem ?? "");
    if (r.problem) revealFirstError();
    if (!r.code || busy.current) return;
    busy.current = true; setScanning(true);
    try {
      const answer = await api(`/stock-counts/${id}/scan`, { method: "POST", body: { pieceCode: r.code } });
      setData(answer);
      setLast({ at: Date.now(), code: r.code, kind: "ok", piece: answer.piece as BoardPiece });
      navigator.vibrate?.(30);
      setCode(""); input.current?.focus();
      fresh();
    } catch (e) {
      if (gone(e)) return leaveGone();
      if (!(e instanceof ApiFailure) || e.status !== 409) { toast(e instanceof ApiFailure ? tr.errorText(e.error) : generic, { error: true }); return; }
      navigator.vibrate?.([60, 60, 60]);
      if (e.error?.message === "alreadyCounted") {
        // Show when and by whom it was counted: the counted list, searched by the code.
        const found = await api(`/stock-counts/${id}/pieces`, { query: { list: "counted", search: r.code } }).catch(() => null);
        const piece = (found?.items as BoardPiece[] | undefined)?.find((p) => p.pieceCode === r.code) ?? null;
        setLast({ at: Date.now(), code: r.code, kind: "already", piece });
        setCode(""); input.current?.focus();
        return;
      }
      const miss: LastScan = { at: Date.now(), code: r.code, kind: "refused", reason: tr.errorText(e.error) };
      setLast(miss); setRefused((list) => [miss, ...list].slice(0, 20));
      if (e.error?.message === "countClosed") load(false);
    } finally { busy.current = false; setScanning(false); }
  }

  async function save() {
    if (!navigator.onLine) { toast(t("common", "offline"), { error: true }); return; }
    if (saving || !data) return;
    // The confirmation lists what will be recorded as missing, read now (the same rule as Save).
    const now = await qc.fetchQuery({ queryKey: ["stock-count", id, "live"], queryFn: () => api(`/stock-counts/${id}/live`) as Promise<Live>, staleTime: 0 }).catch(() => board);
    if (!now) { toast(generic, { error: true }); return; }
    if (!(await confirm({ title: m("saveTitle", { code: code6(data.countNumber) }), body: <MissingPreview live={now} />, ok: m("save"), cancel: t("common", "cancel") }))) return;
    setSaving(true);
    try {
      setData(await api(`/stock-counts/${id}/save`, { method: "POST", saveKey: saveKey.current }));
      toast(m("saved"));
      fresh();
    } catch (e) {
      saveKey.current = newSaveKey();
      if (gone(e)) return leaveGone();
      toast(e instanceof ApiFailure ? failText(e, "saveFailed") : generic, { error: true });
    } finally { setSaving(false); }
  }

  async function remove() {
    if (!navigator.onLine || !data) return;   // the dashboard's Delete does nothing while offline
    if (!(await confirm({ title: m("deleteTitle", { code: code6(data.countNumber) }), text: m("deleteBody"), ok: m("delete"), cancel: t("common", "cancel"), danger: true }))) return;
    try {
      await api(`/stock-counts/${id}`, { method: "DELETE", saveKey: newSaveKey() });
      toast(m("deleted")); onClose();
    } catch (e) {
      if (gone(e)) return leaveGone();
      toast(e instanceof ApiFailure ? failText(e, "deleteFailed") : generic, { error: true });
      load(false);   // the record is read again
    }
  }

  // While scanning (often on a phone) the scan box, the last scan and the summary come first; the details follow.
  const details = data && (
    <Group title={m("details")}>
      <ListRow label={m("branch")}>{names.branch || "—"}</ListRow>
      <ListRow label={m("countDate")}><Ltr>{String(data.countDate).slice(0, 10)}</Ltr></ListRow>
      <ListRow label={m("category")}>{data.categoryId ? names.category || "—" : m("allCategories")}</ListRow>
      <ListRow label={m("item")}>{data.itemId ? names.item || "—" : m("anyItem")}</ListRow>
      <ListRow label={m("karat")}>{data.karat ? <Ltr>{data.karat}</Ltr> : m("anyKarat")}</ListRow>
      <ListRow label={m("scanned")}><span className="tabular-nums"><Ltr>{m("scannedCount", { count: data.scannedCount })}</Ltr></span></ListRow>
      {!open && <ListRow label={m("missing")}><span className="tabular-nums"><Ltr>{m("missingCount", { count: data.missingCount })}</Ltr></span></ListRow>}
    </Group>
  );
  const heading = data ? `${m("recordNo")} ${code6(data.countNumber)}` : m("recordNo");
  const canDelete = !!data && !data.deletedAt && hasAction(useSession.getState().me, "delete-records");
  const stateChip = data && (data.deletedAt ? <Chip tone="carnelian">{t("gold-sales", "salesInvoices.deletedBadge")}</Chip> : open ? <Chip tone="malachite">{m("statusOpen")}</Chip> : <Chip tone="neutral" icon={<Icons.Lock aria-hidden />}>{m("statusClosed")}</Chip>);
  const t3 = board?.totals;
  return (
    <div className="hallmark thing-root relative">
      <Button variant="quiet" size="sm" id="back" className="mb-2 -ms-2" icon={<Icon name="arrow-back" />} onClick={onClose}>{m("title")}</Button>
      <header className="mb-4 flex flex-wrap items-center gap-2">
        <h1 tabIndex={-1} data-page-heading className="text-large font-bold leading-tight outline-none"><span dir="auto">{heading}</span></h1>
        {data && <CopyButton text={code6(data.countNumber)} />}
        {stateChip}
      </header>
      <div id="sc" className="flex flex-col gap-4">
        {!data && !loadErr && <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]"><Skeleton lines={3} /><Skeleton lines={5} /></div>}
        {loadErr && <div id="sc-retry-box"><ErrorState message={loadErr} onRetry={() => load(true)} /></div>}
        {data && <>
          {open && !online && <Banner tone="warn" live icon={<Icons.WifiOff aria-hidden />}>{t("common", "offline")}</Banner>}
          <div className={open ? "grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]" : "flex flex-col gap-4"}>
            {open && (
              <div className="flex min-w-0 flex-col gap-3">
                <Group title={m("scanTitle")} action={
                  <Button size="sm" variant="soft" id="sc-camtoggle" icon={camera ? <Icons.CameraOff aria-hidden /> : <Icons.Camera aria-hidden />} onClick={() => { setCamNote(""); setCamera((c) => !c); }}>{camera ? m("stopCamera") : m("useCamera")}</Button>
                }>
                  <div id="sc-scan">
                    {camera && <div id="sc-cam" className="border-b border-line p-3"><CameraBox onCode={scanCode} onUnavailable={(why) => { setCamera(false); setCamNote(why === "denied" ? m("cameraDenied") : m("cameraUnsupported")); }} /></div>}
                    <form id="sc-form" noValidate className="flex flex-col gap-1.5 p-3" data-k="pieceCode" data-err={problem ? "" : undefined}
                      onSubmit={(e) => { e.preventDefault(); scanCode(code); }}>
                      <label htmlFor="sc-code" className="text-meta font-semibold text-secondary">{m("pieceCode")}</label>
                      <div className="flex items-center gap-2">
                        <Input id="sc-code" ref={input} dir="ltr" autoComplete="off" maxLength={20} className="min-w-0 flex-1 font-mono tabular-nums" value={code} aria-invalid={!!problem}
                          onChange={(e) => { setCode(e.target.value); setProblem(""); }} />
                        <Button variant="primary" type="submit" id="sc-go" pending={scanning} disabled={scanning} icon={<Icons.ScanLine aria-hidden />}>{m("scan")}</Button>
                      </div>
                      {problem && <FieldError id="sc-err">{problem === "empty" ? m("required") : problem === "offline" ? t("common", "offline") : t("gold-sales", "pieceLookUp.notOurCode")}{problem === "arabicLayout" && <span style={{ display: "block" }}>{t("gold-sales", "pieceLookUp.switchKeyboard")}</span>}</FieldError>}
                    </form>
                  </div>
                </Group>
                {camNote && <div id="sc-note"><Banner tone="info" live icon={<Icons.CameraOff aria-hidden />}>{camNote}</Banner></div>}
                {last && <ScanFeedback last={last} />}
                {refused.length > 0 && (
                  <Group title={<>{m("refusedList")} <span className="tabular-nums">({refused.length})</span></>}>
                    <ul id="sc-refused" className="max-h-56 overflow-y-auto">{refused.map((x) => <li key={x.at} className="flex min-h-9 items-center gap-2 px-3 py-1.5 text-meta [&+li]:border-t [&+li]:border-line"><span dir="ltr" className="font-mono font-semibold text-label">{x.code}</span><span className="text-secondary">{x.reason}</span></li>)}</ul>
                  </Group>
                )}
                {details}
              </div>
            )}
            <div className="flex min-w-0 flex-col gap-4">
              {board && <Summary live={board} updatedAt={live.dataUpdatedAt} paused={!online && !!open} />}
              {!board && live.isFetching && <Skeleton lines={4} />}
              {!open && details}
            </div>
          </div>
          {board && <>
            <Breakdown id={id} live={board} />
            <PieceLists id={id} live={board} />
          </>}
          {!board && live.isError && <ErrorState onRetry={() => live.refetch()} message={t("common", "couldNotLoad")} />}
          {open && <p className="meta text-center">{m("savingHint")}</p>}
          {(open || canDelete) && (
            <ActionBar label={m("save")} summary={open && t3 ? (
              <span className="flex items-baseline gap-1.5 whitespace-nowrap text-meta text-secondary"><span>{m("counted")}</span><b dir="ltr" className="text-[0.9375rem] font-bold text-label tabular-nums">{t3.counted.pieces.toLocaleString("en-US")} / {t3.expected.pieces.toLocaleString("en-US")}</b></span>
            ) : undefined}>
              {canDelete && <Button variant="danger" id="sc-del" icon={<Icons.Trash2 aria-hidden />} disabled={!online} onClick={remove}>{m("delete")}</Button>}
              {open && <Button variant="primary" id="sc-savebtn" pending={saving} disabled={saving || !online} title={m("savingHint")} onClick={save}>{m("save")}</Button>}
            </ActionBar>
          )}
        </>}
      </div>
      {dialog}
      <ToastHost />
    </div>
  );
}
