"use client";
import { ActionBar, Banner, Button, Chip, Field, Group, Icons, Input, Row as HRow, Skeleton } from "@/components/hallmark";
// الأمان والبيانات (Super admin only): super-control/security-policy, data-reset, activity-log. Ported from docs/nav-preview/app/things/control-security.js.
// Security policy: only inactivityMinutes (whole 1..1440, default 15) is edited (PUT /security-policy {inactivityMinutes}); the other three boxes are shown, not edited.
// Data reset: GET /data-reset {enabled, username}; off => info card, no form. On => warning + the typed username + the password; the button stays disabled until
//   typed.trim().toLowerCase() === username, the password is not empty and the browser is online. POST /data-reset {username, password} (no save key). THE TESTS NEVER PRESS IT.
// Activity log: GET /reports/activity-log?fromDate&toDate&userId&screen&page&pageSize (10|25|50|100, default 25), newest first, no sorting, no totals.
// Not built (queued export jobs, as on the other report pages): Print preview and Excel.
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import type { CustomFormProps, MakeConfig, Row, ThingConfig } from "@/lib/engine-types";
import { FieldError } from "@/components/fields/FieldError";
import { revealFirstError } from "@/lib/submit-guard";
import { ThingPage, toast } from "@/components/engine";
import { useAccess } from "./sales-access";
import { useLeaveGuard } from "./leave-guard";
import { activityLogView } from "./activity-log-view";

const MIN = 1, MAX = 1440, DEFAULT_MINUTES = 15;
// ───── security policy ─────
function PolicyPage({ row, tr, close }: CustomFormProps) {
  const { t } = tr;
  const m = (k: string, v?: Record<string, string | number>) => t("super-control", `securityPolicy.${k}`, v as never);
  const c = (k: string, v?: Record<string, string | number>) => t("common", k, v as never);
  const qc = useQueryClient();
  const [pol, setPol] = useState<Row | null>(row && "inactivityMinutes" in row ? row : null);
  const [failed, setFailed] = useState("");
  useEffect(() => { if (pol) return; api("/security-policy").then(setPol).catch((e) => setFailed(e instanceof ApiFailure ? tr.errorText(e.error) : c("couldNotLoad"))); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pol]);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const key = useRef(newSaveKey());
  const { leave, dialog } = useLeaveGuard(tr, dirty, close);
  useEffect(() => { if (pol) { setText(String(pol.inactivityMinutes ?? DEFAULT_MINUTES)); setDirty(false); setNote(""); } }, [pol]);
  if (failed) return <div className="hallmark"><Banner tone="error" icon={<Icons.TriangleAlert aria-hidden />} live action={<Button size="sm" variant="soft" onClick={() => { setFailed(""); setPol(null); api("/security-policy").then(setPol).catch((e) => setFailed(e instanceof ApiFailure ? tr.errorText(e.error) : c("couldNotLoad"))); }}>{tr.L("حاول تاني", "Try again")}</Button>}>{failed}</Banner></div>;
  if (!pol) return <div className="hallmark mx-auto w-full max-w-[40rem]" aria-busy="true"><Group><div className="p-3"><Skeleton lines={4} /></div></Group></div>;

  const locked = (label: string, value: string) => <HRow label={label}><span className="flex items-center justify-end gap-2"><span dir="auto" className="font-semibold tabular-nums text-label">{value}</span><Icons.Lock aria-label={m("fixedHint")} className="size-3.5 text-tertiary" /></span></HRow>;
  async function save() {
    if (!navigator.onLine) { toast(c("offline"), { error: true }); return; }
    const typed = text.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
    const n = /^\d+$/.test(typed) ? Number(typed) : NaN;
    if (typed === "") { setErr(c("fieldErrors.required")); revealFirstError(); return; }
    if (!(n >= MIN && n <= MAX)) { setErr(m("inactivityRange", { min: MIN, max: MAX })); revealFirstError(); return; }
    setSaving(true);
    try {
      const next = await api("/security-policy", { method: "PUT", body: { inactivityMinutes: n }, saveKey: key.current });
      key.current = newSaveKey(); toast(m("saved")); setSaving(false); setPol(next); void qc.invalidateQueries({ queryKey: ["thing", "security"] });
    } catch (e) {
      setSaving(false);
      if (!(e instanceof ApiFailure)) { toast(t("errors", "saveFailed"), { error: true }); return; }
      if (!e.unreachable && e.error.message !== "saveInProgress") key.current = newSaveKey();
      const f = e.error?.fields as unknown, bad = Array.isArray(f) ? f.some((x: any) => (x.field ?? x.name) === "inactivityMinutes") : !!(f as Row | undefined)?.inactivityMinutes;
      if (bad) { setErr(m("inactivityRange", { min: MIN, max: MAX })); revealFirstError(); } else toast(tr.errorText(e.error), { error: true });
    }
  }
  return (
    <div className="hallmark mx-auto flex w-full max-w-[40rem] flex-col gap-4 pt-1" aria-busy={saving}>
      {dirty && <div><Chip tone="amber">{c("unsavedChanges")}</Chip></div>}
      <Group title={m("signIn")}>
        {locked(m("maxFailedSignIns"), String(pol.maxFailedSignIns ?? 5))}
        {locked(m("lockMode"), m("lockModeValue"))}
        {locked(m("passwordLength"), m("passwordLengthValue", { min: pol.passwordMinLength ?? 8, max: pol.passwordMaxLength ?? 128 }))}
      </Group>
      <p className="meta -mt-2 px-3">{m("fixedHint")}</p>
      <Group title={m("session")}>
        <form method="post" id="sp" className="p-3" noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <div data-k="inactivityMinutes" data-err={err ? "" : undefined}>
            <Field label={m("inactivityMinutes")} required htmlFor="f-inactivityMinutes" error={err || undefined} hint={m("inactivityHint")}>
              <Input id="f-inactivityMinutes" inputMode="numeric" dir="ltr" maxLength={5} autoComplete="off" value={text} aria-invalid={!!err} className="w-[8rem] text-end tabular-nums"
                onChange={(e) => { setText(e.target.value); setErr(""); setDirty(true); key.current = newSaveKey(); setNote(c("unsavedChanges")); }} />
            </Field>
          </div>
        </form>
      </Group>
      <ActionBar label={c("saveChanges")} summary={note && !dirty ? <span className="meta" id="sp-note">{note}</span> : undefined}>
        <Button id="sp-cancel" variant="soft" onClick={() => void leave()}>{c("cancel")}</Button>
        <Button variant="primary" id="sp-save" pending={saving} disabled={saving} onClick={() => void save()}>{saving ? c("saving") : c("saveChanges")}</Button>
      </ActionBar>
      {dialog}
    </div>
  );
}

