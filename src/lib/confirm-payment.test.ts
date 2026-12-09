import { describe, expect, it } from "vitest";
import { confirmMessage, type ConfirmGate } from "./confirm-payment";
import { paidPrice, savedMoney, shownMessage } from "@/things/sales-desk-quote";
import { buildDeskMessage, type DeskMessageInput } from "@/things/sales-desk-whatsapp";

const ar = (a: string) => a;
const gate = (over: Partial<ConfirmGate>): ConfirmGate => ({ totalPiastres: 600_000, paidPiastres: 600_000, cashPiastres: 0, toleranceMorePiastres: 1500, toleranceLessPiastres: 8000, case: "same", ...over });

describe("«تأكيد الدفع» (owner, 2026-12-08)", () => {
  it("says what each case means, with the amounts", () => {
    expect(confirmMessage(gate({}), ar)).toContain("السعر ما اتغيرش");
    expect(confirmMessage(gate({ case: "within", totalPiastres: 601_000 }), ar)).toContain("6,010");
    expect(confirmMessage(gate({ case: "customerOwes", totalPiastres: 610_000 }), ar)).toContain("لازم يدفع 100 جنيه كمان");
    expect(confirmMessage(gate({ case: "shopOwes", totalPiastres: 585_000 }), ar)).toContain("العميل له 150 جنيه");
  });
  it("a new draft is paid exactly at the latest price or the first one", () => {
    expect(paidPrice(601_500, 600_000, 601_500)).toBe("latest");
    expect(paidPrice(600_000, 600_000, 601_500)).toBe("first");
    expect(paidPrice(600_500, 600_000, 601_500)).toBeNull();
    expect(paidPrice(0, undefined, 601_500)).toBeNull();
  });
  it("a locked draft is saved with exactly the money it holds", () => {
    expect(savedMoney({ invoiceType: "sale", operation: "sell", metal: "gold", cash: 5000, bankPayments: [], paymentMethods: [{ method: "cash", amountPiastres: 5000 }], cashDiscountPercent: 7, totals: { discount: 300 }, lines: [{ itemId: "a", quantity: 1, wrapping: null }] }))
      .toEqual({ invoiceType: "sale", operation: "sell", metal: "gold", lines: [{ itemId: "a", quantity: 1 }], cash: 5000, bankPayments: [], paymentMethods: [{ method: "cash", amountPiastres: 5000 }], cashDiscount: { kind: "percent", value: 7 } });
  });
  it("the WhatsApp message says what the customer gets back, as its last line, and nothing when there is nothing", () => {
    const input: DeskMessageInput = { date: "2026-12-08", branch: "b", channel: "c", seller: "s", customer: "n", nationalId: "1", phone: "0", operation: "sell", metal: "gold", payment1: "كاش", discount: 0, visa: false, visaPercent: 2, basePrice21: 6000, finalPrice21: 6000, lines: [], totals: { before: 600_000, final: 600_000 } };
    expect(buildDeskMessage({ ...input, refund: 15_000 }).split("\n").at(-1)).toBe("العميل له 150 جنيه");
    expect(shownMessage(buildDeskMessage(input), "")).not.toContain("العميل له");
  });
});
