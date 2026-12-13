import { describe, expect, it } from "vitest";
import { confirmMessage, confirmTone, messageKaratsOf, type ConfirmGate } from "./confirm-payment";
import { savedMoney, shownMessage } from "@/things/sales-desk-quote";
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
  it("says the gram price of each of the draft's karats beside what was paid and the total now (owner, 2026-12-10)", () => {
    const priced = gate({ case: "customerOwes", totalPiastres: 610_000, paidPrice: { sell21: 644_000, silverSell: 9_000 }, nowPrice: { sell21: 651_000, silverSell: 9_500 } });
    expect(confirmMessage(priced, ar, ["21"])).toContain("العميل دفع 6,000 جنيه (عيار 21: 6,440) والإجمالي دلوقتي 6,100 جنيه (عيار 21: 6,510)");
    expect(confirmMessage(priced, ar, ["21", "24"])).toContain("(عيار 21: 6,440 · عيار 24: 7,360)");
    expect(confirmMessage(priced, ar, ["999"])).toContain("(فضة: 90)");
    expect(confirmMessage(gate({ case: "customerOwes", totalPiastres: 610_000 }), ar, ["21"])).not.toContain("عيار");
  });
  it("is red when the price went up, green when it went down", () => {
    expect(confirmTone(gate({}))).toBe("ok");
    expect(confirmTone(gate({ case: "within", totalPiastres: 601_000 }))).toBe("error");
    expect(confirmTone(gate({ case: "customerOwes", totalPiastres: 610_000 }))).toBe("error");
    expect(confirmTone(gate({ case: "within", totalPiastres: 599_000 }))).toBe("ok");
    expect(confirmTone(gate({ case: "shopOwes", totalPiastres: 585_000 }))).toBe("ok");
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

describe("the karat the payment window's sentence quotes (owner, 2026-12-13)", () => {
  it("is 21 whatever the items' karat is, one karat or both", () => {
    expect(messageKaratsOf(["24"])).toEqual(["21"]);
    expect(messageKaratsOf(["21"])).toEqual(["21"]);
    expect(messageKaratsOf(["18", "24"])).toEqual(["21"]);
  });
  it("is silver for a silver draft", () => {
    expect(messageKaratsOf(["999"])).toEqual(["999"]);
  });
  it("the sentence then names the 21 karat price", () => {
    const gate = { totalPiastres: 1635000, paidPiastres: 1656400, cashPiastres: 0, toleranceMorePiastres: 10000, toleranceLessPiastres: 10000, case: "shopOwes" as const, paidPrice: { sell21: 571000, silverSell: null }, nowPrice: { sell21: 563500, silverSell: null } };
    const text = confirmMessage(gate, (ar) => ar, messageKaratsOf(["24"]));
    expect(text).toContain("عيار 21");
    expect(text).not.toContain("عيار 24");
  });
});
