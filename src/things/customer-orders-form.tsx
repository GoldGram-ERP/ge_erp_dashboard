"use client";
// A customer order, one workspace page (forms.create / forms.edit with display "page" + custom). Backend #226.
// details (branch, date, who records it) -> customer -> what they will buy (an item and a count, or an undefined item) -> a first note -> save.
// With a `row` it is the EDIT of that order: the branch, the date and the number stay; the customer and the items are saved with PUT. The notes and the status have their own buttons on the record.
import { PHONE_LENGTH } from "@/lib/phone";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import type { CustomFormProps, Row } from "@/lib/engine-types";
import { ItemPicker } from "@/components/fields/ItemPicker";
import { DatePicker } from "@/components/fields/DatePicker";
import { backendFieldErrors } from "@/lib/fields";
import { today } from "@/lib/format";
import { useMe } from "@/lib/session";
import { toast } from "@/components/engine";
import { ActionBar, Banner, Button, Chip, Field, Group, Icons, Input, Row as ListRow, Select, TextArea } from "@/components/hallmark";
import { revealFirstError } from "@/lib/submit-guard";
import { allPages, code6 } from "./sales-form-parts";
import { ORDER_LINES_MAX, ORDER_NOTE_MAX, blankOrderLine, readOrderForm, seesEveryOrder, type OrderLineForm } from "./customer-orders-rules";

