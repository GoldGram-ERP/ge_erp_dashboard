"use client";
// What both price request forms with item lines need ("Send a request" and a new attempt): the items to pick from, and the backend's refusals of a line.
import { useEffect, useState } from "react";
import type { Row } from "@/lib/engine-types";
import type { Tr } from "@/lib/t";
import { allPages } from "./sales-form-parts";

/** The active items to pick from. */
export function useRequestItems(): Row[] {
  const [items, setItems] = useState<Row[]>([]);
  useEffect(() => { void allPages("/items", { active: true }).catch(() => []).then(setItems); }, []);
  return items;
}

/** Backend refusals of the lines (`lines.N.itemId`, `lines.N.quantity`) -> the form's field name and words; null for a field that is not a line's. */
export function lineErrorOf(L: Tr["L"], field: { field: string; message?: string }, text: string | undefined): [string, string] | null {
  const m = /^lines\.(\d+)\.(itemId|quantity)$/.exec(field.field);
  if (!m) return null;
  return [`line${m[1]}${m[2] === "itemId" ? "Item" : "Quantity"}`, field.message === "duplicateItem" ? L("هذا الصنف مضاف بالفعل.", "This item is already added.") : (text ?? L("غير صالح.", "Not valid."))];
}
