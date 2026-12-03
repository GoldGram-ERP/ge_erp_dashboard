import { describe, expect, it } from "vitest";
import { pdfFileName, sliceTops } from "./pdf";

// Download as PDF (owner, 2026-12-02): the file name and how a tall page is cut.
describe("a PDF file", () => {
  it("is named without characters a file system refuses", () => {
    expect(pdfFileName("invoice-12")).toBe("invoice-12.pdf");
    expect(pdfFileName("جرد أصناف الفرع-2026-12-02")).toBe("جرد-أصناف-الفرع-2026-12-02.pdf");
    expect(pdfFileName('a/b:c*?"<>|')).toBe("a-b-c.pdf");
    expect(pdfFileName("  ")).toBe("document.pdf");
  });
  it("cuts a tall image into whole pages and keeps a short last one", () => {
    expect(sliceTops(1000, 400)).toEqual([0, 400, 800]);
    expect(sliceTops(800, 400)).toEqual([0, 400]);
    expect(sliceTops(300, 400)).toEqual([0]);
    expect(sliceTops(0, 400)).toEqual([0]);
  });
  it("drops a sliver of a page left by rounding, never a real last page", () => {
    expect(sliceTops(1588, 1586)).toEqual([0]);   // an A5 page drawn 2 px over its size: one page, not two
    expect(sliceTops(1586 + 15, 1586)).toEqual([0]);
    expect(sliceTops(1586 + 17, 1586)).toEqual([0, 1586]);
  });
});