export default function CustomerOrderForm({ close, reload, tr, row }: CustomFormProps) {
  const { t, L } = tr;
  const { data: me } = useMe();
  const isUser = me?.userType === "user";
  const edit = row?.id ? row : null;                       // a saved order: the form starts with its values
  const fromRequest = Boolean(edit?.priceRequestId);       // made from a price request: a change sends it back there (owner, 2026-11-29)
  const mayPickDate = seesEveryOrder(me);                  // an Admin, the Super admin and a desk-wide role may name an earlier day; anyone else records it for today

  const [branches, setBranches] = useState<Row[]>([]);
  const [items, setItems] = useState<Row[]>([]);
  const [ownBranch, setOwnBranch] = useState("");
  const [branchId, setBranchId] = useState<string>(edit?.branchId ?? me?.branchId ?? "");
  const [date, setDate] = useState<string>(edit ? String(edit.date).slice(0, 10) : today());
  const [customerName, setCustomerName] = useState<string>(edit?.customerName ?? "");
  const [customerPhone, setCustomerPhone] = useState<string>(edit?.customerPhone ?? "");
  const [lines, setLines] = useState<OrderLineForm[]>(
    edit && Array.isArray(edit.lines) && edit.lines.length ? edit.lines.map((l: Row) => ({ itemId: l.itemId ?? "", quantity: String(l.quantity) })) : [blankOrderLine()],
  );
  const [note, setNote] = useState("");
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState("");
  const [saving, setSaving] = useState(false);
  const saveKey = useRef(newSaveKey());
  const touch = () => { saveKey.current = newSaveKey(); setGeneral(""); };

  useEffect(() => {
    (async () => {
      const [i, b] = await Promise.all([allPages("/items", { active: true }).catch(() => []), isUser ? [] : allPages("/branches").catch(() => [])]);
      setItems(i); setBranches(b);
    })();
    if (me?.branchId) api(`/branches/${me.branchId}`).then((b: Row) => setOwnBranch(b.branchName)).catch(() => {});
  }, [me?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  const setLine = (i: number, patch: Partial<OrderLineForm>) => { touch(); setErrs((e) => ({ ...e, [`line${i}Item`]: "", [`line${i}Quantity`]: "", lines: "" })); setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l))); };
  const undefinedLabel = L("غير محدد (العميل لا يعرف بعد)", "Undefined (the customer does not know yet)");

  async function submit() {
    if (saving) return;
    const r = readOrderForm(tr, { customerName, customerPhone, lines }, { itemsRequired: fromRequest });
    const e = { ...r.errors };
    if (!edit && !isUser && !branchId) e.branchId = L("اختر الفرع.", "Pick the branch.");
    setErrs(e);
    if (!r.payload || Object.keys(e).length > 0) { setGeneral(t("common", "couldNotSave", { count: Object.keys(e).length })); revealFirstError(); return; }
    setSaving(true);
    const body = {
      ...r.payload,
      // an edit never changes the branch or the date; a User never names the branch (their own is used) and records it for today unless they may name a day
      ...(edit ? {} : { ...(isUser ? {} : { branchId }), ...(mayPickDate ? { date } : {}), ...(note.trim() ? { note: note.trim() } : {}) }),
    };
    try {
      const saved = await api(edit ? `/customer-orders/${edit.id}` : "/customer-orders", { method: edit ? "PUT" : "POST", body, saveKey: saveKey.current });
      saveKey.current = newSaveKey();
      toast(saved.returnedRequestNumber
        ? L(`رجع الطلب رقم ${code6(saved.returnedRequestNumber)} لقيد الانتظار عند المحاسب`, `Request ${code6(saved.returnedRequestNumber)} is pending with the accountant again`)
        : L(`تم حفظ الطلب رقم ${code6(saved.orderNumber)}`, `Order ${code6(saved.orderNumber)} saved`));
      reload();
    } catch (error) { setSaving(false); refusal(error); }
  }

  function refusal(error: unknown) {
    if (!(error instanceof ApiFailure)) { setGeneral(L("حدث خطأ. حاول مرة أخرى.", "Something went wrong. Try again.")); return; }
    const texts = backendFieldErrors(error.error, tr), e: Record<string, string> = {};
    let gen = "";
    for (const f of ((error.error.fields ?? []) as { field: string; message?: string }[])) {
      const m = /^lines\.(\d+)\.(itemId|quantity)$/.exec(f.field);
      if (m) e[`line${m[1]}${m[2] === "itemId" ? "Item" : "Quantity"}`] = f.message === "duplicateItem" ? L("هذا الصنف مضاف بالفعل.", "This item is already added.") : (texts[f.field] ?? L("غير صالح.", "Not valid."));
      else if (f.field === "lines") e.lines = L("أضف صنفًا واحدًا على الأقل.", "Add at least one item.");
      else if (["branchId", "date", "customerName", "customerPhone", "note"].includes(f.field)) e[f.field] = texts[f.field];
      else gen = texts[f.field] ?? tr.errorText(error.error);
    }
    if (!Object.keys(e).length && !gen) gen = tr.errorText(error.error);   // no field named: say it once
    setErrs(e); setGeneral(gen); revealFirstError();
  }

  // ── draw (Hallmark kit, the sales invoice's pattern: white cards with group labels, facts as rows, Save in the floating bar) ──
  const errLine = (x: ReactNode) => <p role="alert" data-field-error className="text-meta font-medium text-danger">{x}</p>;
  const fact = (k: ReactNode, v: ReactNode, id?: string) => <ListRow label={k}><span id={id} className="block text-end text-label">{v === "" || v === null || v === undefined ? "—" : v}</span></ListRow>;
  const textBox = (name: "customerPhone" | "customerName", label: string, value: string, set: (v: string) => void, ltr: boolean, maxLength: number) => (
    <div className={ltr ? "w-48 max-w-full" : "w-64 max-w-full"} data-k={name} data-err={errs[name] ? "" : undefined}>
      <Field label={label} htmlFor={`f-${name}`} error={errs[name] || undefined}>
        <Input id={`f-${name}`} name={name} value={value} maxLength={maxLength} autoComplete="off" aria-invalid={!!errs[name]} dir={ltr ? "ltr" : undefined} className={`w-full${ltr ? " text-end tabular-nums" : ""}`}
          onChange={(ev) => { touch(); set(ev.target.value); setErrs((e) => ({ ...e, [name]: "" })); }} />
      </Field>
    </div>
  );

  return (
    <form id="co" className="hallmark" noValidate aria-busy={saving} onSubmit={(ev) => { ev.preventDefault(); void submit(); }}>
      <div id="banners" className="mb-3 grid gap-2 empty:hidden">{general && <div data-field-error><Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />} live><b>{general}</b></Banner></div>}
        {fromRequest && <div id="co-returns"><Banner tone="warn" icon={<Icons.TriangleAlert aria-hidden />}>{L(`أي تعديل هتحفظه هيشيل طلب العميل ده، ويرجّع طلب الموافقة رقم ${code6(edit?.priceRequestNumber)} لقيد الانتظار عند المحاسب.`, `Saving a change removes this customer order and makes approval request ${code6(edit?.priceRequestNumber)} pending with the accountant again.`)}</Banner></div>}</div>
      <div className="grid max-w-[920px] gap-4 pb-4">
        <Group title={edit ? <span className="flex items-center gap-2">{t("common", "edit")} <Chip><span dir="ltr">{code6(edit.orderNumber)}</span></Chip></span> : L("بيانات الطلب", "Order details")}>
          <p className="meta px-3 pt-3">{L("سجّل العميل اللي اتصل وقال إنه جاي يشتري، وإيه اللي ناوي يشتريه (أو صنف غير محدد لو لسه مش عارف).", "Record the customer who phoned to say they are coming, and what they plan to buy (or an undefined item if they do not know yet).")}</p>
          <div className="flex flex-wrap items-start gap-4 p-3">
            <div className="w-56 max-w-full" data-k="branchId" data-err={errs.branchId ? "" : undefined}>
              <Field label={`${L("الفرع", "Branch")} *`} htmlFor="branchId" error={errs.branchId || undefined}>
                {isUser || edit
                  ? <output id="branchId" className="block"><Chip>{(edit ? (edit.branchName ?? "") : ownBranch) || "—"}</Chip></output>
                  : <Select id="branchId" options={branches.map((b) => ({ value: String(b.id), label: b.branchName }))} value={branchId} invalid={!!errs.branchId} placeholder={L("اختار الفرع", "Choose the branch")} onChange={(v) => { touch(); setBranchId(v); }} />}
              </Field></div>
            <div className="w-44 max-w-full [&_input]:h-8 [&_input]:rounded-full [&_input]:bg-fill [&_input]:px-3.5" data-k="date" data-err={errs.date ? "" : undefined}>
              <Field label={`${L("التاريخ", "Date")} *`} htmlFor="f-date" error={errs.date || undefined}>
                <DatePicker id="f-date" name="date" value={date} onChange={(v) => { touch(); setDate(v || date); }} disabled={!mayPickDate || Boolean(edit)} required />
              </Field></div>
            <div className="grid gap-1">
              <span className="text-meta font-medium text-secondary" id="seller-l">{L("المسجّل", "Recorded by")}</span>
              <output id="seller" aria-labelledby="seller-l" className="flex min-h-8 items-center"><Chip>{(edit ? (edit.sellerName ?? "") : (me?.name ?? "")) || "—"}</Chip></output>
            </div>
          </div>
        </Group>

        <div id="sec-customer"><Group title={L("العميل", "Customer")}>
          <div className="flex flex-wrap items-start gap-3 p-3">
            {textBox("customerPhone", `${L("رقم الموبايل", "Phone")} *`, customerPhone, setCustomerPhone, true, PHONE_LENGTH)}
            {textBox("customerName", `${L("اسم العميل", "Customer name")} *`, customerName, setCustomerName, false, 100)}
          </div>
        </Group></div>

        <div id="sec-items"><Group title={<span>{L("اللي ناوي يشتريه", "What they will buy")} <span className="meta">{fromRequest ? L("اختار الصنف والعدد.", "Pick the item and the count.") : L("اختار الصنف والعدد، أو سيب الصنف فاضي لو العميل لسه مش عارف.", "Pick the item and the count, or leave the item empty when the customer does not know yet.")}</span></span>}
          action={<Button size="sm" variant="soft" className="co-add" data-addline icon={<Icons.Plus aria-hidden />} aria-disabled={lines.length >= ORDER_LINES_MAX} onClick={() => { if (lines.length < ORDER_LINES_MAX) { touch(); setLines((ls) => [...ls, blankOrderLine()]); } }}>{L("ضيف صنف", "Add an item")}</Button>}>
          <div data-k="lines">
            {lines.map((l, i) => (
              <div className="flex flex-wrap items-start gap-3 border-t border-line px-3 py-3 first:border-t-0" data-line={i} key={i}>
                <div className="w-64 max-w-full" data-k={`line${i}Item`} data-err={errs[`line${i}Item`] ? "" : undefined}>
                  <Field label={L(`الصنف ${i + 1}`, `Item ${i + 1}`)} htmlFor={`it${i}`} error={errs[`line${i}Item`] || undefined}>
                    <ItemPicker id={`it${i}`} name={`it${i}`} items={items} value={l.itemId} placeholder={fromRequest ? L("اختار", "Choose") : undefinedLabel} onChange={(v) => setLine(i, { itemId: v })} />
                  </Field>
                  {!fromRequest && l.itemId !== "" && <div className="mt-1"><Button size="sm" variant="soft" data-undefined={i} onClick={() => setLine(i, { itemId: "" })}>{L("خليه غير محدد", "Make it undefined")}</Button></div>}
                </div>
                <div data-k={`line${i}Quantity`} data-err={errs[`line${i}Quantity`] ? "" : undefined}>
                  <Field label={`${L("العدد", "Count")} *`} htmlFor={`iq${i}`} error={errs[`line${i}Quantity`] || undefined}>
                    <Input id={`iq${i}`} data-q={i} dir="ltr" inputMode="numeric" maxLength={3} autoComplete="off" value={l.quantity} aria-invalid={!!errs[`line${i}Quantity`]} className="!w-20 text-end tabular-nums" onChange={(ev) => setLine(i, { quantity: ev.target.value })} />
                  </Field>
                </div>
                {lines.length > 1 && <div className="co-rm ms-auto self-center"><Button size="sm" variant="quiet" iconOnly data-rmline={i} label={L(`شيل الصنف ${i + 1}`, `Remove item ${i + 1}`)} icon={<Icons.Trash2 aria-hidden />} onClick={() => { touch(); setErrs({}); setLines((ls) => ls.filter((_, j) => j !== i)); }} /></div>}
              </div>
            ))}
            {errs.lines && <div className="px-3 pb-3">{errLine(errs.lines)}</div>}
          </div>
        </Group></div>

        {!edit && (
          <div id="sec-note"><Group title={L("ملاحظة (اختياري)", "Note (optional)")}>
            <div className="p-3" data-k="note" data-err={errs.note ? "" : undefined}>
              <Field label={L("أول ملاحظة على الطلب", "The first note on the order")} htmlFor="co-note" error={errs.note || undefined}
                hint={L("تقدر تضيف ملاحظات تانية بعد الحفظ، وكل ملاحظة بتتسجل باسم اللي كتبها ووقتها.", "You can add more notes after saving; each one keeps who wrote it and when.")}>
                <TextArea id="co-note" value={note} maxLength={ORDER_NOTE_MAX} className="w-full max-w-xl" onChange={(ev) => { touch(); setNote(ev.target.value); }} />
              </Field>
            </div>
          </Group></div>
        )}
        {edit && <Group>{fact(L("الملاحظات والحالة", "Notes and status"), <span className="meta">{L("ليهم زراير على الطلب نفسه.", "They have their own buttons on the order.")}</span>)}</Group>}
      </div>

      <ActionBar label={L("حفظ الطلب", "Save the order")}>
        <Button id="co-cancel" variant="soft" onClick={close}>{L("إلغاء", "Cancel")}</Button>
        <Button variant="primary" type="submit" id="co-save" pending={saving} icon={<Icons.Check aria-hidden />}>{saving ? L("جارٍ الحفظ…", "Saving…") : L("احفظ الطلب", "Save the order")}</Button>
      </ActionBar>
    </form>
  );
}
