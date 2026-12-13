import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiFailure } from "@/lib/api";
import { allLeaves, leafShown } from "@/nav/tree";
import { historyLoader, readCounterList } from "./sales-invoices-list";

// The Sales invoices list shows بيع and تسليم only; توصيل has its own page under Reservations (owner, 2026-12-01).
vi.mock("@/lib/api", async (original) => ({ ...(await original<typeof import("@/lib/api")>()), api: vi.fn() }));
const asked = vi.mocked(api);
const page = { items: [], total: 0 };
const queries = () => asked.mock.calls.map(([, options]) => (options as { query: Record<string, unknown> }).query);

beforeEach(() => { asked.mockReset(); asked.mockResolvedValue(page); });
afterEach(() => vi.clearAllMocks());

describe("the Sales invoices list", () => {
  it("asks for بيع and تسليم only", async () => {
    await readCounterList({ page: 1 });
    expect(queries()).toEqual([{ page: 1, counterOnly: "true" }]);
  });
  it("searches every type", async () => {
    await readCounterList({ search: "26" });
    expect(queries()).toEqual([{ search: "26" }]);
  });
  it("reads without the flag when an older backend refuses it", async () => {
    asked.mockRejectedValueOnce(new ApiFailure(400, { message: "invalidFields", fields: [{ field: "counterOnly", message: "unknownField" }] }));
    await expect(readCounterList({ page: 1 })).resolves.toBe(page);
    expect(queries()).toEqual([{ page: 1, counterOnly: "true" }, { page: 1 }]);
  });
  it("still shows any other refusal", async () => {
    asked.mockRejectedValue(new ApiFailure(400, { message: "invalidFields", fields: [{ field: "fromDate", message: "invalid" }] }));
    await expect(readCounterList({ page: 1 })).rejects.toBeInstanceOf(ApiFailure);
    expect(asked).toHaveBeenCalledTimes(1);
  });
});

describe("a list of one type", () => {
  const found = (invoiceType: string) => ({ id: "i1", invoiceType, invoiceNumber: 5, cashTotal: 100, totals: { lineCount: 1 } });
  const load = historyLoader(async () => page, "shipping");
  it("keeps the delivery date of an invoice found by its piece code (owner, 2026-12-01)", async () => {
    asked.mockResolvedValue({ ...found("shipping"), taslemAt: "2026-11-30T10:00:00.000Z" });
    expect((await load({ search: "AB1234" }, {})).items[0]).toMatchObject({ deliveredAt: "2026-11-30T10:00:00.000Z" });
  });
  it("shows a piece sold on an invoice of its type only", async () => {
    asked.mockResolvedValue(found("shipping"));
    expect((await load({ search: "AB1234" }, {})).total).toBe(1);
    asked.mockResolvedValue(found("sale"));
    expect((await load({ search: "AB1234" }, {})).total).toBe(0);
  });
});

describe("the delivery invoices menu item", () => {
  const sales = allLeaves().filter((l) => l.group.id === "sales");
  const leaf = sales.find((l) => l.id === "deliveries")!;
  it("sits under Reservations", () => {
    expect(leaf.route).toBe("/sales/deliveries");
    const ids = sales.map((l) => l.id);
    expect(ids.indexOf("deliveries")).toBe(ids.indexOf("reservations") + 1);
  });
  // Deliveries are reservations of kind "delivery" (owner, 2026-12-13): whoever works the reservations screens works them too.
  it("is shown to whoever may see the invoices list or the reservations, and to nobody else", () => {
    expect(leafShown({ screens: ["gold-sales/sales-invoices-list"], userType: "user" }, leaf)).toBe(true);
    expect(leafShown({ screens: ["gold-sales/reservations"], userType: "user" }, leaf)).toBe(true);
    expect(leafShown({ screens: ["gold-sales/reservations-list"], userType: "user" }, leaf)).toBe(true);
    expect(leafShown({ screens: ["gold-sales/returns"], userType: "user" }, leaf)).toBe(false);
  });
});
