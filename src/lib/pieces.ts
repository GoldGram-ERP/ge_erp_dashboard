// «أول قطعة متاحة» (owner, 2026-12-07: wherever the pieces to add are known by their item): the first piece of an item free in a branch (not sold, not in a
// transfer, not held by a reservation) that the form does not hold already. The pages are read until one is found: the first ones may all be on the form.
import { api } from "@/lib/api";

export async function firstAvailablePiece(itemId: string, branchId: string, exclude: readonly string[]): Promise<string | null> {
  const taken = new Set(exclude.map((code) => code.toLowerCase()));
  for (let page = 1; ; page++) {
    const r = await api("/piece-choices", { query: { itemId, branchId: branchId || undefined, state: "available", page } });
    const items = (r.items ?? []) as { pieceCode: string }[];
    const free = items.find((p) => !taken.has(String(p.pieceCode).toLowerCase()));
    if (free) return String(free.pieceCode);
    if (!items.length || page * Number(r.pageSize) >= Number(r.total)) return null;
  }
}
