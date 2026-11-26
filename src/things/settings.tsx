"use client";
// الإعدادات: administration/settings. ONE stored row (shop identity + invoice footer): GET /settings, PUT /settings with all six fields (not PATCH).
// Ported from docs/nav-preview/app/things/settings.js. Admin and Super admin only. Limits: names 200, address 500, the phone the one phone rule (src/lib/phone.ts), footer 2000; the logo is kept
// to 90,000 characters (dashboard) although the backend would take more. The logo is a data URL inside the row; null removes it.
// shortcut: the shell's header brand is not refreshed after a save (a reload shows it), as in the HTML.
import { FileInput } from "@/components/ui";
import { ActionBar, Banner, Button, Chip, EmptyState, Group, Icons, Skeleton } from "@/components/hallmark";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import type { CustomFormProps, FieldConfig, MakeConfig, Row, ThingConfig } from "@/lib/engine-types";
import { FieldError } from "@/components/fields/FieldError";
import { revealFirstError } from "@/lib/submit-guard";
import { backendFieldErrors } from "@/lib/fields";
import { ThingPage, toast } from "@/components/engine";
import { FormFields, useFieldsForm } from "@/components/fields/useFieldsForm";
import { useAccess } from "./sales-access";
import { useT } from "@/lib/t";
import { useRouter } from "@/i18n/navigation";
import { useLeaveGuard } from "./leave-guard";
import { isPhone, PHONE_LENGTH, phoneDigits } from "@/lib/phone";

const LOGO_MAX = 90_000;
const EDGES = [512, 384, 256, 192, 128];

const readUrl = (file: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(file); });
const loadImage = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("not an image")); i.src = src; });
/** A chosen file becomes the logo to save: an SVG as it is when it fits, any other picture redrawn (PNG, then WebP, then smaller) until it fits. */
async function logoFromFile(file: File): Promise<{ logo: string } | { refused: "logoNotImage" | "logoTooLarge" }> {
  if (!file.type.startsWith("image/")) return { refused: "logoNotImage" };
  let src: string, img: HTMLImageElement;
  try { src = await readUrl(file); img = await loadImage(src); } catch { return { refused: "logoNotImage" }; }
  if (file.type === "image/svg+xml") return src.length <= LOGO_MAX ? { logo: src } : { refused: "logoTooLarge" };
  const w = img.naturalWidth || 1, h = img.naturalHeight || 1;
  for (const edge of EDGES) {
    const k = Math.min(1, edge / Math.max(w, h)), cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
    const cx = cv.getContext("2d"); if (!cx) return { refused: "logoNotImage" };
    cx.drawImage(img, 0, 0, cv.width, cv.height);
    for (const ty of ["image/png", "image/webp"]) { const logo = cv.toDataURL(ty, 0.9); if (logo.startsWith(`data:${ty}`) && logo.length <= LOGO_MAX) return { logo }; }
  }
  return { refused: "logoTooLarge" };
}