// ───── data reset ─────
function ResetPage({ tr }: CustomFormProps) {
  const { t } = tr;
  const m = (k: string, v?: Record<string, string>) => t("super-control", `dataReset.${k}`, v);
  const [state, setState] = useState<Row | null>(null);
  const [failed, setFailed] = useState("");
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(true);
  const [passErr, setPassErr] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => { api("/data-reset").then(setState).catch((e) => setFailed(e instanceof ApiFailure ? tr.errorText(e.error) : t("common", "couldNotLoad"))); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  if (failed) return <div className="hallmark"><Banner tone="error" icon={<Icons.TriangleAlert aria-hidden />} live>{failed}</Banner></div>;
  if (!state) return <div className="hallmark mx-auto w-full max-w-[40rem]" aria-busy="true"><Group><div className="p-3"><Skeleton lines={3} /></div></Group></div>;
  if (!state.enabled) return <div className="hallmark mx-auto w-full max-w-[40rem] pt-1"><Banner tone="info" icon={<Icons.ShieldCheck aria-hidden />}><span role="status" className="flex flex-col"><b>{m("offTitle")}</b><span className="font-normal">{m("offBody")}</span></span></Banner></div>;
  const ready = user.trim().toLowerCase() === state.username && state.username !== "" && pass.length > 0 && online && !busy;
  async function go() {
    if (!ready) return;
    setBusy(true); setErr(""); setPassErr("");
    try { await api("/data-reset", { method: "POST", body: { username: user, password: pass } }); location.reload(); }   // every session is gone: the app lands on sign-in
    catch (e) {
      setBusy(false);
      if (e instanceof ApiFailure && e.error.message === "wrongEmailOrPassword") { setPassErr(m("wrongPassword")); revealFirstError(); return; }
      setErr(e instanceof ApiFailure ? tr.errorText(e.error) : t("errors", "saveFailed"));
      revealFirstError();
    }
  }
  return (
    <div className="hallmark mx-auto flex w-full max-w-[40rem] flex-col gap-4 pt-1" aria-busy={busy}>
      <Banner tone="error" icon={<Icons.TriangleAlert aria-hidden />}><span role="alert" className="flex flex-col"><b>{m("warningTitle")}</b><span className="font-normal">{m("warningBody")}</span></span></Banner>
      {!online && <Banner tone="warn" icon={<Icons.WifiOff aria-hidden />}>{tr.L("مفيش إنترنت", "You are offline")}</Banner>}
      <Group title={m("title")}>
        <form method="post" id="dr" className="flex flex-col gap-3 p-3" noValidate autoComplete="off" onSubmit={(e) => e.preventDefault()}>
          <div data-k="username">
            <Field label={m("typeUsername", { username: state.username })} htmlFor="f-username">
              <Input id="f-username" dir="ltr" maxLength={100} autoComplete="off" autoCapitalize="none" spellCheck={false} value={user} onChange={(e) => setUser(e.target.value)} className="w-[16rem] max-w-full" />
            </Field>
          </div>
          <div data-k="password" data-err={passErr ? "" : undefined}>
            <Field label={m("password")} htmlFor="f-password" error={passErr || undefined}>
              <Input id="f-password" type="password" maxLength={200} autoComplete="new-password" value={pass} aria-invalid={!!passErr} onChange={(e) => { setPass(e.target.value); setPassErr(""); }} className="w-[16rem] max-w-full" />
            </Field>
          </div>
          {err && <FieldError id="dr-err">{err}</FieldError>}
        </form>
      </Group>
      <ActionBar label={m("reset")} summary={!ready && !busy ? <span className="meta" id="dr-why">{tr.L("اكتب اسم المستخدم مظبوط وكلمة السر (وخليك متصل) عشان الزرار يشتغل", "Type the exact username and the password (and be online) to enable the button")}</span> : undefined}>
        <Button variant="danger" id="dr-go" pending={busy} disabled={!ready} onClick={() => void go()}>{busy ? m("resetting") : m("reset")}</Button>
      </ActionBar>
    </div>
  );
}

export const makeConfig: MakeConfig = (tr): ThingConfig => {
  const { t, L } = tr;
  const m = (k: string, v?: Record<string, string | number>) => t("super-control", k, v as never);
  const c = (k: string) => t("common", k);
  return {
    id: "security",
    title: m("securityPolicy.title"),
    unit: L("سجل", "records"),
    keys: ["super-control/security-policy", "super-control/data-reset", "administration/activity-log"],
    views: [
      {
        id: "policy", label: m("securityPolicy.title"), keys: ["super-control/security-policy"],
        create: [{ form: "policy", label: c("edit") }],
        load: async () => ({ items: [{ id: "policy", ...(await api("/security-policy")) }] }),
        paging: false,
        onRow: (row, h) => h.openForm("policy", row),
        columns: [
          { key: "maxFailedSignIns", label: m("securityPolicy.maxFailedSignIns"), type: "int" },
          { key: "lockMode", label: m("securityPolicy.lockMode"), get: () => m("securityPolicy.lockModeValue") },
          { key: "passwordLength", label: m("securityPolicy.passwordLength"), get: (r) => m("securityPolicy.passwordLengthValue", { min: r.passwordMinLength, max: r.passwordMaxLength }) },
          { key: "inactivityMinutes", label: m("securityPolicy.inactivityMinutes"), type: "int" },
        ],
      },
      {
        id: "reset", label: m("dataReset.title"), keys: ["super-control/data-reset"], create: [],
        load: async () => ({ items: [{ id: "reset", ...(await api("/data-reset")) }] }),
        paging: false,
        onRow: (row, h) => h.openForm("reset", row),
        columns: [
          { key: "id", label: m("dataReset.title"), get: () => m("dataReset.title") },
          { key: "enabled", label: L("الحالة", "Status"), type: "status", get: (r) => (r.enabled ? "on" : "off"), statuses: { on: [L("متاح", "Available"), "warn"], off: [m("dataReset.offTitle"), "off"] } },
        ],
      },
      activityLogView(tr, ["administration/activity-log"]),
    ],
    forms: {
      policy: { display: "page", title: () => m("securityPolicy.title"), fields: [], path: () => "/security-policy", custom: PolicyPage },
      reset: { display: "page", title: () => m("dataReset.title"), fields: [], path: () => "/data-reset", custom: ResetPage },
    },
  };
};

export default function Page() { return <ThingPage make={makeConfig} access={useAccess()} />; }
