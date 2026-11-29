"use client";
import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { ActionBar, Banner, Button, ButtonLink, Field, Group, Icons, Input } from "@/components/hallmark";
import { api, ApiFailure, newSaveKey } from "@/lib/api";
import { toast } from "@/lib/toast";
import { revealFirstError } from "@/lib/submit-guard";

// POST /access/change-password {currentPassword,newPassword} -> 204; same rules and messages as the mockup's account page.
const NAMES = ["currentPassword", "newPassword", "confirmPassword"] as const;

export function ChangePassword({ forced = false }: { forced?: boolean }) {
  const a = useTranslations("access.password");
  const rules = useTranslations("access.passwordRules");
  const sign = useTranslations("access.signIn");
  const app = useTranslations("app");
  const qc = useQueryClient();
  const [v, setV] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [fail, setFail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [key, setKey] = useState(newSaveKey);
  const set = (n: string, val: string) => { setV((o) => ({ ...o, [n]: val })); setErrs((o) => ({ ...o, [n]: "" })); setKey(newSaveKey()); };

  const n = v.newPassword;
  // A forced change (first sign-in or a temporary password) has no current password: POST /access/forced-password-change {newPassword}.
  const names = forced ? NAMES.filter((x) => x !== "currentPassword") : NAMES;
  const checks: [string, boolean][] = [
    [rules("length"), n.length >= 8 && n.length <= 128],
    ...(forced ? [] : [[rules("differs"), n !== "" && n !== v.currentPassword] as [string, boolean]]),
    [rules("matches"), v.confirmPassword !== "" && v.confirmPassword === n],
  ];
  const label = { currentPassword: a("currentPassword"), newPassword: a("newPassword"), confirmPassword: a("confirmPassword") };

  async function save(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!forced && !v.currentPassword.trim()) er.currentPassword = a("errors.required");
    if (!n.trim()) er.newPassword = a("errors.required");
    else if (n.length < 8) er.newPassword = a("errors.tooShort");
    else if (n.length > 128) er.newPassword = a("errors.tooLong");
    else if (!forced && n === v.currentPassword) er.newPassword = a("errors.sameAsCurrent");
    if (!v.confirmPassword) er.confirmPassword = a("errors.required");
    else if (v.confirmPassword !== n) er.confirmPassword = a("errors.mismatch");
    setErrs(er); setFail("");
    if (Object.keys(er).length) { revealFirstError(); return; }
    setBusy(true);
    try {
      await api(forced ? "/access/forced-password-change" : "/access/change-password", { method: "POST", body: forced ? { newPassword: n } : { currentPassword: v.currentPassword, newPassword: n }, saveKey: key });
      setDone(true); setKey(newSaveKey()); setV({ currentPassword: "", newPassword: "", confirmPassword: "" }); toast(a("saved"));
      if (forced) { await qc.invalidateQueries({ queryKey: ["me"] }); window.location.reload(); }
    } catch (x) {
      if (!(x instanceof ApiFailure)) setFail(a("failed"));
      else if (x.unreachable) setFail(a("unreachable"));
      else {
        const f = x.error?.fields, list: string[] = Array.isArray(f) ? f.map((i) => i.field ?? i.name) : Object.keys(f ?? {});
        const fe: Record<string, string> = {};
        if (list.includes("currentPassword")) fe.currentPassword = a("errors.currentWrong");
        if (list.includes("newPassword")) fe.newPassword = a("errors.sameAsCurrent");
        if (Object.keys(fe).length) setErrs(fe); else setFail(a("failed"));
      }
      revealFirstError();
    } finally { setBusy(false); }
  }
  return (
    <div className={forced ? "hallmark mx-auto flex w-full max-w-[32rem] flex-col gap-4 pt-6" : "hallmark flex flex-col gap-3"}>
      {forced ? <h1 className="text-title font-semibold text-label">{app("mustChange")}</h1> : null}
      {done && !forced ? <Banner tone="ok" icon={<Icons.CircleCheck aria-hidden />} live action={<ButtonLink href="/" size="sm" variant="soft">{a("toHome")}</ButtonLink>}>{a("saved")}</Banner> : null}
      <form method="post" id="pwf" onSubmit={save} noValidate aria-busy={busy} className="flex flex-col gap-3">
        <Group title={forced ? undefined : a("title")}>
          <div className="flex flex-col gap-3 p-3">
            <p className="meta">{a("sub")}</p>
            {names.map((name) => (
              <div key={name} data-err={errs[name] ? "" : undefined}>
                <Field label={label[name]} htmlFor={`f-${name}`} error={errs[name] || undefined}>
                  <span className="flex items-center gap-1.5">
                    <Input id={`f-${name}`} name={name} type={shown[name] ? "text" : "password"} value={v[name]} onChange={(e) => set(name, e.target.value)} autoComplete={name === "currentPassword" ? "current-password" : "new-password"} dir="ltr" className="w-[16rem] min-w-0 max-w-full text-start" aria-invalid={!!errs[name]} aria-describedby={errs[name] ? `e-${name}` : undefined} />
                    <Button size="md" variant="soft" iconOnly label={shown[name] ? sign("hidePassword") : sign("showPassword")} aria-pressed={!!shown[name]} icon={shown[name] ? <Icons.EyeOff aria-hidden /> : <Icons.Eye aria-hidden />} onClick={() => setShown((s) => ({ ...s, [name]: !s[name] }))} />
                  </span>
                </Field>
              </div>
            ))}
          </div>
        </Group>
        <div id="pw-rules"><Group title={rules("title")}>
          <div id="pw-rules-list" className="flex flex-col gap-1 p-3">{checks.map(([txt, ok]) => <span key={txt} className={`flex items-center gap-2 text-body ${ok ? "text-malachite" : "text-secondary"}`}>{ok ? <Icons.CircleCheck aria-hidden className="size-4" /> : <Icons.Circle aria-hidden className="size-4" />} {txt} <span className="sr-only">{ok ? rules("met") : rules("unmet")}</span></span>)}</div>
        </Group></div>
        {fail ? <Banner tone="error" icon={<Icons.TriangleAlert aria-hidden />} live><span id="pw-err">{fail}</span></Banner> : null}
        <ActionBar label={a("save")}>
          <Button variant="primary" id="pw-save" type="submit" pending={busy} disabled={busy}>{busy ? a("saving") : a("save")}</Button>
        </ActionBar>
      </form>
    </div>
  );
}
