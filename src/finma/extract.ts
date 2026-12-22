import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';

export interface PdfLine {
  page: number;
  y: number;
  x: number;
  height: number;
  bold: boolean;
  text: string;
  items: { x: number; text: string }[];
  superscripts: { x: number; text: string }[];
}
export interface RzAnchor {
  page: number;
  y: number;
}
export interface RawPdf {
  lines: PdfLine[];
  anchors: RzAnchor[];
}

type Matrix = number[];
const mul = (m: Matrix, n: Matrix): Matrix => [
  n[0]! * m[0]! + n[1]! * m[2]!,
  n[0]! * m[1]! + n[1]! * m[3]!,
  n[2]! * m[0]! + n[3]! * m[2]!,
  n[2]! * m[1]! + n[3]! * m[3]!,
  n[4]! * m[0]! + n[5]! * m[2]! + m[4]!,
  n[4]! * m[1]! + n[5]! * m[3]! + m[5]!,
];

interface Item {
  str: string;
  x: number;
  y: number;
  w: number;
  height: number;
  bold: boolean;
}

export async function extractPdf(data: Uint8Array): Promise<RawPdf> {
  const doc = await getDocument({ data, verbosity: 0 }).promise;
  const lines: PdfLine[] = [];
  const anchors: RzAnchor[] = [];

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);

    // margin number images
    const ops = await page.getOperatorList();
    let ctm: Matrix = [1, 0, 0, 1, 0, 0];
    const stack: Matrix[] = [];
    ops.fnArray.forEach((fn, i) => {
      const args = ops.argsArray[i] as unknown;
      if (fn === OPS.save) stack.push(ctm);
      else if (fn === OPS.restore) ctm = stack.pop() ?? ctm;
      else if (fn === OPS.transform) ctm = mul(ctm, args as Matrix);
      else if (fn === OPS.paintImageXObject && ctm[4]! > 500 && Math.abs(ctm[0]!) < 20) {
        anchors.push({ page: p, y: ctm[5]! });
      }
    });

    // text
    const tc = await page.getTextContent();
    const items: Item[] = [];
    for (const it of tc.items) {
      if (!('str' in it) || it.str === '') continue;
      const family = tc.styles[it.fontName]?.fontFamily ?? '';
      const fontName = (page.commonObjs.has(it.fontName) ? page.commonObjs.get(it.fontName)?.name : '') ?? '';
      items.push({
        str: it.str,
        x: it.transform[4],
        y: it.transform[5],
        w: it.width,
        height: it.height,
        bold: /bold|black|heavy/i.test(`${fontName} ${family}`),
      });
    }

    // a small item is a superscript only if a body line (height >= 8) sits just below it
    const body = items.filter((i) => i.height >= 8);
    const isSup = (i: Item): boolean => i.height < 8 && body.some((b) => b.y < i.y && i.y - b.y < 8);
    const sups = items.filter((i) => i.str.trim() && isSup(i));
    // footnote numbers (height < 6) sit ~2.5pt above their text baseline, so they match with a wider tolerance
    const rest = items.filter((i) => !isSup(i)).sort((a, b) => Number(a.height < 6) - Number(b.height < 6) || b.y - a.y || a.x - b.x);
    const groups: Item[][] = [];
    for (const it of rest) {
      const tol = it.height < 6 ? 3 : 1;
      const g = groups.find((g) => Math.abs(g[0]!.y - it.y) < tol);
      if (g) g.push(it);
      else groups.push([it]);
    }
    groups.sort((a, b) => b[0]!.y - a[0]!.y);
    const pageLines: PdfLine[] = [];
    for (const g of groups) {
      const y = g[0]!.y;
      g.sort((a, b) => a.x - b.x);
      let text = '';
      let end = g[0]!.x;
      for (const it of g) {
        if (text && it.x - end > 1) text += ' ';
        text += it.str;
        end = it.x + it.w;
      }
      const first = g[0]!;
      pageLines.push({
        page: p,
        y,
        x: first.x,
        height: Math.max(...g.map((i) => i.height)),
        bold: g.filter((i) => i.str.trim()).every((i) => i.bold),
        text: text.trim(),
        items: g.filter((i) => i.str.trim()).map((i) => ({ x: i.x, text: i.str })),
        superscripts: [],
      });
    }
    for (const s of sups) {
      const line = pageLines
        .filter((l) => l.y < s.y && s.y - l.y < 8)
        .sort((a, b) => b.y - a.y)
        .at(-1);
      if (line) line.superscripts.push({ x: s.x, text: s.str });
    }
    for (const l of pageLines) l.superscripts.sort((a, b) => a.x - b.x);
    lines.push(...pageLines.filter((l) => l.y >= 50 && l.text));
  }
  return { lines, anchors };
}
