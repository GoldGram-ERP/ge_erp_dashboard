"use client";
import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { api } from "@/lib/api";
import { Button, ButtonLink, Group, Icons, Skeleton } from "@/components/hallmark";
import { findJob, firstShownStep, isVisible, jobName, runHref, type Lang } from "@/nav/jobs";
import { handOverDone } from "@/lib/jobs/hand-over";
import type { Me } from "@/stores/ui";

// Port of jobs/todo.js. OWNER RULE: the gold price is always the latest saved price, so there is no "today's price is missing" line.
const TODO_JOBS: Record<string, string> = { purchaseInvoicesNotCoded: "J-K2", transfersToAccept: "J-K8", transfersInTransit: "J-12", lockedAccounts: "J-21", openReservations: "J-S14" };

export async function loadTodo(me: Me) {
  const staff = me.userType !== "user";
  const [todo, locked] = await Promise.all([
    api("/access/me/todo").catch(() => null),
    staff ? api("/users", { query: { locked: "only", limit: 1 } }).then((r) => Number(r?.total) || 0).catch(() => 0) : 0,
  ]);
  const alerts = locked ? [{ key: "locked", count: locked as number, href: me.userType === "super_admin" ? "/setup/users" : "/setup/users?locked=only" }] : [];
  const lines = Object.entries(TODO_JOBS).flatMap(([key, jobId]) => {
    const value = todo?.[key], job = findJob(jobId);
    if (!value || !job || (key === "lockedAccounts" && alerts.length) || !isVisible(job, me.screens, me.jobs)) return [];
    return [{ key, count: typeof value === "number" ? value : 1, jobId, href: runHref(job, firstShownStep(job, me.screens)) }];
  });
  const handOvers = ((todo?.handOvers ?? []) as { id: string; jobId: string; step: number; from: string; carried?: Record<string, string> }[]).flatMap((row) => {
    const job = findJob(row.jobId);
    return job ? [{ row, jobId: row.jobId, href: runHref(job, row.step, row.carried) }] : [];
  });
  return { hasData: !!todo, alerts, lines, handOvers, count: alerts.length + lines.length + handOvers.length };
}
export const useTodo = (me: Me) => {
  const q = useQuery({ queryKey: ["todo", me.id], queryFn: () => loadTodo(me), staleTime: 30_000, refetchInterval: 120_000 });
  return q.data ?? { hasData: false, alerts: [], lines: [], handOvers: [], count: 0 };
};

export function TodoPanel({ me, always }: { me: Me; always?: boolean }) {
  const t = useTranslations("jobs");
  const home = useTranslations("shell.homeScreen");
  const lang = useLocale() as Lang;
  const q = useQuery({ queryKey: ["todo", me.id], queryFn: () => loadTodo(me), staleTime: 30_000 });
  const data = q.data;
  if (!data) return always ? <div className="hallmark" aria-busy="true"><Group><div className="p-3"><Skeleton lines={2} /></div></Group></div> : null;
  if (!data.hasData && data.alerts.length === 0 && !always) return null;
  const empty = !data.lines.length && !data.alerts.length && !data.handOvers.length;
  const done = async (id: string) => { await handOverDone(id).catch(() => {}); q.refetch(); };
  const go = (href: string, text: string) => <ButtonLink size="sm" variant="soft" href={href} className="shrink-0">{text}<Icons.ChevronLeft aria-hidden className="ltr:rotate-180" /></ButtonLink>;
  return (
    <section className="hallmark" aria-labelledby="todo-title">
      <Group title={<span id="todo-title">{t("todo.title")}</span>}>
        {empty ? <p className="meta p-3" data-todo-empty>{t("todo.empty")}</p> : null}
        {data.alerts.map((a) => (
          <div className="flex min-h-[2.375rem] items-center gap-3 px-3 py-1.5" key={a.key} data-alert={a.key}><Icons.TriangleAlert aria-hidden className="size-4 shrink-0 text-amber" /><span className="min-w-0 flex-1 text-body text-label">{home("alertLocked", { count: a.count })}</span>
            {go(a.href, home("alertLockedAction"))}</div>
        ))}
        {data.lines.map((l) => (
          <div className="flex min-h-[2.375rem] items-center gap-3 px-3 py-1.5" key={l.key} data-todo={l.key}><span className="min-w-0 flex-1 text-body text-label">{t(`todo.${l.key}`, { count: l.count })}</span>
            {go(l.href, jobName(findJob(l.jobId), lang))}</div>
        ))}
        {data.handOvers.map(({ row, jobId, href }) => (
          <div className="flex min-h-[2.375rem] flex-wrap items-center gap-2 px-3 py-1.5" key={row.id} data-hand-over={jobId}><span className="min-w-0 flex-1 text-body text-label">{t("todo.handOver", { job: jobName(findJob(jobId), lang), from: row.from })}</span>
            {go(href, jobName(findJob(jobId), lang))}
            <Button size="sm" variant="soft" onClick={() => done(row.id)}>{t("todo.handOverDone")}</Button></div>
        ))}
      </Group>
    </section>
  );
}
