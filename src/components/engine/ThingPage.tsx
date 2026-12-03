"use client";
// The workspace engine. One config per business thing becomes a working screen on live data:
// views (list/report) with filters, chips, search, group-by, sum, sort, paging; a record sheet; create/edit/delete forms.
// Lists are TanStack queries (the last answer of the same query shows at once while the fresh one loads) and send ONLY the params the config names.
import { useEffect, useMemo, useRef, useState } from "react";
import { THING_HOME } from "./thing-home";
import { useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { usePathname, useRouter } from "@/i18n/navigation";
import { intText, milligramsText, piastresText } from "@/lib/format";
import type { MakeConfig, Row, RowJump, ThingConfig, ViewConfig } from "@/lib/engine-types";
import { otherLayout } from "@/lib/search";
import { buildQuery, initialViewState, rawValues, readFields, rowsOf, type ViewState } from "@/lib/fields";
import { useT } from "@/lib/t";
import { parseDeepLink, pruneParams, withParams } from "./query";
import { FilterFields, useFieldsForm } from "../fields/useFieldsForm";
import { useLookup } from "../fields/useLookup";
import type { FilterConfig } from "@/lib/engine-types";
import { FilterSummary } from "./FilterSummary";
import { FormPage, FormSheet } from "./FormView";
import { RecordSheet } from "./RecordSheet";
import { Table, sortKeysOf } from "./Table";
import { exportActions } from "@/things/report-export";
import { Banner, Button, Chip, EmptyState, Icons, Picker, SearchPill, Segmented } from "@/components/hallmark";
import { Icon, ToastHost, toast, useConfirm } from "./ui";
import "./engine.css";

export type Access = { canOpen?: (keys?: string[]) => boolean; isSuper?: boolean };
type Memory = { view: string; per: Record<string, ViewState>; applied?: string };
const memory = new Map<string, Memory>();                  // thing id -> view state, kept while the app stays open
const memoryOf = (id: string): Memory => { let m = memory.get(id); if (!m) memory.set(id, (m = { view: "", per: {} })); return m; };
const patchView = (id: string, viewId: string, next: ViewState) => { memoryOf(id).per[viewId] = next; };
const pickView = (id: string, viewId: string) => { memoryOf(id).view = viewId; };
export const resetThing = (id: string) => memory.delete(id);

/** The page component of a thing: `export default function Page() { return <ThingPage make={makeConfig} /> }` */
export function ThingPage({ make, access, initial }: { make: MakeConfig; access?: Access; initial?: { view?: string; query?: Record<string, string> } }) {
  const tr = useT();
  const cfg = useMemo(() => make(tr), [make, tr]);
  return <Engine key={cfg.id} cfg={cfg} access={access} initial={initial} />;
}

function Engine({ cfg, access, initial }: { cfg: ThingConfig; access?: Access; initial?: { view?: string; query?: Record<string, string> } }) {
  const tr = useT();
  const { L } = tr;
  const qc = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const dl = useMemo(() => parseDeepLink(search), [search]);
  const seen = (keys?: string[]) => !keys || keys.length === 0 || (access?.canOpen?.(keys) ?? true);
  const isSuper = access?.isSuper ?? false;
  const views = cfg.views.filter((v) => seen(v.keys ?? cfg.keys));

  // The address is the single source of truth for view, create form and open record. `addr` is the address as last written (router.replace lands a tick later).
  const addr = useRef(search);
  useEffect(() => { addr.current = search; }, [search]);
  const edit = (fn: (s: string) => string) => {
    const next = fn(addr.current);
    if (next === addr.current) return;
    addr.current = next;
    router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
  };
  const go = (patch: Record<string, string | null | undefined>, fresh = false) => edit((s) => withParams(s, patch, fresh));

  const mem = memoryOf(cfg.id);
  const [, bump] = useState(0);
  const view = views.find((v) => v.id === (dl.view ?? initial?.view ?? mem.view)) ?? views[0];
  const [editing, setEditing] = useState<{ id: string; row: Row } | null>(null);   // an edit form; a create form lives in the address (?new=)
  const [picked, setPicked] = useState<Row | null>(null);                            // the row clicked for the record sheet; the sheet itself lives in the address (?open=)
  const [flashId, setFlashId] = useState<string | null>(null);
  const unit = cfg.unit ?? L("سجل", "records");
  const filterNames = useMemo(() => ["sort", "dir", ...cfg.views.flatMap((v) => (v.filters ?? []).map((f) => f.name))], [cfg]);

  let vs: ViewState | null = null;
  if (view) {
    pickView(cfg.id, view.id);
    vs = mem.per[view.id] ?? null;
    if (!vs) {
      vs = initialViewState(view);
      for (const [k, v] of Object.entries(initial?.query ?? {})) { if (k === "q") vs.q = v; else if (k === "chip") vs.chip = v; else if (k in vs.filters) vs.filters[k] = v; }
      if (initial?.query && Object.keys(initial.query).length && view.runLabel) vs.ran = true;
      patchView(cfg.id, view.id, vs);
    }
  }
  // address values prefill the view (q, chip, a filter's name), once per address
  let rel = "";
  if (view && vs) {
    const hit = Object.entries(dl.query).filter(([k]) => k === "q" || k === "chip" || k in vs!.filters);
    rel = JSON.stringify(hit);
    if (mem.applied !== search) {
      mem.applied = search;
      // ?sort=<column>&dir=asc|desc: the sorted column survives a refresh, like the filters do (a key the view cannot sort by is ignored)
      const sk = dl.query.sort, sd = dl.query.dir;
      if (sk && (sd === "asc" || sd === "desc") && sortKeysOf(view).includes(sk)) vs.sort = { key: sk, dir: sd };
      if (hit.length) {
        for (const [k, v] of hit) { if (k === "q") vs.q = v; else if (k === "chip") vs.chip = v; else vs.filters[k] = v; }
        vs.page = 1;
        if (view.runLabel) vs.ran = true;
      }
    }
  }
  const set = (patch: Partial<ViewState>) => { patchView(cfg.id, view!.id, { ...vs!, ...patch }); bump((n) => n + 1); };
  const reload = () => qc.invalidateQueries({ queryKey: ["thing", cfg.id] });

  const creates = view ? (view.create ?? cfg.create ?? []).filter((c) => seen(c.keys ?? cfg.keys)) : [];
  const allCreates = [...(cfg.create ?? []), ...cfg.views.flatMap((v) => v.create ?? [])].filter((c) => seen(c.keys ?? cfg.keys));
  // ?new=<form id>; anything else (a view id, "1") means this view's first create button
  const newId = !dl.newForm ? undefined : allCreates.some((c) => c.form === dl.newForm) ? dl.newForm : cfg.forms?.[dl.newForm] ? undefined : creates[0]?.form;
  const form = editing ?? (newId && cfg.forms?.[newId] ? { id: newId, row: (cfg.forms[newId].byId && dl.open ? { id: dl.open } : null) as Row | null } : null);

  const openForm = (id: string, row: Row | null = null) => {
    if (!cfg.forms?.[id]) throw new Error(`Unknown form ${id} in ${cfg.id}`);
    if (row) { setEditing({ id, row }); go(cfg.forms[id].byId && row.id ? { open: String(row.id), new: id } : { open: null, new: null }); } else go({ open: null, new: id });
  };
  const closeForm = () => { setEditing(null); edit((s) => pruneParams(s, filterNames)); };
  // The sidebar link of this page (THING_HOME, owner 2026-12-02): drop the form or record held here; the shell clears the address itself.
  useEffect(() => {
    const home = () => { setEditing(null); setPicked(null); addr.current = ""; };
    window.addEventListener(THING_HOME, home);
    return () => window.removeEventListener(THING_HOME, home);
  }, []);
  const closeRecord = () => go({ open: null });
  const openRecord = (row: Row) => { if (view?.record ?? cfg.record) { setPicked(row); go({ open: String(row[view?.rowKey ?? "id"] ?? "") }); } };

  // the record sheet: its id is in the address; the full record is fetched fresh each time it opens
  const rec = view?.record ?? cfg.record;   // a view may carry its own record sheet (a tab of another kind of row)
  const rowKey = view?.rowKey ?? "id";
  const openRow = dl.open && rec && !form ? (picked && String(picked[rowKey]) === dl.open ? picked : rec.endpoint ? { [rowKey]: dl.open } : null) : null;
  const recQ = useQuery({
    queryKey: ["thing", cfg.id, "record", dl.open],
    enabled: !!openRow, gcTime: 0, refetchOnWindowFocus: false, retry: false,
    queryFn: async () => {
      let full: Row = openRow!;
      if (rec!.endpoint) full = await api(rec!.endpoint(openRow!));
      if (rec!.enrich) full = { ...full, ...(await rec!.enrich(full)) };
      return full;
    },
  });
  const recFailed = recQ.error;
  useEffect(() => {
    if (!recFailed) return;
    toast(tr.errorText((recFailed as any)?.error ?? { message: "unexpected" }), { error: true });
    go({ open: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recFailed]);
  const opened = openRow && recQ.data ? { row: openRow, full: recQ.data } : null;

  if (!view || !vs) return <div className="hallmark"><EmptyState icon={<Icons.Lock aria-hidden />} title={L("مش معاك صلاحية للصفحة دي", "You do not have access to this page")} /></div>;

  // A page-display form takes the whole workspace
  const pageForm = form && cfg.forms?.[form.id]?.display === "page" ? cfg.forms[form.id] : null;
  if (pageForm) {
    return <div className="thing-root hallmark"><FormPage thingTitle={cfg.title} form={pageForm} row={form!.row} onClose={closeForm} onOpen={openRecord} onSaved={() => { set({ page: 1 }); reload(); }} /><ToastHost /></div>;
  }

  const actions = [...(view.actions ?? []), ...exportActions(view, tr)].filter((a) => seen(a.keys ?? view.keys ?? cfg.keys));
  const chips = (view.chips ?? []).filter((c) => seen(c.keys) && (!c.superOnly || isSuper));
  const sheetForm = form && !pageForm ? cfg.forms![form.id] : null;
  const jumpTo = (j: RowJump) => go({ view: j.view, ...Object.fromEntries(Object.entries(j.filters ?? {}).map(([k, v]) => [k, v === undefined || v === null ? null : String(v)])) }, true);

  return (
    <div className="thing-root hallmark eng" style={{ display: "flex", flexDirection: "column" }}>   {/* NOT position:relative: a sheet is placed against .main (the whole page height), never against this short wrapper, or it stops growing at the list height and scrolls with room to spare. A column that takes its content's height: the page (.ws) scrolls, not the table */}
      {cfg.list ? (
        <cfg.list key={view.id + rel} cfgId={cfg.id} view={view} vs={vs} set={set} sortToUrl={(k, d) => go({ sort: k, dir: d })} chips={chips} unit={unit} flashId={flashId} creates={creates} onCreate={(id) => openForm(id)}
          onRow={(r) => { if (typeof view.onRow !== "function") return openRecord(r); const j = view.onRow(r, { open: openRecord, openForm, filters: vs!.filters }); if (j && typeof j === "object" && j.view) jumpTo(j); }} />
      ) : (<>
      <Header cfg={cfg} creates={creates} actions={actions} view={view} vs={vs} onCreate={(id) => openForm(id)} reload={reload} />
      {views.length > 1 && <div className="eng-views"><Segmented label={L("العرض", "View")} options={views.map((v) => ({ value: v.id, label: v.label }))} value={view.id} onChange={(id) => { pickView(cfg.id, id); bump((n) => n + 1); go({ view: id }, true); }} /></div>}
      <ViewBody key={view.id + rel} creates={creates} onCreate={(id) => openForm(id)} cfg={cfg} view={view} vs={vs} set={set} sortToUrl={(k, d) => go({ sort: k, dir: d })} chips={chips} unit={unit} flashId={flashId} onRow={openRecord} openForm={openForm} jump={jumpTo} />
      </>)}
      {opened && rec && (
        <RecordSheet rec={rec} full={opened.full} row={opened.row} onClose={closeRecord} reload={reload} openForm={openForm} />
      )}
      {sheetForm && (
        <FormSheet key={form!.id + String(form!.row?.id ?? "")} thingTitle={cfg.title} form={sheetForm} row={form!.row} onClose={closeForm} onOpen={openRecord}
          onSaved={(answer) => {
            set({ page: 1 }); reload();
            const id = answer?.id ?? answer?.[view.rowKey ?? "id"];
            if (id) { setFlashId(String(id)); setTimeout(() => setFlashId(null), 2500); }
          }} />
      )}
      <ToastHost />
    </div>
  );
}

function Header({ cfg, creates, actions, view, vs, onCreate, reload }: { cfg: ThingConfig; creates: { form: string; label: string }[]; actions: NonNullable<ViewConfig["actions"]>; view: ViewConfig; vs: ViewState; onCreate: (id: string) => void; reload: () => void }) {
  const [confirm, confirmDialog] = useConfirm();
  // A header action (Excel, Print, PDF) that is working: all of them wait, the clicked one spins (owner, 2026-12-03).
  const [running, setRunning] = useState<string | null>(null);
  // «title · count» (the view body writes the count into #sub); ONE navy primary: the first create, the rest soft pills
  return (
    <div className="eng-head">
      <h1 className="eng-title">{cfg.title}<span className="eng-sub" id="sub" aria-live="polite">&nbsp;</span></h1>
      <div className="eng-actions">
        {actions.map((a) => (
          <Button key={a.label} variant="soft" icon={a.icon ? <Icon name={a.icon} size={16} /> : undefined} pending={running === a.label} disabled={running !== null}
            onClick={async () => { if (running) return; setRunning(a.label); try { await a.run({ query: buildQuery(view, vs), rows: [], reload, toast, confirm }); } finally { setRunning(null); } }}>{a.label}</Button>
        ))}
        {creates.map((c, i) => <Button key={c.form + c.label} variant={i === 0 ? "primary" : "soft"} icon={<Icons.Plus aria-hidden />} onClick={() => onCreate(c.form)}>{c.label}</Button>)}
        {confirmDialog}
      </div>
    </div>
  );
}

/** A select filter as the kit's Picker pill («الفرع · الكل»): it writes the filter form's value, so a plain list applies it on change (the form's watch) and a report on Run. */
function PickerFilter({ form, f }: { form: ReturnType<typeof useFieldsForm>; f: FilterConfig }) {
  const { L } = useT();
  const looked = useLookup(f.options ? undefined : f.optionsFrom).options;
  const opts = (f.options ?? looked ?? []).map((o) => ({ value: String(o[0]), label: String(o[1]) }));
  const options = opts.some((o) => o.value === "") ? opts : [{ value: "", label: L("الكل", "All") }, ...opts];
  const v = form.watch(f.name);
  return <Picker id={`f-${f.name}-btn`} prefix={f.label} ariaLabel={f.label} value={v === undefined || v === null ? "" : String(v)} options={options}
    onChange={(nv) => form.setValue(f.name, nv, { shouldDirty: true })} />;
}

/** The rows of a view on live data: the same TanStack query (key, params, other-keyboard retry) the engine's table reads; a `list` slot uses it too. */
export function useViewRows(cfgId: string, view: ViewConfig, vs: ViewState) {
  const [manyPages, setManyPages] = useState(false);   // known from the first answer; only a serverSort that is ON reads it
  const query = buildQuery(view, vs, { manyPages });
  const q = useQuery({
    queryKey: ["thing", cfgId, view.id, query],
    enabled: vs.ran,
    placeholderData: keepPreviousData,
    // A search that finds nothing is tried once more as the same keys on the other language's keyboard ("lfduhj" is "مبيعات").
    queryFn: async ({ signal }) => {
      const run = (qq: typeof query) => (view.load ? view.load(qq, { signal }) : api(view.endpoint!, { query: qq, signal }));
      const first = await run(query);
      const key = view.search?.param ?? "search", typed = query[key];
      if (typeof typed === "string" && typed.trim() && rowsOf(first, view.rowsPath).length === 0) {
        const alt = otherLayout(typed);
        if (alt) { const second = await run({ ...query, [key]: alt }); if (rowsOf(second, view.rowsPath).length) return second; }
      }
      return first;
    },
  });
  const answer = q.data;
  let rows: Row[] = answer ? rowsOf(answer, view.rowsPath) : [];
  if (answer && view.transform) rows = view.transform(rows, answer);
  const total = answer ? (view.totalPath ? Number(view.totalPath.split(".").reduce((o: any, k) => o?.[k], answer)) : (answer.total ?? answer.count ?? rows.length)) : NaN;

  const many = !!view.paging && Number.isFinite(total) && (total > rows.length || vs.page > 1);
  useEffect(() => { if (answer && view.serverSort?.on) setManyPages(many); }, [answer, many, view.serverSort?.on]);
  const paging = view.paging || null;
  const pageSize = paging ? (paging.sizeParam === null ? (paging.size ?? 20) : vs.size) : 0;   // fixed-size lists page at the backend's own size
  const pages = Number.isFinite(total) && pageSize ? Math.max(1, Math.ceil(total / pageSize)) : 1;
  const filtered = !!vs.q || (!!view.chips && vs.chip !== view.chips[0].id) || Object.values(vs.filters).some((v) => v && v !== true);
  const whole = !paging || (Number.isFinite(total) && total <= rows.length && vs.page === 1);
  return { q, answer, rows, total, many, pages, filtered, whole };
}

function ViewBody({ cfg, view, vs, set, sortToUrl, chips, unit, flashId, onRow, openForm, jump, creates, onCreate }: {
  creates: { form: string; label: string }[]; onCreate: (id: string) => void;
  cfg: ThingConfig; view: ViewConfig; vs: ViewState; set: (p: Partial<ViewState>) => void; sortToUrl: (key: string, dir: "asc" | "desc") => void; chips: NonNullable<ViewConfig["chips"]>;
  unit: string; flashId: string | null; onRow: (row: Row) => void; openForm: (id: string, row?: Row | null) => void; jump: (j: RowJump) => void;
}) {
  const tr = useT();
  const { L, errorText } = tr;
  const { q, answer, rows, total, pages, filtered, whole } = useViewRows(cfg.id, view, vs);
  // the sub line under the title: count, sum, extra
  let sub = " ";
  if (answer) {
    sub = ` · ${intText(Number.isFinite(total) ? total : rows.length)} ${unit}`;
    if (view.sum) {
      const s = rows.reduce((a, r) => a + Number(r[view.sum!.key] ?? 0), 0), t = view.sum.type;
      sub += ` · ${view.sum.label} ${t === "weight" ? milligramsText(s) : t === "int" ? intText(s) : piastresText(s)}${t === "money" ? L(" ج.م", " EGP") : t === "weight" ? L(" جم", " g") : ""}${view.paging ? L(" (هذه الصفحة)", " (this page)") : ""}`;
    }
    // a page's extra that only repeats the count («الفواتير 24» beside «24 فاتورة») is left out: one count per title
    const countText = intText(Number.isFinite(total) ? total : rows.length);
    const extra = view.answerExtra?.(answer);
    if (extra && extra.replace(/[^\d,]/g, "") !== countText) sub += ` · ${extra}`;
  }
  useEffect(() => { const el = document.getElementById("sub"); if (el) el.textContent = sub; }, [sub]);

  // search, debounced
  const [qText, setQText] = useState(vs.q);
  useEffect(() => { if (qText.trim() === vs.q) return; const t = setTimeout(() => set({ q: qText.trim(), page: 1 }), 280); return () => clearTimeout(t); });

  // filters: a plain filter applies when it changes, a report's on Run; invalid filters (until before from) show their message and do not apply
  const filters = view.filters ?? [];
  const ff = useFieldsForm(filters, vs.filters);
  // A report's filter panel folds into one bar when it runs, so the result gets the page; "Edit filters" opens it again with the values kept.
  // A report that was already run (the view is remembered while the app is open) starts folded.
  const [open, setOpen] = useState(!(view.runLabel && vs.ran));
  const folded = !!view.runLabel && vs.ran && !open;
  const apply = async (run: boolean) => {
    const r = readFields(ff.getValues(), filters, tr);
    ff.clearErrors();
    if (Object.keys(r.errors).length) { ff.setErrors(r.errors); return false; }
    set({ filters: { ...vs.filters, ...r.values }, page: 1, ...(run ? { ran: true } : {}) });
    if (run && view.runLabel) setOpen(false);
    return true;
  };
  useEffect(() => {
    if (view.runLabel || !filters.length) return;
    const s = ff.watch(() => { apply(false); });
    return () => s.unsubscribe();
  });

  const paging = view.paging || null;

  const clear = () => {
    const s = initialViewState(view);
    setQText(""); ff.reset(rawValues(filters, s.filters));
    set({ q: "", chip: s.chip, filters: s.filters, page: 1 });
  };

  const pickers = filters.filter((f) => f.type === "select" && (!f.when || f.when(ff.getValues())));
  const others = filters.filter((f) => f.type !== "select");
  const errMsg = (q.error as any)?.error ? errorText((q.error as any).error) : L("ماعرفناش نجيب البيانات.", "Couldn't load the data.");
  const first = creates[0];
  const bar = !folded || !!view.search || chips.length > 1 || !!view.groupBy?.length;

  return (
    <>
      {folded && (
        <div className="eng-bar" id="filters-bar">
          <span className="fb-sum eng-sum" id="filters-summary"><FilterSummary filters={filters} values={vs.filters} none={L("من غير فلاتر", "No filters")} /></span>
          <Button size="sm" variant="soft" id="edit-filters" icon={<Icon name="edit" size={14} />} onClick={() => setOpen(true)}>{L("عدّل الفلاتر", "Edit filters")}</Button>
        </div>
      )}
      {bar && (
        <div className="eng-bar" id="filters" onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).matches("input")) { e.preventDefault(); apply(true); } }}>
          {view.search && <SearchPill id="q" value={qText} onChange={setQText} label={L("دوّر", "Search")} placeholder={view.search.placeholder ?? L("دوّر", "Search")} />}
          {!folded && pickers.map((f) => <PickerFilter key={f.name} form={ff} f={f} />)}
          {!folded && others.length > 0 && <span className="eng-fields"><FilterFields form={ff} fields={others} /></span>}
          {chips.length > 1 && <Segmented size="sm" label={L("الحالة", "Status")} value={vs.chip} onChange={(id) => set({ chip: id, page: 1 })} options={chips.map((c) => ({ value: c.id, label: c.label }))} />}
          {view.groupBy?.length ? (
            <Picker id="group" prefix={L("قسّم حسب", "Group by")} value={vs.group} onChange={(id) => set({ group: id })}
              options={[{ value: "", label: L("من غير", "None") }, ...view.groupBy.map((g, i) => ({ value: String(i), label: g.label }))]} />
          ) : null}
          {!folded && view.runLabel && <Button variant="primary" id="run" onClick={() => apply(true)}>{view.runLabel}</Button>}
          {answer && q.isFetching && <Chip icon={<Icons.LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" />}>{L("بيتحدّث", "Updating")}</Chip>}
        </div>
      )}

      <div className="eng-body" id="tbl">
        {!vs.ran ? <EmptyState icon={<Icons.SlidersHorizontal aria-hidden />} title={L("اختار الفلاتر ودوس «" + view.runLabel + "»", "Pick the filters, then press “" + view.runLabel + "”")} />
          : q.isError ? (
            <Banner tone="error" icon={<Icons.TriangleAlert aria-hidden />} live
              action={<Button size="sm" variant="soft" id="retry" className="bg-content" icon={<Icons.RotateCw aria-hidden />} pending={q.isFetching} onClick={() => q.refetch()}>{L("حاول تاني", "Try again")}</Button>}>
              {errMsg}
              {/* what the server answered, so a failure can be told apart without opening the network tab */}
              {(q.error as any)?.status !== undefined && <span className="meta block" dir="ltr" id="list-error-detail">{`HTTP ${(q.error as any).status} · ${(q.error as any).error?.message ?? ""}`}</span>}
            </Banner>
          ) : !answer ? (
            <div className="hm-grp" role="status" aria-busy="true" aria-label={L("بيحمّل", "Loading")}>
              {["w-2/3", "w-1/2", "w-3/4", "w-3/5", "w-2/5", "w-3/5"].map((w, i) => (
                <div key={i} className="flex min-h-[2.375rem] items-center gap-3 px-3.5 py-2">
                  <span className={`h-3 animate-pulse rounded-full bg-fill-strong motion-reduce:animate-none ${w}`} />
                  <span className="ms-auto h-3 w-16 animate-pulse rounded-full bg-fill motion-reduce:animate-none" />
                </div>
              ))}
            </div>
          ) : !rows.length ? (
            filtered ? (
              <EmptyState icon={<Icons.SearchX aria-hidden />} title={L("مفيش نتايج بالفلتر ده", "No results for this filter")} body={L("جرّب كلمة تانية أو امسح الفلتر.", "Try another word or clear the filter.")}
                action={<Button variant="soft" id="clear" icon={<Icons.X aria-hidden />} onClick={clear}>{L("امسح الفلتر", "Clear the filter")}</Button>} />
            ) : (
              <EmptyState icon={<Icons.Inbox aria-hidden />} title={L("لسه مفيش حاجة هنا", "Nothing here yet")}
                action={first && <Button variant="primary" icon={<Icons.Plus aria-hidden />} onClick={() => onCreate(first.form)}>{first.label}</Button>} />
            )
          ) : <Table view={view} rows={rows} vs={vs} answer={answer} unit={unit} flashId={flashId} whole={whole}
              onSort={(k, dir) => { set({ sort: { key: k, dir }, page: 1 }); sortToUrl(k, dir); }}
              onRow={(r) => {
                if (typeof view.onRow !== "function") return onRow(r);
                const j = view.onRow(r, { open: onRow, openForm, filters: vs.filters });
                if (j && typeof j === "object" && j.view) jump(j);
              }} />}
      </div>

      {paging && answer && rows.length > 0 && Number.isFinite(total) && (
        <div className="eng-pager" id="pager">
          {paging.sizeParam !== null && (
            <Picker id="size" prefix={L("في الصفحة", "Per page")} value={String(vs.size)} onChange={(v) => v && set({ size: +v, page: 1 })}
              options={(paging.sizes ?? [25, 50, 100]).map((n) => ({ value: String(n), label: String(n) }))} />
          )}
          <span className="eng-pages">
            <Button size="sm" variant="soft" id="prev" disabled={vs.page <= 1} icon={<Icons.ChevronLeft aria-hidden className="rtl:rotate-180" />} onClick={() => set({ page: vs.page - 1 })}>{L("اللي قبلها", "Previous")}</Button>
            <Chip>{L("صفحة", "Page")} {intText(vs.page)} {L("من", "of")} {intText(pages)}</Chip>
            <Button size="sm" variant="soft" id="next" disabled={vs.page >= pages} onClick={() => set({ page: vs.page + 1 })}>{L("اللي بعدها", "Next")}<Icons.ChevronRight aria-hidden className="rtl:rotate-180" /></Button>
          </span>
        </div>
      )}
    </>
  );
}
