"use client";
import { useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { api, ApiFailure } from "@/lib/api";
import { dateText, piastresText, timeText, today } from "@/lib/format";
import { Link, useRouter } from "@/i18n/navigation";
import { Icon } from "@/components/shell/icon";
import { useMe, isSuper } from "@/lib/session";
import { allLeaves, leafShown } from "@/nav/tree";
import { useUi } from "@/stores/ui";
import { Banner, Button, ButtonLink, EmptyState, Group, Icons, PillInput, Skeleton } from "@/components/hallmark";

type Price = { sellPrice: number; date: string } | null;
type Leaf = ReturnType<typeof allLeaves>[number];
const tile = (leaf: Leaf, label: string, group: string) => (
  <Link className="flex min-h-[2.375rem] items-center gap-2.5 px-3 py-1.5 transition-colors hover:bg-fill active:bg-fill-strong" key={leaf.route} href={leaf.route}>
    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-fill text-tint-text"><Icon name={leaf.group.icon} size={16} /></span>
    <span className="flex min-w-0 flex-col"><b className="truncate text-body font-medium text-label">{label}</b><small className="meta">{group}</small></span>
  </Link>
);

export function HomeView() {
  const t = useTranslations();
  const h = useTranslations("shell.homeScreen");
  const router = useRouter();
  const ar = useLocale() === "ar";
  const { data: me } = useMe();
  const ui = useUi();
  const [q, setQ] = useState("");
  const price = useQuery<Price>({ queryKey: ["gold-price-today"], queryFn: () => api("/gold-prices/today").then((r) => r ?? null, (e) => { if (e instanceof ApiFailure && e.status === 404) return null; throw e; }) });
  const staff = me?.userType !== "user";
  const locked = useQuery({ queryKey: ["locked-count"], enabled: !!me && staff, queryFn: () => api("/users", { query: { locked: "only", limit: 1 } }).then((r) => Number(r?.total) || 0) });
  if (!me) return <div className="hallmark grid gap-4 pt-1 md:grid-cols-2" aria-busy="true"><Group><div className="p-3"><Skeleton lines={3} /></div></Group><Group><div className="p-3"><Skeleton lines={3} /></div></Group></div>;
  const leaves = allLeaves().filter((l) => (!l.group.superOnly || isSuper(me)) && leafShown(me, l));
  const pins = (ui.pins[me.id] ?? []).map((r) => leaves.find((l) => l.route === r)).filter((x): x is Leaf => !!x);
  const recents = (ui.recents[me.id] ?? []).map((r) => ({ ...r, leaf: leaves.find((l) => l.route === r.id) })).filter((r): r is typeof r & { leaf: Leaf } => !!r.leaf);
  const sameDay = (at: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(at) === today();
  const dayOf = (at: number) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo", day: "2-digit", month: "2-digit" }).format(at);
  const when = (at: number) => (sameDay(at) ? timeText(at) : `${dayOf(at)} ${timeText(at)}`);   // 12-hour clock, as everywhere
  const find = (e: FormEvent) => { e.preventDefault(); if (q.trim()) router.push(`/sales/invoices?q=${encodeURIComponent(q.trim())}`); };
  const none = (text: string) => <p className="meta p-3" data-empty>{text}</p>;
  return (
    <div className="hallmark flex flex-col gap-4 pt-1">
      <div><h1 className="text-title font-semibold text-label">{h("welcome", { name: me.name })}</h1><p className="meta" dir="ltr">{today()}</p></div>
      <div className="grid gap-4 lg:grid-cols-2 [&>section]:flex [&>section]:flex-col [&>section>.hm-grp]:flex-1" data-home>
        <Group title={<span id="hp-t">{t("app.home.price")}</span>} action={price.data ? <ButtonLink size="sm" variant="soft" href="/setup/gold-prices">{h("priceHistory")}</ButtonLink> : undefined}>
          {price.isPending ? <div className="p-3"><Skeleton lines={2} /></div>
            : price.isError ? <div className="p-3"><Banner tone="error" icon={<Icons.TriangleAlert aria-hidden />} action={<Button size="sm" variant="soft" onClick={() => void price.refetch()}>{ar ? "حاول تاني" : "Try again"}</Button>}>{h("priceLoadFailed")}</Banner></div>
            : !price.data ? <div className="p-3"><EmptyState title={h("priceNeverEntered")} action={<ButtonLink size="sm" variant="soft" href="/setup/gold-prices">{h("priceHistory")}</ButtonLink>} /></div> : (
            <div className="flex flex-col gap-1 p-3">
              <div className="flex items-baseline gap-2" dir="ltr"><b className="text-[1.75rem] font-bold leading-none tabular-nums text-label">{piastresText(price.data.sellPrice)}</b><span className="meta">{t("app.home.unit")}</span></div>
              <p className="meta">{h("priceEntered", { date: `⁦${dateText(price.data.date)}⁩` })} · {t("app.home.priceNote")}</p>
            </div>)}
        </Group>
        <Group title={<span id="hf-t">{t("app.home.find")}</span>}>
          <form id="find" className="flex flex-wrap items-center gap-2 p-3" onSubmit={find}>
            <PillInput search inputMode="numeric" dir="ltr" width="16rem" placeholder={t("app.home.invoiceNo")} ariaLabel={h("findInvoice")} value={q} onChange={setQ} />
            <Button variant="soft" type="submit" disabled={!q.trim()}>{t("app.home.findGo")}</Button>
          </form>
        </Group>
        {staff && locked.data ? (
          <Group title={<span id="ha-t">{h("alertsTitle")}</span>}>
            <div className="p-3"><Banner tone="warn" icon={<Icons.Lock aria-hidden />} action={<ButtonLink size="sm" variant="soft" href={isSuper(me) ? "/control/accounts" : "/setup/users"}>{h("alertLockedAction")}</ButtonLink>}>{h("alertLocked", { count: locked.data })}</Banner></div>
          </Group>
        ) : null}
        <Group title={<span id="hs-t">{h("shortcutsTitle")}</span>}>
          <div id="pins" data-home-card="pins">{pins.length ? pins.map((l) => tile(l, t(`nav.item.${l.id}`), t(`nav.group.${l.group.id}`))) : none(t("app.home.pinsEmpty"))}</div>
        </Group>
        <Group title={<span id="hr-t">{h("recentTitle")}</span>}>
          <div data-home-card="recent">{recents.length ? recents.map((r) => <Link key={r.id} href={r.leaf.route} className="flex min-h-[2.375rem] items-center justify-between gap-3 px-3 py-1.5 text-body text-label transition-colors hover:bg-fill active:bg-fill-strong"><span className="truncate">{t(`nav.item.${r.leaf.id}`)}</span><small className="meta shrink-0" dir="ltr">{when(r.at)}</small></Link>) : none(h("recentEmpty"))}</div>
        </Group>
      </div>
    </div>
  );
}
