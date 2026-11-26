"use client";
// Reprint label (sales/pieces form): one piece code, or a range of numeric codes, a template and a layout.
// POST /reprint-label (Idempotency-Key) records one "reprint" activity row and answers the labels; nothing else changes.
// Ported from docs/nav-preview/app/things/sales-reprint-form.js. Labels as the dashboard prints them: "tag" = 38 x 12.5 mm per page, "a4" = 5 x 13 labels of 38.1 x 21.2 mm.
// The QR symbol is a real, scannable QR code of the piece code (src/lib/qr.ts); the Code 128 bars stay a labelled box (shortcut: draw them with JsBarcode when a barcode label is needed).
import { useEffect, useRef, useState } from "react";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import type { CustomFormProps, Row } from "@/lib/engine-types";
import { backendFieldErrors } from "@/lib/fields";
import { latinNumber } from "@/lib/format";
import { toast } from "@/components/engine";
import { Combobox } from "@/components/ui";
import { ActionBar, Banner, Button, Chip, Field, Group, Icons, Input, Segmented, Select } from "@/components/hallmark";
import { fe, pieceChoices, readPieceCode } from "./sales-form-parts";
import { LAYOUT_KEY } from "@/components/ui/LabelSheet";
import { LabelPreviewSheet, printLabels } from "@/components/ui/label-print";
import { revealFirstError } from "@/lib/submit-guard";

