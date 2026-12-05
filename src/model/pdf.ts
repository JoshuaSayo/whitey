// A one-page PDF holding a single JPEG picture of the board. Hand-written (no
// library): the format for this is small and stable, and it keeps the app light.
// The page is sized to the board at 96 dots per inch, so the PDF prints at the
// size she sees at 100% zoom; the picture inside can be sharper (2× or 3×).

/** Acrobat's largest page side: 200 inches. */
export const PDF_MAX_POINTS = 14400;

export interface PdfImage {
  jpeg: Uint8Array;
  /** Pixel size of the JPEG. */
  width: number;
  height: number;
}

/**
 * Page size in points for a board area of `cssW` × `cssH` (pixels at 100%),
 * scaled down when needed so neither side passes Acrobat's limit.
 */
export function pdfPageSize(cssW: number, cssH: number): { w: number; h: number } {
  let w = cssW * 0.75;
  let h = cssH * 0.75;
  const k = Math.min(1, PDF_MAX_POINTS / Math.max(w, h, 1));
  w = Math.max(1, Math.round(w * k * 100) / 100);
  h = Math.max(1, Math.round(h * k * 100) / 100);
  return { w, h };
}

/** Text in a PDF string literal: escape \ ( ) and drop anything outside printable ASCII. */
function pdfText(s: string): string {
  return s.replace(/[^\x20-\x7e]/g, "").replace(/[\\()]/g, (c) => `\\${c}`);
}

export function buildPdf(img: PdfImage, page: { w: number; h: number }, title = "Whitey board"): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === "string" ? enc.encode(part) : part;
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (n: number, body: string | (string | Uint8Array)[]) => {
    offsets[n] = length;
    push(`${n} 0 obj\n`);
    for (const p of Array.isArray(body) ? body : [body]) push(p);
    push("\nendobj\n");
  };

  // The binary comment line tells tools the file holds binary data.
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  object(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.w} ${page.h}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  object(4, [
    `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.jpeg.length} >>\nstream\n`,
    img.jpeg,
    "\nendstream",
  ]);
  const content = `q ${page.w} 0 0 ${page.h} 0 0 cm /Im0 Do Q`;
  object(5, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  object(6, `<< /Title (${pdfText(title)}) /Producer (Whitey) >>`);

  const xref = length;
  let table = `xref\n0 7\n0000000000 65535 f \n`;
  for (let n = 1; n <= 6; n++) table += `${String(offsets[n]).padStart(10, "0")} 00000 n \n`;
  push(table);
  push(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