function SettingsBody({ tr, saved, onSaved, close }: { tr: CustomFormProps["tr"]; saved: Row; onSaved: (r: Row) => void; close: () => void }) {
  const { t, L } = tr;
  const m = (k: string, v?: Record<string, string>) => t("administration", `settings.${k}`, v);
  const c = (k: string, v?: Record<string, string | number>) => t("common", k, v);
  const tooLong = (n: number) => (v: string) => (v.length > n ? c("fieldErrors.tooLong") : null);
  const fields = useMemo<FieldConfig[]>(() => [
    { name: "shopNameAr", label: m("shopNameAr"), type: "text", required: true, maxLength: 201, placeholder: m("shopNamePlaceholder"), section: m("shopIdentity"), validate: tooLong(200) },
    { name: "shopNameEn", label: m("shopNameEn"), type: "text", required: true, maxLength: 201, placeholder: "[Shop name]", section: m("shopIdentity"), validate: tooLong(200) },
    { name: "address", label: m("address"), type: "text", wide: true, maxLength: 501, placeholder: m("addressPlaceholder"), section: m("shopIdentity"), validate: tooLong(500) },
    { name: "phone", label: m("phone"), type: "text", maxLength: PHONE_LENGTH, help: c("fieldHelp.phone"), section: m("shopIdentity"), validate: (v: string) => (String(v ?? "").trim() === "" || isPhone(v) ? null : c("fieldErrors.phone")) },
    { name: "invoiceFooter", label: m("invoiceFooter"), type: "textarea", wide: true, section: m("printing"), validate: tooLong(2000) },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [tr]);
  const values = useMemo(() => ({ shopNameAr: saved.shopNameAr, shopNameEn: saved.shopNameEn, address: saved.address ?? "", phone: saved.phone ?? "", invoiceFooter: saved.invoiceFooter ?? "" }), [saved]);
  const form = useFieldsForm(fields, values);
  const [logo, setLogo] = useState<string | null>(saved.logo ?? null);
  const [logoName, setLogoName] = useState("");
  const [logoErr, setLogoErr] = useState("");
  const [alert, setAlert] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [logoDirty, setLogoDirty] = useState(false);
  const key = useRef(newSaveKey());
  const fileRef = useRef<HTMLInputElement>(null);
  const dirty = form.formState.isDirty || logoDirty;
  const { leave, dialog } = useLeaveGuard(tr, dirty, close);
  useEffect(() => { const s = form.watch(() => { key.current = newSaveKey(); setNote(c("unsavedChanges")); }); return () => s.unsubscribe(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);

  const shown = form.watch();
  const name = (tr.isAr ? shown.shopNameAr : shown.shopNameEn)?.trim() || m("shopNamePlaceholder");
  const empty = saved.shopNameAr === "" && saved.shopNameEn === "";

  async function pick(file?: File) {
    if (!file) return;
    const r = await logoFromFile(file);
    if ("refused" in r) { setLogoErr(m(r.refused)); revealFirstError(); return; }
    setLogoErr(""); setLogo(r.logo); setLogoName(file.name); setLogoDirty(true); key.current = newSaveKey();
  }
  async function submit() {
    if (!navigator.onLine) { toast(c("offline"), { error: true }); return; }
    setAlert("");
    const v = await form.read();
    if (!v) { setAlert(c("couldNotSave", { count: Object.keys(form.formState.errors).length || 1 })); return; }
    setSaving(true); setNote(c("savingNote"));
    try {
      const row = await api("/settings", { method: "PUT", body: { shopNameAr: v.shopNameAr, shopNameEn: v.shopNameEn, address: v.address || null, phone: String(v.phone ?? "").trim() ? phoneDigits(v.phone) : null, invoiceFooter: v.invoiceFooter || null, logo }, saveKey: key.current });
      key.current = newSaveKey(); toast(m("saved")); onSaved(row);
    } catch (e) {
      setSaving(false); setNote("");
      if (!(e instanceof ApiFailure)) { toast(L("تعذّر الحفظ. حاول مرة أخرى.", "Could not save. Try again."), { error: true }); return; }
      if (!e.unreachable && e.error.message !== "saveInProgress") key.current = newSaveKey();
      const fe = backendFieldErrors(e.error, tr);
      if (Object.keys(fe).length && form.setErrors(fe)) { setAlert(c("couldNotSave", { count: Object.keys(fe).length })); return; }
      toast(tr.errorText(e.error), { error: true });
    }
  }

  return (
    <div className="hallmark flex flex-col gap-4" aria-busy={saving}>
      <div className="flex flex-wrap items-center gap-2">
        <Chip><span className="text-danger">*</span> {c("required")}</Chip>
        {dirty && <Chip tone="amber">{c("unsavedChanges")}</Chip>}
      </div>
      {empty && <Banner tone="info" icon={<Icons.Info aria-hidden />}>{m("emptyNote")}</Banner>}
      {alert && <Banner tone="error" icon={<Icons.TriangleAlert aria-hidden />} live><span id="st-alert">{alert}</span></Banner>}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <form id="st" className="flex min-w-0 flex-col gap-4" noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <Group title={m("logo")}>
            <div className="flex flex-col gap-2 p-3" data-k="logo" data-err={logoErr ? "" : undefined}>
              <div id="logo-box" className="flex flex-wrap items-center gap-3">
                <div className="grid h-[4.5rem] w-40 place-items-center rounded-[10px] bg-fill">{logo ? <img src={logo} alt={m("logoAlt")} className="max-h-[4.5rem] max-w-40 object-contain" /> : <span className="meta">{m("noLogo")}</span>}</div>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="soft" id="logo-pick" icon={<Icons.Upload aria-hidden />} onClick={() => fileRef.current?.click()}>{logo ? m("changeLogo") : m("uploadLogo")}</Button>
                  {logo && <Button size="sm" variant="danger" id="logo-rm" icon={<Icons.Trash2 aria-hidden />} onClick={() => { setLogo(null); setLogoName(""); setLogoDirty(true); key.current = newSaveKey(); }}>{m("removeLogo")}</Button>}
                </div>
                <FileInput ref={fileRef} id="logo-file" accept="image/*" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
              </div>
              {(logoName || logo) && <span className="meta">{logoName ? m("logoChosen", { name: logoName }) : m("logoKept")}</span>}
              <span className="meta">{m("logoHint")}</span>
              {logoErr && <FieldError id="logo-err">{logoErr}</FieldError>}
            </div>
          </Group>
          <FormFields form={form} fields={fields} values={values} />
        </form>
        <div id="st-prev" role="complementary" aria-label={m("previewTitle")} className="lg:sticky lg:top-4">
          <Group title={m("previewTitle")}>
            <div className="flex flex-col items-center gap-1.5 p-4 text-center">
              {logo ? <img src={logo} alt={m("logoAlt")} className="max-h-[4.5rem] max-w-40 object-contain" /> : <span className="meta">{m("logoPlaceholder")}</span>}
              <h2 className="text-title font-semibold text-label">{name}</h2>
              <span className="text-body text-secondary">{shown.address?.trim() || m("addressPlaceholder")}</span>
              {shown.phone?.trim() && <span dir="ltr" className="text-body tabular-nums text-secondary">{m("previewPhone")} {shown.phone.trim()}</span>}
              <span className="meta">{m("previewInvoiceNo")} <span dir="ltr">000001</span></span>
              <p className="meta mt-1">{m("previewNote")}</p>
            </div>
          </Group>
        </div>
      </div>
      <ActionBar label={c("saveChanges")} summary={note ? <span className="meta" id="st-note">{note}</span> : undefined}>
        <Button id="st-cancel" variant="soft" onClick={() => void leave()}>{c("cancel")}</Button>
        <Button variant="primary" id="st-save" pending={saving} disabled={saving} onClick={() => void submit()}>{saving ? c("saving") : c("saveChanges")}</Button>
      </ActionBar>
      {dialog}
    </div>
  );
}

function SettingsPage({ row, close, tr }: CustomFormProps) {
  const qc = useQueryClient();
  const [saved, setSaved] = useState<Row | null>(row && "shopNameAr" in row ? row : null);
  const [failed, setFailed] = useState("");
  const [n, setN] = useState(0);
  useEffect(() => { if (saved) return; api("/settings").then(setSaved).catch((e) => setFailed(e instanceof ApiFailure ? tr.errorText(e.error) : tr.t("common", "couldNotLoad"))); }, [saved, tr, n]);
  if (failed) return <div className="hallmark"><Banner tone="error" icon={<Icons.TriangleAlert aria-hidden />} live action={<Button size="sm" variant="soft" onClick={() => { setFailed(""); setN((x) => x + 1); }}>{tr.L("حاول تاني", "Try again")}</Button>}>{failed}</Banner></div>;
  if (!saved) return <div className="hallmark grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]" aria-busy="true"><Group><div className="p-3"><Skeleton lines={6} /></div></Group><Group><div className="p-3"><Skeleton lines={4} /></div></Group></div>;
  // a saved row is shown again in place (as the HTML did); the list behind refreshes
  return <SettingsBody key={String(saved.updatedAt ?? "")} tr={tr} saved={saved} close={close} onSaved={(r) => { setSaved(r); void qc.invalidateQueries({ queryKey: ["thing", "settings"] }); }} />;
}

export const makeConfig: MakeConfig = (tr): ThingConfig => {
  const { t, L } = tr;
  const m = (k: string) => t("administration", `settings.${k}`);
  return {
    id: "settings",
    title: m("title"),
    unit: L("إعداد", "settings"),
    keys: ["administration/settings"],
    create: [{ form: "edit", label: t("common", "edit") }],
    views: [{
      id: "shop", label: m("formTitle"),
      load: async () => ({ items: [{ id: "shop", ...(await api("/settings")) }] }),
      paging: false,
      onRow: (row, h) => h.openForm("edit", row),
      columns: [
        { key: "shopNameAr", label: m("shopNameAr") },
        { key: "shopNameEn", label: m("shopNameEn"), className: "ltr" },
        { key: "address", label: m("address") },
        { key: "phone", label: m("phone"), render: (r) => (r.phone ? <bdi dir="ltr">{r.phone}</bdi> : "") },
        { key: "logo", label: m("logo"), type: "bool", get: (r) => !!r.logo },
      ],
    }],
    forms: { edit: { display: "page", title: () => m("formTitle"), fields: [], path: () => "/settings", custom: SettingsPage } },
  };
};

export default function Page() {
  const tr = useT(), access = useAccess(), router = useRouter();
  const { t, L } = tr;
  if (access.canOpen && !access.canOpen(["administration/settings"])) return <div className="hallmark pt-1"><EmptyState icon={<Icons.Lock aria-hidden />} title={L("محتاج صلاحية أدمن عشان تفتح الصفحة دي", "You need Admin access to open this page")} /></div>;
  return (
    <div className="hallmark mx-auto flex w-full max-w-[64rem] flex-col gap-4 pt-1">
      <div><h1 className="text-title font-semibold text-label">{t("administration", "settings.title")}</h1><p className="meta">{L("هوية المحل واللي بيتطبع على الفاتورة", "The shop's identity and what prints on the invoice")}</p></div>
      <SettingsPage row={null} reload={() => {}} close={() => router.push("/")} tr={tr} />
    </div>
  );
}
