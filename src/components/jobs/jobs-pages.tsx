"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Icon, jobIconName } from "@/components/shell/icon";
import { useMe } from "@/lib/session";
import { JOBS, QUESTIONS, JOB_GROUPS, canAsk, findJob, firstShownStep, isHalf, isRunnable, isVisible, jobName, matches, runHref, type Lang } from "@/nav/jobs";
import { handOverSteps } from "@/lib/jobs/hand-over";
import { clearRunMemory, runMemory } from "./job-bar";
import { TodoPanel } from "./todo";
import { Banner, Button, ButtonLink, EmptyState, Icons, SearchPill } from "@/components/hallmark";

/* eslint-disable @typescript-eslint/no-explicit-any */
export function JobsPage({ kind }: { kind: "jobs" | "questions" | "todo" }) {
  const t = useTranslations("jobs");
  const lang = useLocale() as Lang;
  const { data: me } = useMe();
  const [q, setQ] = useState("");
  const doneId = useSearchParams().get("done");
  // How the finished job went, read once before the home clears the run's memory: starting a job is a new run.
  const [held] = useState(() => { const d = findJob(doneId ?? undefined); const m = runMemory(); return d ? d.steps.map((step: any, i: number) => ({ step, mem: m[`${d.id}:${i}`] })) : []; });
  useEffect(() => { if (kind === "jobs") clearRunMemory(); }, [kind]);
  if (!me) return null;
  if (kind === "todo") return (
    <div className="hallmark mx-auto flex w-full max-w-[48rem] flex-col gap-4 pt-1"><div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-title font-semibold text-label">{t("todo.title")}</h1>
      <ButtonLink size="sm" variant="soft" href="/jobs" icon={<Icon name="jobs" size={16} />}>{t("home.title")}</ButtonLink></div><TodoPanel me={me} always /></div>
  );
  const isJobs = kind === "jobs";
  const items: any[] = isJobs ? JOBS.filter((j) => isVisible(j, me.screens, me.jobs)) : QUESTIONS.filter((x) => canAsk(x, me.screens));
  const hrefOf = (x: any) => (isJobs ? runHref(x, firstShownStep(x, me.screens)) : `/jobs/ask/${encodeURIComponent(x.id)}`);
  const found = items.filter((x) => matches(x, q));
  const label = t(isJobs ? "home.search" : "questions.search");
  const done = isJobs ? findJob(doneId ?? undefined) : undefined;
  const sep = lang === "ar" ? "، " : ", ";
  const savedCount = held.filter((r: any) => r.mem?.saved).length;
  const skipped = held.filter((r: any) => r.mem?.skipped && !r.mem.saved).map((r: any) => jobName(r.step.title, lang));
  const notYours = done && isHalf(done, me.screens, me.jobs) ? handOverSteps(done, me.screens).map((r: any) => jobName(r.title, lang)) : [];
  const then = (done?.then ?? []).flatMap((id: string) => { const j = findJob(id); return j && isRunnable(j, me.screens) ? [j] : []; });
  const tile = (x: any) => <Link className="flex min-h-11 items-center gap-2.5 rounded-xl bg-row px-3 py-2 text-body font-medium text-label shadow-[0_0_0_1px_var(--line)] transition-[transform,background-color] duration-100 hover:bg-fill active:scale-[.98]" key={x.id} href={hrefOf(x)} data-job={x.id}><span className="grid size-7 shrink-0 place-items-center rounded-lg bg-fill text-tint-text"><Icon name={jobIconName(x.icon)} size={16} /></span><b className="font-medium">{jobName(x, lang)}</b></Link>;
  const tiles = "grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-2";
  return (
    <div className="hallmark mx-auto flex w-full max-w-[64rem] flex-col gap-5 pt-1">
      {done ? (
        <section aria-labelledby="done-title" className="flex flex-col gap-2">
          <Banner tone="ok" icon={<Icons.CircleCheck aria-hidden />}><span id="done-title" role="status">{t("home.done", { job: jobName(done, lang) })}</span></Banner>
          {savedCount + skipped.length > 0 ? <p className="meta px-3" data-done-summary>{t("home.summary", { saved: savedCount, skipped: skipped.length })}{skipped.length ? ` · ${t("home.skippedNames", { names: skipped.join(sep) })}` : ""}</p> : null}
          {notYours.length ? <Banner tone="warn" icon={<Icons.Lock aria-hidden />}><span data-done-not-yours>{t("home.notYours", { names: notYours.join(sep) })}</span></Banner> : null}
          {then.length ? <><h3 className="px-3 text-[0.75rem] font-semibold text-secondary">{t("home.whatNext")}</h3><div className={tiles} data-then>{then.map(tile)}</div></> : null}
        </section>
      ) : null}
      {isJobs ? <TodoPanel me={me} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-title font-semibold text-label" id="jobs-title">{t(isJobs ? "home.title" : "questions.title")}</h1>
        <ButtonLink size="sm" variant="soft" href={isJobs ? "/jobs/questions" : "/jobs"} icon={<Icon name={isJobs ? "ask" : "jobs"} size={16} />}>{t(isJobs ? "home.know" : "home.title")}</ButtonLink></div>
      <SearchPill id="jobs-q" value={q} onChange={setQ} placeholder={label} label={label} />
      <div id="jobs-groups" className="flex flex-col gap-5">
        {found.length === 0 ? (items.length === 0 ? <EmptyState title={t(isJobs ? "home.none" : "questions.none")} /> : <EmptyState title={t(isJobs ? "home.noResults" : "questions.noResults")} action={<Button size="sm" variant="soft" onClick={() => setQ("")}>{lang === "ar" ? "امسح البحث" : "Clear search"}</Button>} />) :
          JOB_GROUPS.map((g) => {
            const inGroup = found.filter((x) => x.group === g);
            return inGroup.length ? (
              <section key={g} aria-labelledby={`jobs-${g}`} className="flex flex-col gap-1.5"><h3 className="px-3 text-[0.75rem] font-semibold text-secondary" id={`jobs-${g}`}>{t(`groups.${g}`)}</h3>
                <div className={tiles}>{inGroup.map(tile)}</div></section>
            ) : null;
          })}
      </div>
    </div>
  );
}
