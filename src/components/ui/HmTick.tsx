"use client";
// Hallmark tick tile: a compact chosen/not-chosen tile for picking items out of a list (screens, actions, channels, jobs).
// Keeps the native CheckInput underneath so data-* attributes and keyboard behaviour stay (e2e selects `input[data-screen]`).
import type { ReactNode } from "react";
import { CheckInput } from "./Checkbox";
import { cn } from "@/lib/cn";

export function HmTick({ checked, onChange, disabled, indeterminate, label, hint, className, ...rest }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; indeterminate?: boolean; label: ReactNode; hint?: ReactNode; className?: string; [data: `data-${string}`]: string | undefined; "aria-label"?: string }) {
  return (
    <label className={cn("flex min-h-8 items-start gap-2 rounded-[10px] px-2.5 py-1.5 text-body transition-colors", checked ? "bg-tint/10 shadow-[inset_0_0_0_1.5px_var(--tint)]" : "bg-content shadow-[inset_0_0_0_1px_var(--line)]", disabled ? "cursor-default opacity-50" : "cursor-pointer hover:bg-fill", className)}>
      <CheckInput checked={checked} onChange={onChange} disabled={disabled} indeterminate={indeterminate} className="mt-[3px] size-4 shrink-0 accent-[var(--tint)]" {...rest} />
      <span className="flex min-w-0 flex-col">
        <span className="font-medium text-label">{label}</span>
        {hint && <span className="meta">{hint}</span>}
      </span>
    </label>
  );
}
