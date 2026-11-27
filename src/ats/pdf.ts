// Reads a PDF CV with pdf.js (in the browser, nothing is uploaded) and rebuilds its text three ways.
import { charHealth, emptyFacts, type CvDoc, type Line } from './doc.ts';

interface Item {
  s: string;
  x: number;
  x1: number;
  y: number;
  size: number;
  bold: boolean;
  eol: boolean;
  page: number;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function readPdf(data: Uint8Array, pdfjs: any, fileName: string): Promise<CvDoc> {
  const facts = emptyFacts('pdf', fileName, data.byteLength);
  const task = pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: false, disableFontFace: true, verbosity: 0 });
  const doc = await task.promise;
  facts.pages = doc.numPages;
  const stream: Line[] = [];
  const rows: Line[] = [];
  const smart: Line[] = [];
  const sizes: number[] = [];
  let allText = '';
  const linkUrls: string[] = [];
  const IMG = new Set([pdfjs.OPS.paintImageXObject, pdfjs.OPS.paintInlineImageXObject, pdfjs.OPS.paintImageMaskXObject, pdfjs.OPS.paintImageXObjectRepeat].filter((x: unknown) => x !== undefined));
  const maxPages = Math.min(doc.numPages, 8);
  for (let p = 1; p <= maxPages; p++) {
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const ops = await page.getOperatorList();
    for (const fn of ops.fnArray) if (IMG.has(fn)) facts.images++;
    const tc = await page.getTextContent();
    const fontBold = new Map<string, boolean>();
    const isBold = (name: string) => {
      if (fontBold.has(name)) return fontBold.get(name)!;
      let b = false;
      try {
        const f = page.commonObjs.has(name) ? page.commonObjs.get(name) : null;
        b = !!(f && (f.bold || f.black || /bold|black|heavy|semibold|demi/i.test(String(f.name || ''))));
      } catch {
        b = false;
      }
      const style = tc.styles?.[name];
      if (!b && style && /bold/i.test(String(style.fontFamily || ''))) b = true;
      fontBold.set(name, b);
      return b;
    };
    const items: Item[] = [];
    for (const it of tc.items as any[]) {
      if (typeof it.str !== 'string') continue;
      const t = it.transform;
      const size = Math.round(Math.hypot(t[2], t[3]) * 10) / 10 || Math.abs(t[0]) || 10;
      const x = t[4];
      const y = vp.height - t[5];
      if (!it.str.trim()) {
        if (it.hasEOL && items.length) items[items.length - 1].eol = true;
        continue;
      }
      items.push({ s: it.str, x, x1: x + (it.width || it.str.length * size * 0.5), y, size, bold: isBold(it.fontName), eol: !!it.hasEOL, page: p });
      for (let k = 0; k < it.str.length; k++) sizes.push(size);
      if (size < 4) facts.tinyText += it.str.length;
    }
    allText += items.map((i) => i.s).join(' ') + '\n';
    try {
      const ann = await page.getAnnotations();
      for (const a of ann) if (a.subtype === 'Link' && a.url) linkUrls.push(String(a.url));
    } catch {
      /* annotations are optional */
    }
    stream.push(...streamOrder(items));
    rows.push(...rowOrder(items));
    const split = findColumns(items, vp.width);
    if (split) facts.columns = true;
    smart.push(...(split ? columnOrder(items, split, vp.width) : rowOrder(items)));
  }
  facts.chars = allText.replace(/\s/g, '').length;
  const h = charHealth(allText);
  facts.garbled = h.garbled;
  facts.icons = h.icons;
  facts.scanned = facts.chars < 150 && facts.images > 0;
  const flat = allText.toLowerCase();
  facts.links = Array.from(new Set(linkUrls)).map((url) => {
    const bare = url.replace(/^mailto:|^tel:|^https?:\/\/(www\.)?/i, '').replace(/\/$/, '').toLowerCase();
    return { url, visible: bare.length > 0 && flat.replace(/\s/g, '').includes(bare.replace(/\s/g, '')) };
  });
  if (sizes.length) {
    const sorted = sizes.slice().sort((a, b) => a - b);
    const counts = new Map<number, number>();
    for (const s of sizes) counts.set(Math.round(s), (counts.get(Math.round(s)) || 0) + 1);
    facts.bodyFont = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0][0];
    facts.minFont = sorted[Math.floor(sorted.length * 0.03)];
  }
  try {
    await doc.destroy();
  } catch {
    /* ignore */
  }
  return { reads: { strict: stream, standard: rows, smart }, facts };
}

