"use client";
import type { Row } from "@/lib/engine-types";
import { intText } from "@/lib/format";
import { useT } from "@/lib/t";
import { Chip } from "@/components/hallmark";

/** One item of a request or of a new attempt: its name and count. The deciders also get (the backend sends them to nobody else) the
 *  branch's stock of it now and its pieces in requests accepted today; sales are not taken off that second number (owner, 2026-12-01). */
export function RequestLine({ line }: { line: Row }) {
  const { L } = useT();
  const counted = line.stock !== null && line.stock !== undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-start justify-between gap-3"><b className="min-w-0"><bdi>{line.itemName}</bdi></b><span className="whitespace-nowrap" dir="ltr">× {line.quantity}</span></div>
      {counted && <div className="flex flex-wrap gap-1.5">
        <Chip tone={Number(line.stock) > 0 ? "malachite" : "carnelian"}><span data-stock>{L("المخزون الحالي", "In stock now")}: <bdi dir="ltr">{intText(Number(line.stock))}</bdi></span></Chip>
        <Chip tone="amber"><span data-accepted-today>{L("اتقبل النهارده", "Accepted today")}: <bdi dir="ltr">{intText(Number(line.acceptedNotSold ?? 0))}</bdi></span></Chip>
      </div>}
    </div>
  );
}