export function ReprintForm({ tr }: CustomFormProps) {
  const { t, L } = tr;
  const rl = (k: string) => t("gold-sales", `reprintLabel.${k}`);
  const pc = (k: string, v?: Record<string, string>) => t("gold-accounts", `purchaseCoding.${k}`, v);
  const [templates, setTemplates] = useState<Row[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [layout, setLayout] = useState<"tag" | "a4">("tag");
  const [code, setCode] = useState("");
  const [fromCode, setFromCode] = useState("");
  const [toCode, setToCode] = useState("");
  const [choices, setChoices] = useState<Row[]>([]);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState("");
  const [labels, setLabels] = useState<Row[] | null>(null);
  const [saving, setSaving] = useState(false);
  const saveKey = useRef(newSaveKey());
  const touch = () => { saveKey.current = newSaveKey(); };

  useEffect(() => {
    setLayout(localStorage.getItem(LAYOUT_KEY) === "a4" ? "a4" : "tag");
    api("/reprint-label/templates").then((r) => { const items: Row[] = r.items ?? []; setTemplates(items); setTemplateId(items[0]?.id ?? ""); }).catch(() => { /* the list stays empty: the field says required */ });
  }, []);
  useEffect(() => {
    if (code.trim().length < 2) return;
    const h = setTimeout(() => { pieceChoices(code, { state: "available" }).then(setChoices).catch(() => { /* a convenience */ }); }, 250);
    return () => clearTimeout(h);
  }, [code]);

  async function submit() {
    if (saving) return;
    if (!navigator.onLine) { toast(t("common", "offline"), { error: true }); return; }
    const e: Record<string, string> = {}, from = fromCode.trim(), to = toCode.trim();
    if (!templateId) e.labelTemplateId = fe(tr, "required");
    let body: Row | undefined;
    if (code.trim()) { const r = readPieceCode(tr, code); if (r.error) e.pieceCode = r.error; else body = { pieceCode: r.code }; }       // the piece code wins when both are filled
    else if (from) {
      const f = /^\d{1,12}$/.test(latinNumber(from)) ? Number(latinNumber(from)) : undefined;
      const e2 = to === "" ? f : /^\d{1,12}$/.test(latinNumber(to)) ? Number(latinNumber(to)) : undefined;
      if (f === undefined) e.fromCode = fe(tr, "required");
      if (to !== "" && e2 === undefined) e.toCode = fe(tr, "invalid");
      else if (f !== undefined && e2 !== undefined && (e2 < f || e2 - f >= 500)) e.toCode = fe(tr, "invalid");        // 500 codes at most, in order (the backend refuses too)
      if (f !== undefined && e2 !== undefined && !e.toCode) body = { fromCode: f, ...(to !== "" ? { toCode: e2 } : {}) };
    } else { e.pieceCode = fe(tr, "required"); e.fromCode = fe(tr, "required"); }
    setErrs(e);
    if (Object.keys(e).length || !body) { revealFirstError(); return; }
    setSaving(true); setBanner("");
    try {
      const r = await api("/reprint-label", { method: "POST", body: { ...body, labelTemplateId: templateId, layout }, saveKey: saveKey.current });
      saveKey.current = newSaveKey();
      localStorage.setItem(LAYOUT_KEY, r.layout ?? layout);
      setLabels((r.pieces ?? []).map((p: Row) => ({ pieceCode: p.pieceCode, labelKind: p.labelKind, itemName: p.itemName, categoryName: p.categoryName, karat: p.karat, weight: p.weight, tagPrice: p.tagPrice })));
    } catch (err) {
      const texts = err instanceof ApiFailure ? backendFieldErrors(err.error, tr) : {};
      const named = Object.fromEntries(Object.entries(texts).filter(([k]) => ["pieceCode", "fromCode", "toCode", "labelTemplateId", "layout"].includes(k)));
      if (Object.keys(named).length) setErrs(named as Record<string, string>);
      else setBanner(err instanceof ApiFailure ? (err.status === 404 ? `${rl("notFoundTitle")}. ${rl("notFoundBody")}` : tr.errorText(err.error)) : L("حدث خطأ. حاول مرة أخرى.", "Something went wrong. Try again."));
      revealFirstError();
    } finally { setSaving(false); }
  }
  const pickLayout = (v: string) => { touch(); const l = v === "a4" ? "a4" : "tag"; setLayout(l); localStorage.setItem(LAYOUT_KEY, l); };
  const print = () => { if (labels) printLabels(tr, labels, layout); };
  // ── draw (Hallmark kit, the sales invoice's pattern: white cards with group labels, the finalizing action in the floating bar) ──
  const hasCode = code.trim() !== "";

  return (
    <div className="hallmark">
      <form id="rp" noValidate aria-busy={saving} onSubmit={(ev) => { ev.preventDefault(); submit(); }}>
        <div id="banners" className="mb-3 grid gap-2 empty:hidden">{banner && <div data-field-error><Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />} live><b>{banner}</b></Banner></div>}</div>
        <div className="grid max-w-[920px] gap-4 pb-4" id="grid">
          <Group title={L("القطع", "Pieces")}>
            <div className="grid gap-3 p-3">
              <div data-k="pieceCode" data-err={errs.pieceCode ? "" : undefined}>
                <Field label={rl("pieceCode")} htmlFor="pc" error={errs.pieceCode}>
                  <div className="w-64 max-w-full [&_input]:h-8 [&_input]:w-full [&_input]:rounded-full [&_input]:bg-fill [&_input]:px-3.5 [&_input]:text-body">{/* the shared piece-code Combobox (free typing + suggestions), drawn as a kit field */}
                    <Combobox id="pc" dir="ltr" mono maxLength={40} value={code} onChange={(v) => { touch(); setCode(v); }}
                      options={choices.map((p) => ({ text: p.pieceCode, hint: `${p.itemNickname ?? p.itemName ?? ""} · ${p.karat ?? ""}` }))} />
                  </div>
                </Field>
              </div>
              <span className="meta">{rl("orRange")}</span>
              <div className={`flex flex-wrap items-start gap-3${hasCode ? " opacity-60" : ""}`}>
                {(["fromCode", "toCode"] as const).map((name) => (
                  <div key={name} className="w-40 max-w-full" data-k={name} data-err={errs[name] ? "" : undefined}>
                    <Field label={rl(name)} htmlFor={`f-${name}`} error={errs[name]}>
                      <Input id={`f-${name}`} name={name} dir="ltr" inputMode="numeric" maxLength={12} autoComplete="off" value={name === "fromCode" ? fromCode : toCode} aria-invalid={!!errs[name]} className="w-full text-end tabular-nums"
                        onChange={(ev) => { touch(); (name === "fromCode" ? setFromCode : setToCode)(ev.target.value); }} />
                    </Field>
                  </div>
                ))}
              </div>
              {hasCode && (fromCode.trim() || toCode.trim()) && <Chip>{L("الكود بيكسب لو الاتنين مكتوبين", "The piece code wins when both are filled")}</Chip>}
            </div>
          </Group>

          <Group title={L("الطباعة", "Printing")}>
            <div className="flex flex-wrap items-start gap-4 p-3">
              <div className="w-56 max-w-full" data-k="labelTemplateId" data-err={errs.labelTemplateId ? "" : undefined}>
                <Field label={`${rl("labelTemplate")} *`} htmlFor="labelTemplateId" error={errs.labelTemplateId}>
                  <Select id="labelTemplateId" options={templates.map((x) => ({ value: String(x.id), label: String(x.name) }))} value={templateId} invalid={!!errs.labelTemplateId} placeholder={L("اختار القالب", "Choose the template")} onChange={(v) => { touch(); setTemplateId(v); }} />
                </Field>
              </div>
              <div data-k="layout" data-err={errs.layout ? "" : undefined}>
                <Field label={`${rl("layout")} *`} error={errs.layout}>
                  <Segmented size="sm" label={rl("layout")} value={layout} onChange={pickLayout} options={[{ value: "tag", label: <span id="layout">{pc("layoutTag")}</span> }, { value: "a4", label: pc("layoutA4") }]} />
                </Field>
              </div>
            </div>
          </Group>

          {labels && (
            <div id="result">
              <Group title={<span>{rl("print")} <span className="meta">{pc("labelCount", { count: String(labels.length) })}</span></span>}>
                {labels.length === 0 ? <div className="meta px-3 py-3">{L("مفيش ليبلز للطباعة.", "No labels to print.")}</div>
                  : <div data-labels data-print-labels className="m-3 flex max-h-[60vh] flex-wrap gap-2.5 overflow-auto rounded-xl bg-fill p-3">
                    <LabelPreviewSheet labels={labels} layout={layout} tr={tr} />
                  </div>}
              </Group>
            </div>
          )}
        </div>

        <ActionBar label={rl("print")}>
          {labels && labels.length > 0 && <Button variant="soft" data-print icon={<Icons.Printer aria-hidden />} onClick={print}>{t("common", "print")}</Button>}
          <Button type="submit" variant="primary" id="go" pending={saving} icon={<Icons.Check aria-hidden />}>{rl("print")}</Button>
        </ActionBar>
      </form>
    </div>
  );
}
