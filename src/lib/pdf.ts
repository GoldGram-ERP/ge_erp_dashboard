// Download as PDF (owner, 2026-12-02): an invoice, a reservation invoice or a report, made in the browser from the same HTML its print window
// shows. The page is laid out in a hidden frame of its own (its own styles and the print fonts, never the dashboard's), drawn to an image with
// html2canvas and cut into pages of the given size with jsPDF. The text is an image in the file: it looks like the print but is not selectable.
// The two libraries load only on the first click.

export type PdfPage = { width: number; height?: number; orientation?: "portrait" | "landscape" };
/** Page sizes in millimetres. A5 is the invoice paper; an 80 mm roll has no fixed height (one tall page). */
export const PDF_A5: PdfPage = { width: 148, height: 210 };
export const PDF_A4_LANDSCAPE: PdfPage = { width: 297, height: 210, orientation: "landscape" };
export const PDF_ROLL_80: PdfPage = { width: 80 };

/** A file name with no character a file system refuses. */
export const pdfFileName = (base: string): string => `${base.replace(/[\\/:*?"<>|\s]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "document"}.pdf`;

/** How a tall image is cut into pages: the top of each slice, in image pixels. A last short slice is kept. */
export const sliceTops = (imageHeight: number, sliceHeight: number): number[] => {
  if (imageHeight <= 0 || sliceHeight <= 0) return [0];
  const tops: number[] = [];
  for (let top = 0; top < imageHeight - 0.5; top += sliceHeight) tops.push(top);
  return tops.length ? tops : [0];
};

const MM_PER_CSS_PX = 25.4 / 96;

export async function downloadPdf(html: string, fileName: string, page: PdfPage): Promise<void> {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  // Off screen at the page's own width, so the layout is the printed one.
  const widthPx = Math.round(page.width / MM_PER_CSS_PX);
  Object.assign(frame.style, { position: "fixed", left: "-10000px", top: "0", width: `${widthPx}px`, height: "100px", border: "0", visibility: "hidden" });
  document.body.appendChild(frame);
  try {
    const doc = frame.contentDocument!;
    doc.open();
    doc.write(html);
    doc.close();
    await new Promise<void>((done) => (doc.readyState === "complete" ? done() : frame.addEventListener("load", () => done(), { once: true })));
    await doc.fonts?.ready;
    // @page margins (the letterhead space of the A5 paper) do not apply on screen: the file starts at the content.
    const body = doc.body;
    frame.style.height = `${Math.max(body.scrollHeight, doc.documentElement.scrollHeight)}px`;
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
    const canvas = await html2canvas(doc.documentElement, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false, windowWidth: widthPx });
    const pxPerMm = canvas.width / page.width;
    const pageHeightMm = page.height ?? canvas.height / pxPerMm;
    const pdf = new jsPDF({ unit: "mm", format: [page.width, pageHeightMm].sort((a, b) => a - b) as [number, number], orientation: page.orientation ?? "portrait", compress: true });
    const sliceHeightPx = Math.round(pageHeightMm * pxPerMm);
    sliceTops(canvas.height, sliceHeightPx).forEach((top, index) => {
      const slice = document.createElement("canvas");
      slice.width = canvas.width;
      slice.height = Math.min(sliceHeightPx, canvas.height - top);
      const ctx = slice.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, slice.width, slice.height);
      ctx.drawImage(canvas, 0, top, canvas.width, slice.height, 0, 0, canvas.width, slice.height);
      if (index > 0) pdf.addPage();
      pdf.addImage(slice.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, page.width, slice.height / pxPerMm);
    });
    pdf.save(fileName);
  } finally {
    frame.remove();
  }
}
