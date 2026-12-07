// Download as PDF (owner, 2026-12-02): an invoice, a reservation invoice or a report, made in the browser from the same HTML its print window
// shows. The page is laid out in a hidden frame of its own (its own styles and the print fonts, never the dashboard's), drawn to an image and
// cut into pages of the given size with jsPDF. The text is an image in the file: it looks like the print but is not selectable.
// The drawing (owner, 2026-12-03): html-to-image, which lets the browser itself lay out the page (an SVG foreignObject), so Arabic keeps its
// spaces and joined letters exactly as on screen. html2canvas drew the text word by word and lost the spaces of right-to-left text.
// The libraries load only on the first click.

export type PdfPage = { width: number; height?: number; orientation?: "portrait" | "landscape" };
/** Page sizes in millimetres. A5 is the invoice paper; A4 the reservation invoice's (owner, 2026-12-07); an 80 mm roll has no fixed height (one tall page). */
export const PDF_A5: PdfPage = { width: 148, height: 210 };
export const PDF_A4: PdfPage = { width: 210, height: 297 };
export const PDF_A4_LANDSCAPE: PdfPage = { width: 297, height: 210, orientation: "landscape" };
export const PDF_ROLL_80: PdfPage = { width: 80 };

/** A file name with no character a file system refuses. */
export const pdfFileName = (base: string): string => `${base.replace(/[\\/:*?"<>|\s]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "document"}.pdf`;

/** How a tall image is cut into pages: the top of each slice, in image pixels. A last short slice is kept, but not a sliver under 1% of a
 *  page: a page laid out at exactly its size can round a pixel or two over it, which must not make an empty second page (owner, 2026-12-03). */
export const sliceTops = (imageHeight: number, sliceHeight: number): number[] => {
  if (imageHeight <= 0 || sliceHeight <= 0) return [0];
  const tops: number[] = [];
  const sliver = Math.max(0.5, sliceHeight * 0.01);
  for (let top = 0; top < imageHeight - sliver; top += sliceHeight) tops.push(top);
  return tops.length ? tops : [0];
};

// The print font: the dashboard's IBM Plex Sans Arabic (Arabic and Latin) from /fonts, as "PlexPrint", so the weights are the ones drawn.
const FONT_WEIGHTS = [400, 600, 700];
const ARABIC_RANGE = "U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFF";
const LATIN_RANGE = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+2074,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
const fontFaces = (src: (script: "arabic" | "latin", weight: number) => string) => FONT_WEIGHTS.flatMap((w) => [
  `@font-face{font-family:"PlexPrint";font-weight:${w};src:url(${src("arabic", w)}) format("woff2");unicode-range:${ARABIC_RANGE}}`,
  `@font-face{font-family:"PlexPrint";font-weight:${w};src:url(${src("latin", w)}) format("woff2");unicode-range:${LATIN_RANGE}}`,
]).join("");
const fontUrl = (origin: string, script: string, weight: number) => `${origin}/fonts/ibm-plex-sans-arabic-${script}-${weight}-normal-v5.3.0.woff2`;
/** The print font's @font-face rules, loaded from `origin` (the print window and the hidden frame). */
export const printFontCss = (origin: string): string => fontFaces((script, w) => fontUrl(origin, script, w));

// The same rules with the files inside them (data URLs): the drawing is an SVG image, which loads nothing from outside. Read once per session.
let embedded: Promise<string> | null = null;
async function embeddedFontCss(origin: string): Promise<string> {
  embedded ??= (async () => {
    const data = new Map<string, string>();
    await Promise.all(FONT_WEIGHTS.flatMap((w) => (["arabic", "latin"] as const).map(async (script) => {
      const bytes = new Uint8Array(await (await fetch(fontUrl(origin, script, w))).arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      data.set(`${script}-${w}`, `data:font/woff2;base64,${btoa(bin)}`);
    })));
    return fontFaces((script, w) => data.get(`${script}-${w}`)!);
  })().catch((e) => { embedded = null; throw e; });
  return embedded;
}

const MM_PER_CSS_PX = 25.4 / 96;

/** What is never cut by a page edge (owner, 2026-12-03): a table row, and the blocks of the invoice (totals, foot, contact strip, customer, head). */
const KEEP_WHOLE = "tr, .tot, .pfoot, .contact, .cust, .phead";

/** The page is drawn as one tall image and cut every page height. Before the drawing, each block that would cross a cut is pushed down to start
 *  the next page (a spacer row before a table row, a top margin on a block), as the print's break-inside rules do on paper. Done in order, each
 *  move measured after the last. Blocks taller than a page are left as they are. */
function keepWhole(doc: Document, pagePx: number): void {
  const top = doc.documentElement.getBoundingClientRect().top;
  for (const el of doc.querySelectorAll<HTMLElement>(KEEP_WHOLE)) {
    if (el.closest("thead")) continue;
    const r = el.getBoundingClientRect(), y = r.top - top, h = r.height;
    if (h <= 0 || h >= pagePx) continue;
    const edge = Math.ceil((y + 1) / pagePx) * pagePx;
    if (y + h <= edge + 0.5) continue;
    const push = edge - y;
    if (el.tagName === "TR") {
      const spacer = doc.createElement("tr");
      spacer.setAttribute("aria-hidden", "true");
      spacer.innerHTML = `<td colspan="99" style="height:${push}px;padding:0;border:0;background:transparent"></td>`;
      el.before(spacer);
    } else {
      el.style.marginTop = `${(parseFloat(doc.defaultView!.getComputedStyle(el).marginTop) || 0) + push}px`;
    }
  }
}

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
    await Promise.all([...doc.images].map((img) => (img.complete ? null : new Promise((done) => { img.onload = img.onerror = done; }))));
    // @page margins (the letterhead space of the A5 paper) do not apply on screen: the file starts at the content.
    if (page.height) keepWhole(doc, page.height / MM_PER_CSS_PX);
    const body = doc.body;
    const heightPx = Math.max(body.scrollHeight, doc.documentElement.scrollHeight);
    frame.style.height = `${heightPx}px`;
    const [{ toCanvas }, { jsPDF }, fontEmbedCSS] = await Promise.all([import("html-to-image"), import("jspdf"), embeddedFontCss(window.location.origin)]);
    const canvas = await toCanvas(body, { pixelRatio: 2, backgroundColor: "#ffffff", width: widthPx, height: heightPx, fontEmbedCSS, cacheBust: false });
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