function mkLine(parts: Item[], text: string): Line {
  const chars = parts.reduce((n, p) => n + p.s.length, 0) || 1;
  const boldChars = parts.filter((p) => p.bold).reduce((n, p) => n + p.s.length, 0);
  return {
    text: text.replace(/\s+$/, ''),
    size: Math.max(...parts.map((p) => p.size)),
    bold: boldChars / chars > 0.6,
    page: parts[0].page,
    y: parts[0].y,
    x: Math.min(...parts.map((p) => p.x)),
  };
}

/** Content-stream order: what simple text extractors produce. */
export function streamOrder(items: Item[]): Line[] {
  const out: Line[] = [];
  let cur: Item[] = [];
  let text = '';
  const flush = () => {
    if (cur.length && text.trim()) out.push(mkLine(cur, text));
    cur = [];
    text = '';
  };
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const prev = cur[cur.length - 1];
    if (prev && (Math.abs(it.y - prev.y) > prev.size * 0.6 || it.x < prev.x - 2)) flush();
    const last = cur[cur.length - 1];
    if (last && it.x - last.x1 > last.size * 0.15 && !/\s$/.test(text) && !/^\s/.test(it.s)) text += ' ';
    cur.push(it);
    text += it.s;
    if (it.eol) flush();
  }
  flush();
  return out;
}

/** Row order: every text piece on the same height becomes one line, across the whole page width. */
export function rowOrder(items: Item[]): Line[] {
  const sorted = items.slice().sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: Item[][] = [];
  for (const it of sorted) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row[0].y - it.y) <= Math.max(row[0].size, it.size) * 0.45) row.push(it);
    else rows.push([it]);
  }
  return rows.map((r) => {
    r.sort((a, b) => a.x - b.x);
    let text = '';
    for (let i = 0; i < r.length; i++) {
      const it = r[i];
      if (i > 0) {
        const gap = it.x - r[i - 1].x1;
        if (gap > it.size * 2.2) text += '   ';
        else if (gap > it.size * 0.15 && !/\s$/.test(text) && !/^\s/.test(it.s)) text += ' ';
      }
      text += it.s;
    }
    return mkLine(r, text);
  }).filter((l) => l.text.trim());
}

/** Finds a clear vertical gutter between two columns of text. */
export function findColumns(items: Item[], width: number): { a: number; b: number } | null {
  const body = items.filter((i) => i.s.trim().length > 0);
  if (body.length < 12) return null;
  const bins = new Int32Array(Math.ceil(width) + 1);
  for (const it of body) for (let x = Math.max(0, Math.floor(it.x)); x <= Math.min(width, Math.ceil(it.x1)); x++) bins[x]++;
  const lo = Math.floor(width * 0.15);
  const hi = Math.ceil(width * 0.85);
  const limit = Math.max(1, Math.floor(body.length * 0.03));
  let best: { a: number; b: number; score: number } | null = null;
  let start = -1;
  for (let x = lo; x <= hi; x++) {
    const empty = bins[x] <= limit;
    if (empty && start < 0) start = x;
    if ((!empty || x === hi) && start >= 0) {
      const end = empty ? x : x - 1;
      if (end - start >= 8) {
        const left = body.filter((i) => i.x1 <= start + 1).length;
        const right = body.filter((i) => i.x >= end - 1).length;
        const minSide = Math.min(left, right) / body.length;
        if (minSide >= 0.18) {
          const score = minSide * (end - start);
          if (!best || score > best.score) best = { a: start, b: end, score };
        }
      }
      start = -1;
    }
  }
  return best ? { a: best.a, b: best.b } : null;
}

export function columnOrder(items: Item[], split: { a: number; b: number }, width = 600): Line[] {
  // Text that crosses the gutter is a full-width heading only when it is really wide; otherwise it overflowed its column.
  const cross = items.filter((i) => i.x < split.a - 1 && i.x1 > split.b + 1 && i.x1 - i.x > width * 0.45);
  const left = items.filter((i) => !cross.includes(i) && i.x < (split.a + split.b) / 2);
  const right = items.filter((i) => !cross.includes(i) && !left.includes(i));
  const colTop = Math.min(...[...left, ...right].map((i) => i.y));
  const head = cross.filter((i) => i.y < colTop);
  const tail = cross.filter((i) => i.y >= colTop);
  return [...rowOrder(head), ...rowOrder(left), ...rowOrder(right), ...rowOrder(tail)];
}
