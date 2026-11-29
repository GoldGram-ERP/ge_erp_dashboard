"use client";
// Kit twin of LabelsCard (src/things/purchases-labels.tsx) for pages under a `.hallmark` root: same layout memory, same print
// path (label-print.tsx), rendered as a kit Group with the count as a chip, the layout as the kit Segmented and Print as a pill.
import { useEffect, useState } from "react";
import type { Row } from "@/lib/engine-types";
import type { Tr } from "@/lib/t";
import { Button, Chip, Group, Icons, Segmented } from "@/components/hallmark";
import { LAYOUT_KEY as KEY, type Layout } from "@/components/ui/LabelSheet";
import { LabelPreviewSheet, printLabels } from "@/components/ui/label-print";

const pc = (tr: Tr, k: string, v?: Record<string, string | number>) => tr.t("gold-accounts", `purchaseCoding.${k}`, v);

export function HmLabelsCard({ title, labels, tr }: { title: string; labels: Row[]; tr: Tr }) {
  const [layout, setLayout] = useState<Layout>("tag");
  useEffect(() => { setLayout(localStorage.getItem(KEY) === "a4" ? "a4" : "tag"); }, []);
  const pick = (l: Layout) => { setLayout(l); localStorage.setItem(KEY, l); };
  return (
    <Group title={<span className="flex items-center gap-2">{title} <Chip tone="lapis">{pc(tr, "labelCount", { count: labels.length })}</Chip></span>}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-3">
        <Segmented size="sm" label={pc(tr, "layout")} value={layout} onChange={pick} options={[{ value: "tag", label: pc(tr, "layoutTag") }, { value: "a4", label: pc(tr, "layoutA4") }]} />
        <Button variant="primary" data-print icon={<Icons.Printer aria-hidden />} onClick={() => printLabels(tr, labels, layout)}>{tr.t("common", "print")}</Button>
      </div>
      <div data-labels data-print-labels className="flex max-h-[60vh] flex-wrap gap-2.5 overflow-auto rounded-b-[12px] bg-fill p-3">
        <LabelPreviewSheet labels={labels} layout={layout} tr={tr} />
      </div>
    </Group>
  );
}
