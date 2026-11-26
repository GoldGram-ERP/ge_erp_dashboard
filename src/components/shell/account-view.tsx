"use client";
import { hasAction } from "@/lib/actions";
import { useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { Button, Chip, Group, Icons, Row, Skeleton } from "@/components/hallmark";
import { api } from "@/lib/api";
import { LEVELS, percentOf } from "@/lib/text-size";
import { useMe } from "@/lib/session";
import { useUi } from "@/stores/ui";
import { ChangePassword } from "./change-password";

export function AccountView() {
  const t = useTranslations();
  const a = useTranslations("app.account");
  const ro = useTranslations("administration.users.roles");
  const { data: me } = useMe();
  const { textStep, setTextStep } = useUi();
  const branch = useQuery({ queryKey: ["branch", me?.branchId], enabled: !!me?.branchId, queryFn: () => api(`/branches/${me?.branchId}`).then((b) => b.branchName as string) });
  if (!me) return <div className="hallmark mx-auto w-full max-w-[40rem] pt-1" aria-busy="true"><Group><div className="p-3"><Skeleton lines={5} /></div></Group></div>;
  return (
    <div className="hallmark mx-auto flex w-full max-w-[40rem] flex-col gap-4 pt-1">
      <h1 className="text-title font-semibold text-label">{a("title")}</h1>
      <div id="acct" className="flex flex-col gap-4">
        <Group title={a("group")}>
          <Row label={a("name")}>{me.name}</Row>
          <Row label={a("username")}><bdi dir="ltr">{me.username}</bdi></Row>
          <Row label={a("type")}><Chip tone={me.userType === "user" ? "neutral" : "gold"}>{t(`app.userType.${me.userType}`)}</Chip></Row>
          {me.userType === "super_admin" ? null : <><Row label={a("branch")}>{branch.isPending ? <Skeleton lines={1} /> : branch.data ?? "—"}</Row><Row label={a("role")}>{me.businessRole ? ro(me.businessRole) : "—"}</Row></>}
        </Group>
        {me.userType === "super_admin" ? null : (
          <Group title={a("access")}>
            <Row label={a("pages")}><span dir="ltr" className="tabular-nums">{me.screens.length}</span></Row>
            <Row label={a("cashDiscount")}>{hasAction(me, "give-cash-discount") ? <Chip tone="malachite">{a("allowed")}</Chip> : <Chip>{a("notAllowed")}</Chip>}</Row>
          </Group>
        )}
        <Group title={t("shell.userMenu.textSize")}>
          <Row>
            <span className="flex items-center gap-2" role="group" aria-label={t("shell.userMenu.textSize")}>
              <Button size="sm" variant="soft" id="ts-down" icon={<Icons.Minus aria-hidden />} aria-disabled={textStep === 0} onClick={() => setTextStep(textStep - 1)}>{t("shell.userMenu.smallerText")}</Button>
              <b dir="ltr" id="ts-now" className="min-w-[3.5rem] text-center tabular-nums">{percentOf(textStep)}</b>
              <Button size="sm" variant="soft" id="ts-up" icon={<Icons.Plus aria-hidden />} aria-disabled={textStep === LEVELS.length - 1} onClick={() => setTextStep(textStep + 1)}>{t("shell.userMenu.largerText")}</Button>
            </span>
          </Row>
        </Group>
        <ChangePassword />
      </div>
    </div>
  );
}
