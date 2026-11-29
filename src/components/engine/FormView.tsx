"use client";
// A create/edit form as a side sheet (default) or a full page (display "page"; `custom` brings its own UI).
// Save: offline guard, validation (shared rules), one Idempotency-Key per attempt (renewed when the person edits), backend refusals mapped to fields.
import { useEffect, useMemo, useRef } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import type { FormConfig, Row } from "@/lib/engine-types";
import { backendFieldErrors } from "@/lib/fields";
import { useT } from "@/lib/t";
import { FormFields, useFieldsForm } from "../fields/useFieldsForm";
import { ActionBar, Button } from "@/components/hallmark";
import { Icon, Sheet, toast, useConfirm } from "./ui";

type Props = { thingTitle: string; form: FormConfig; row: Row | null; onClose: () => void; onSaved: (answer: any) => void; onOpen?: (row: Row) => void };

function useSave({ form, row, onSaved, onClose, onOpen }: Pick<Props, "form" | "row" | "onSaved" | "onClose" | "onOpen">) {
  const tr = useT();
  const { t, L } = tr;
  const values = useMemo(() => (form.load ? form.load(row) : (row ?? {})), [form, row]);
  const fields = form.fields;
  const f = useFieldsForm(fields, values);
  const saveKey = useRef(newSaveKey());
  useEffect(() => { const s = f.watch(() => { saveKey.current = newSaveKey(); }); return () => s.unsubscribe(); }, [f]);   // edited: a new attempt, a new key
  const dirty = f.formState.isDirty;
  const going = useRef(false);
  const mutation = useMutation({
    onSettled: () => { going.current = false; },
    mutationFn: (body: unknown) => api(form.path(row), { method: form.method ?? (row ? "PATCH" : "POST"), body, saveKey: saveKey.current }),
    onSuccess: async (answer) => {
      toast(L("تم الحفظ", "Saved"));
      await form.afterSave?.(answer, { toast: (m) => toast(m), row, open: (r) => onOpen?.(r) });
      onClose(); onSaved(answer);
    },
    onError: (e) => {
      if (e instanceof ApiFailure) {
        if (!e.unreachable && e.error.message !== "saveInProgress") saveKey.current = newSaveKey();   // a refusal is final for this content
        const fe = backendFieldErrors(e.error, tr);
        if (Object.keys(fe).length && f.setErrors(fe)) return;
        toast(tr.errorText(e.error), { error: true });
      } else toast(L("حدث خطأ. حاول مرة أخرى.", "Something went wrong. Try again."), { error: true });
    },
  });
  const submit = async () => {
    if (going.current) return;   // Enter or a second click while the first Save validates or runs
    going.current = true;
    if (typeof navigator !== "undefined" && !navigator.onLine) { toast(t("common", "offline"), { error: true }); going.current = false; return; }   // no save without a connection
    const v = await f.read();
    if (!v) { going.current = false; return; }
    mutation.mutate(form.toPayload ? form.toPayload(v, row) : v);
  };
  // form.onReady: live raw values for derived display fields (e.g. the 24K price follows the sell price)
  useEffect(() => {
    if (!form.onReady) return;
    return form.onReady({
      watch: (cb) => { cb(f.getValues()); const s = f.watch((raw, info) => cb(raw, info.name)); return () => s.unsubscribe(); },
      setValue: (n, raw) => f.setValue(n, raw),
      values,
    }, row) || undefined;
  }, [f, form, row, values]);
  return { f, values, dirty, saving: mutation.isPending, submit };
}

const titleOf = (form: FormConfig, row: Row | null) => (typeof form.title === "function" ? form.title(row) : (form.title ?? form.label ?? ""));

export function FormSheet(props: Props) {
  const { L, t } = useT();
  const { form, row, onClose } = props;
  const { f, values, dirty, saving, submit } = useSave(props);
  const [confirm, dialog] = useConfirm();
  const request = async () => {
    if (!dirty || await confirm({ title: t("common", "unsaved.title"), text: t("common", "unsaved.body"), ok: t("common", "unsaved.leave"), cancel: t("common", "unsaved.keepEditing"), danger: true })) onClose();
  };
  return (
    <>
      <Sheet title={titleOf(form, row)} onRequestClose={request}>
        {form.note && <div className="note">{form.note}</div>}
        <form id="form" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <FormFields form={f} fields={form.fields} values={values} />
        </form>
        {/* Save is a finalizing action: the floating ActionBar at the sheet's bottom (owner, 2026-11-26) */}
        <ActionBar label={L("الحفظ", "Save")}>
          <Button variant="soft" id="cancel" onClick={request}>{L("إلغاء", "Cancel")}</Button>
          <Button variant="primary" id="save" pending={saving} disabled={saving} aria-busy={saving || undefined} onClick={submit}>{saving ? L("جارٍ الحفظ…", "Saving…") : L("حفظ", "Save")}</Button>
        </ActionBar>
      </Sheet>
      {dialog}
    </>
  );
}

function PlainPage(props: Props) {
  const { L } = useT();
  const { form, row, onClose } = props;
  const { f, values, saving, submit } = useSave(props);
  return (
    <>
      <form id="form" className="eng-form" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {form.note && <div className="note">{form.note}</div>}
        <FormFields form={f} fields={form.fields} values={values} />
      </form>
      <ActionBar label={L("الحفظ", "Save")}>
        <Button variant="soft" id="cancel" onClick={onClose}>{L("إلغاء", "Cancel")}</Button>
        <Button variant="primary" id="save" pending={saving} disabled={saving} aria-busy={saving || undefined} onClick={submit}>{saving ? L("جارٍ الحفظ…", "Saving…") : L("حفظ", "Save")}</Button>
      </ActionBar>
    </>
  );
}

/** A big flow gets the whole workspace: `custom` draws it; `fields` draw a plain page form. */
export function FormPage(props: Props) {
  const tr = useT();
  const { form, row, onClose, thingTitle, onSaved } = props;
  const Custom = form.custom;
  // A by-id page opened from its address has only the id: read the row once, so the title shows its number (heading and tab).
  const stub = Boolean(form.byId && row?.id && Object.keys(row).length === 1);
  const loaded = useQuery<Row>({ queryKey: ["form-title-row", form.path(row), row?.id], enabled: stub, staleTime: 60_000, queryFn: () => api(`${form.path(row)}/${row!.id}`) });
  const titleRow = stub ? loaded.data ?? null : row;
  return (
    <div className="flex flex-col gap-3">
      {/* Back is a pill with an arrow toward the list (owner, 2026-11-26), never a breadcrumb link. */}
      {!form.ownBack && <button type="button" className="back" id="back" onClick={onClose}><Icon name="arrow-back" />{thingTitle}</button>}
      <div className="eng-head"><h1 className="eng-title">{stub && !loaded.data ? " " : titleOf(form, titleRow)}</h1></div>
      <div id="page">{Custom ? <Custom row={row} tr={tr} close={onClose} reload={() => { onClose(); onSaved(undefined); }} /> : <PlainPage {...props} />}</div>
    </div>
  );
}
