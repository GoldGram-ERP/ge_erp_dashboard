"use client";
import type { Row } from "@/lib/engine-types";
import { intText } from "@/lib/format";
import { useT } from "@/lib/t";
import { Chip } from "@/components/hallmark";

/** (Redeploy nudge 2026-12-14.) One item of a request or of a new attempt: its name and count. The deciders also get (the backend sends them to nobody else) the
 *  branch's stock of it now and its pieces in requests accepted today, less the ones the requester said were sold ("Done", owner 2026-12-07). An accepted line also
 *  says how many of its pieces were sold. */
export function RequestLine({ line, reservation = false, cash = false }: { line: Row; reservation?: boolean; cash?: boolean }) {   // the backend sends acceptedNotSold null on a reservation request (owner, 2026-12-14): no "accepted today" chip there
  const { L } = useT();
  const counted = line.stock !== null && line.stock !== undefined;
  const sold = Number(line.fulfilledQuantity ?? 0);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-start justify-between gap-3"><b className="min-w-0"><bdi>{line.itemName}</bdi></b><span className="whitespace-nowrap" dir="ltr">× {line.quantity}</span></div>
      {/* a reservation request (owner, 2026-12-14) is marked as having its reservation invoice made, not "sold" */}
      {/* a buy request (confirm cash, owner 2026-12-20) is marked as bought from the customer */}
      {sold > 0 && cash && <div className="flex flex-wrap gap-1.5"><Chip tone="malachite"><span data-cash-made>{L("تم الشراء من العميل", "Bought from the customer")}</span></Chip></div>}
      {sold > 0 && reservation && <div className="flex flex-wrap gap-1.5"><Chip tone="malachite"><span data-reservation-made>{L("تم عمل فاتورة الحجز", "Reservation invoice made")}</span></Chip></div>}
      {sold > 0 && !reservation && !cash && <div className="flex flex-wrap gap-1.5"><Chip tone="malachite"><span data-sold>{L("اتباع", "Sold")}: <bdi dir="ltr">{intText(sold)} / {intText(Number(line.quantity))}</bdi></span></Chip></div>}
      {counted && <div className="flex flex-wrap gap-1.5">
        <Chip tone={Number(line.stock) > 0 ? "malachite" : "carnelian"}><span data-stock>{L("المخزون الحالي", "In stock now")}: <bdi dir="ltr">{intText(Number(line.stock))}</bdi></span></Chip>
        {line.acceptedNotSold !== null && line.acceptedNotSold !== undefined && <Chip tone="amber"><span data-accepted-today>{L("اتقبل النهارده", "Accepted today")}: <bdi dir="ltr">{intText(Number(line.acceptedNotSold))}</bdi></span></Chip>}
      </div>}
    </div>
  );
}
