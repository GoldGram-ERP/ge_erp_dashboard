"use client";
// What a click on a row opens: the record in a side sheet, with Edit, the record actions and Delete.
// Delete marks the row (who and when); it is never worded as a hard delete.
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { RecordConfig, Row } from "@/lib/engine-types";
import { useT } from "@/lib/t";
import { hasAction } from "@/lib/actions";
import { useMe } from "@/lib/session";
import { cellNode } from "./Table";
import { recordActions } from "./record-actions";
import { ActionBar, Button, Chip } from "@/components/hallmark";
import { Icon, Kv, Section, Sheet, toast, useConfirm } from "./ui";

type Props = {
  rec: RecordConfig; full: Row; row: Row;
  onClose: () => void; reload: () => void; openForm: (formId: string, row?: Row | null) => void;
};

export function RecordSheet({ rec, full, row, onClose, reload, openForm }: Props) {
  const tr = useT();
  const { L } = tr;
  const [confirm, dialog] = useConfirm();
  // Deleting is a permission (owner, 2026-11-24): the Delete button and every record action that deletes show only to someone who may delete.
  const { data: me } = useMe();
  const mayDelete = hasAction(me, "delete-records");
  // A deleted record is only read (owner, 2026-11-25): everyone who has the screen may open it, and nobody gets an action on it.
  const { edit, acts, remove } = recordActions(rec, full, mayDelete);
  // The action running (its id), or "delete": every button waits, and the one clicked shows it is working (owner, 2026-12-03).
  const [busyId, setBusyId] = useState<string | null>(null);
  const busy = busyId !== null;
  const deleted = !!full.deletedAt || full.status === "deleted";   // one record action at a time: a second click while one runs does nothing
  const del = useMutation({
    mutationFn: () => api(remove!.path(full), { method: "DELETE" }),
    onSuccess: () => { onClose(); toast(L("تم الحذف", "Deleted")); reload(); },
    onError: (e: any) => toast(tr.errorText(e?.error ?? { message: "deleteFailed" }), { error: true }),
  });

  const sectionTitle = (s: unknown) => (s ? (typeof s === "string" ? s : L((s as any).ar, (s as any).en)) : L("التفاصيل", "Details"));
  let body;
  if (rec.render) body = rec.render(full, row);
  else {
    const secs: { k: string; list: NonNullable<RecordConfig["fields"]> }[] = [];
    for (const f of rec.fields ?? []) {
      const k = sectionTitle(f.section);
      (secs.find((s) => s.k === k) ?? secs[secs.push({ k, list: [] }) - 1]).list.push(f);
    }
    body = secs.map((s) => <Section key={s.k} title={s.k}>{s.list.map((f) => <Kv key={f.label} k={f.label}>{cellNode({ key: f.key ?? "", type: f.type, get: f.get, statuses: f.statuses, render: f.render }, full, tr) || "—"}</Kv>)}</Section>);
  }

  const onDelete = async () => {
    const c = remove!.confirm?.(full) ?? { title: L("حذف هذا السجل؟", "Delete this record?"), text: L("يُعلَّم السجل محذوفًا ويُسجَّل من حذفه ومتى، ويبقى ظاهرًا للقراءة فقط في عرض المحذوفات.", "The record is marked deleted (who and when); it stays visible, read only, under Deleted.") };
    if (busy || del.isPending) return;
    setBusyId("delete");
    try { if (await confirm({ ...c, ok: L("حذف", "Delete"), danger: true })) await del.mutateAsync().catch(() => {}); } finally { setBusyId(null); }
  };

  return (
    <>
      <Sheet title={rec.title(full)} onRequestClose={onClose}>
        {deleted && <div className="eng-state"><Chip tone="carnelian" icon={<Icon name="trash" size={14} />}>{L("محذوف · للقراية بس", "Deleted · read only")}</Chip></div>}
        <div className="sections">{body}</div>
        {(edit || acts.length > 0 || remove) && <ActionBar label={L("أوامر السجل", "Record actions")}>
          {edit && <Button variant="primary" data-edit icon={<Icon name="edit" size={16} />} onClick={() => { onClose(); openForm(rec.edit!, full); }}>{L("تعديل", "Edit")}</Button>}
          {acts.map((a) => (
            <Button key={a.id} variant={a.danger ? "danger" : "soft"} icon={a.icon ? <Icon name={a.icon} size={16} /> : undefined} pending={busyId === a.id} disabled={busy || del.isPending} onClick={async () => {
              if (busy) return;
              setBusyId(a.id);
              try {
                if (a.confirm && !(await confirm({ ...a.confirm, danger: a.danger }))) return;
                await a.run(full, { reload, close: onClose, toast, openForm });
              } catch (e: any) { toast(tr.errorText(e?.error ?? { message: "unexpected" }), { error: true }); } finally { setBusyId(null); }
            }}>{a.label}</Button>
          ))}
          {remove && <Button variant="danger" data-remove icon={<Icon name="trash" size={16} />} pending={del.isPending} disabled={del.isPending || busy} onClick={onDelete}>{L("حذف", "Delete")}</Button>}
        </ActionBar>}
      </Sheet>
      {dialog}
    </>
  );
}
