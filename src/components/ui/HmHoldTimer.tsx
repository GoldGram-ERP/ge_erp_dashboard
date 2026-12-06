"use client";
// The price-hold timer card (owner, 2026-11-26): a ring that empties with the window, the big countdown, the window («مبيعات · n» /
// «محاسب · n»), a line only when the price has stopped, and the held 21 (or silver) sell price. It only shows the numbers it is given.
import { useReducedMotion } from "motion/react";
import { Chip, Group } from "@/components/hallmark";
import { piastresText, timeText } from "@/lib/format";

type L = (ar: string, en: string) => string;
const R = 26, C = 2 * Math.PI * R;
const mmss = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

export function HmHoldTimer({ stage, state, windowNumber, startsAt, endsAt, left, held, silver, locale, L, note }: {
  stage: "sales" | "accountant"; state?: "running" | "expired" | "ended" | null; windowNumber: number; startsAt: string; endsAt: string; left: number | null; held: number | null;
  silver?: boolean; locale: string; L: L; note?: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  const span = Math.max(1, Date.parse(endsAt) - Date.parse(startsAt));
  const part = left === null ? 1 : Math.min(1, Math.max(0, left / span));
  const ending = left !== null && left <= 30_000;
  const until = timeText(endsAt, locale);
  // stopped: the loop at midnight with nobody touching the draft ("ended": the single accountant window of an older backend)
  const stopped = state === "expired" || state === "ended";
  const tone = ending ? "var(--amber)" : stage === "accountant" ? "var(--lapis)" : "var(--tint)";
  return (
    <Group title={<span className="flex flex-wrap items-center gap-1.5">
      <Chip tone={stage === "accountant" ? "lapis" : "gold"}>{stage === "accountant" ? L("محاسب", "Accountant") : L("مبيعات", "Sales")} · <span dir="ltr">{windowNumber}</span></Chip>
      {note}
    </span>}>
      <div className="flex items-center gap-3 p-3" id="pp-strip">
        <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden className="shrink-0 -rotate-90">
          <circle cx="32" cy="32" r={R} fill="none" stroke="var(--fill)" strokeWidth="6" />
          {/* time runs at a constant rate, so the ring empties linearly, one step a second; reduced motion: it steps with no animation */}
          <circle key={windowNumber} cx="32" cy="32" r={R} fill="none" stroke={tone} strokeWidth="6" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - part)}
            style={{ transition: reduce ? "none" : "stroke-dashoffset 1s linear, stroke 200ms ease" }} />
        </svg>
        <span className="grid min-w-0 flex-1 gap-0.5">
          <b dir="ltr" role="timer" aria-label={L("الوقت الباقي", "Time left")} className={`justify-self-start text-[2rem] font-bold leading-none tracking-[-0.02em] tabular-nums ${ending ? "text-[var(--amber)]" : "text-label"}`}>{left === null ? "—" : mmss(left)}</b>
          {/* while it runs the line «السعر ثابت لحد ...» is gone (owner, 2026-12-06): the countdown says it; only a stopped price explains itself */}
          {stopped && <span className="text-body font-semibold text-label">{state === "ended" ? L(`خلصت مهلة المحاسب ${until}`, `Accountant time ended ${until}`)
            : stage === "accountant" ? L("السعر وقف آخر اليوم: سجّل الفلوس تاني عشان يبدأ من جديد", "The price stopped at day end: record the money again to start again")
            : L("السعر وقف آخر اليوم: عدّل المسودة عشان يبدأ من جديد", "The price stopped at day end: edit the draft to start again")}</span>}
          <span className="meta">{silver ? L("فضة · بيع", "Silver · sell") : L("عيار 21 · بيع", "Karat 21 · sell")} <span dir="ltr" className="tabular-nums">{held === null ? "—" : piastresText(held)}</span></span>
        </span>
      </div>
    </Group>
  );
}
