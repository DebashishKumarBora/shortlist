// A small PDF writer for CVs and letters: standard fonts every reader knows, real text in reading order, one column,
// clickable email and links. No images, no text boxes, nothing an ATS parser can lose.
import { zlibSync } from 'fflate';
import { WIDTHS, WIN_ANSI_HIGH } from './afm.ts';
import type { Block, Doc } from './render.ts';

export interface PdfOptions {
  page?: 'A4' | 'Letter';
  style?: 'modern' | 'classic';
  /** Plain letter layout: paragraphs with space between, no section rules. */
  letter?: boolean;
  compress?: boolean;
}

export interface PdfResult {
  bytes: Uint8Array;
  pages: number;
  /** Characters the standard fonts cannot show, and what was used instead. */
  replaced: string[];
}

const SUBS: Record<string, string> = {
  '₹': 'INR ', '→': '->', '←': '<-', '≈': '~', '≤': '<=', '≥': '>=', '−': '-', '‐': '-', '‑': '-', '‒': '-', '―': '-',
  '✓': '*', '✔': '*', '★': '*', '☆': '*', '▪': '•', '●': '•', '◦': '•', '■': '•', '➢': '•', '►': '•', ' ': ' ', '​': '',
};

/** Unicode text to WinAnsi bytes, with readable stand-ins for what the standard fonts lack. */
export function toWinAnsi(text: string, replaced?: Set<string>): number[] {
  const out: number[] = [];
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if ((c >= 32 && c <= 126) || (c >= 160 && c <= 255)) {
      out.push(c);
      continue;
    }
    const hi = WIN_ANSI_HIGH[c];
    if (hi) {
      out.push(hi);
      continue;
    }
    const sub = SUBS[ch];
    if (sub !== undefined) {
      if (replaced && ch.trim()) replaced.add(ch);
      for (const s of sub) out.push(s === '•' ? 149 : s.charCodeAt(0));
      continue;
    }
    const plain = ch.normalize('NFKD').replace(/[̀-ͯ]/g, '');
    if (plain && plain !== ch && [...plain].every((p) => p.charCodeAt(0) >= 32 && p.charCodeAt(0) <= 126)) {
      for (const p of plain) out.push(p.charCodeAt(0));
      continue;
    }
    if (replaced) replaced.add(ch);
    out.push(63);
  }
  return out;
}

function widthOf(bytes: number[], font: string, size: number): number {
  const w = WIDTHS[font];
  let n = 0;
  for (const b of bytes) n += b >= 32 ? w[b - 32] || 500 : 0;
  return (n * size) / 1000;
}

function pdfString(bytes: number[]): string {
  let s = '(';
  for (const b of bytes) {
    if (b === 40 || b === 41 || b === 92) s += '\\' + String.fromCharCode(b);
    else if (b < 32 || b > 126) s += '\\' + b.toString(8).padStart(3, '0');
    else s += String.fromCharCode(b);
  }
  return s + ')';
}

function textString(t: string): string {
  return pdfString(toWinAnsi(t));
}

/** Splits text into lines that fit a width, breaking at spaces, and inside very long words if needed. */
export function wrap(text: string, font: string, size: number, width: number, replaced?: Set<string>): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  const fits = (s: string) => widthOf(toWinAnsi(s, replaced), font, size) <= width;
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w;
    if (fits(next)) {
      cur = next;
      continue;
    }
    if (cur) lines.push(cur);
    if (fits(w)) {
      cur = w;
      continue;
    }
    let part = '';
    for (const ch of w) {
      if (fits(part + ch)) part += ch;
      else {
        lines.push(part);
        part = ch;
      }
    }
    cur = part;
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

interface Style {
  font: string;
  size: number;
  gray: number;
  before: number;
  after: number;
  indent: number;
  lead: number;
}

/** Wraps a list line ("Marketing: Google Ads, Search Engine Optimization") between items, so no skill is split across lines. */
export function wrapItems(text: string, font: string, size: number, width: number, replaced?: Set<string>): string[] {
  const units = text.split(/(?<=,)\s+/);
  const lines: string[] = [];
  let cur = '';
  const fits = (s: string) => widthOf(toWinAnsi(s, replaced), font, size) <= width;
  for (const u of units) {
    const next = cur ? cur + ' ' + u : u;
    if (fits(next)) {
      cur = next;
      continue;
    }
    if (cur) lines.push(cur);
    if (fits(u)) cur = u;
    else {
      const parts = wrap(u, font, size, width, replaced);
      lines.push(...parts.slice(0, -1));
      cur = parts[parts.length - 1];
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

export function writePdf(doc: Doc, o: PdfOptions = {}): PdfResult {
  const [W, H] = o.page === 'Letter' ? [612, 792] : [595.28, 841.89];
  const classic = o.style === 'classic';
  const REG = classic ? 'Times-Roman' : 'Helvetica';
  const BOLD = classic ? 'Times-Bold' : 'Helvetica-Bold';
  const ML = 54;
  const MR = 54;
  const MT = 50;
  const MB = 50;
  const usable = W - ML - MR;
  const replaced = new Set<string>();
  const letter = !!o.letter;
  const S: Record<string, Style> = {
    name: { font: BOLD, size: letter ? 15 : 20, gray: 0, before: 0, after: letter ? 2 : 4, indent: 0, lead: 1.15 },
    contact: { font: REG, size: 9.5, gray: 0.25, before: 0, after: letter ? 14 : 3, indent: 0, lead: 1.3 },
    headline: { font: BOLD, size: 11, gray: 0.15, before: 2, after: 2, indent: 0, lead: 1.3 },
    heading: { font: BOLD, size: 10.5, gray: 0, before: 11, after: 5, indent: 0, lead: 1.2 },
    para: { font: REG, size: 10, gray: 0, before: letter ? 0 : 1, after: letter ? 10 : 2, indent: 0, lead: letter ? 1.45 : 1.34 },
    line: { font: REG, size: 10, gray: 0, before: 0, after: 2, indent: 0, lead: 1.34 },
    role: { font: BOLD, size: 10.5, gray: 0, before: 6, after: 0, indent: 0, lead: 1.3 },
    meta: { font: REG, size: 9.5, gray: 0.3, before: 0, after: 2, indent: 0, lead: 1.3 },
    bullet: { font: REG, size: 10, gray: 0, before: 0, after: 1.5, indent: 12, lead: 1.32 },
    entry: { font: REG, size: 10, gray: 0, before: 0, after: 2, indent: 0, lead: 1.32 },
  };
  type Op = { page: number; s: string };
  const ops: Op[] = [];
  const annots: { page: number; rect: [number, number, number, number]; url: string }[] = [];
  let page = 0;
  let y = H - MT;
  const newPage = () => {
    page++;
    y = H - MT;
  };
  const emit = (s: string) => ops.push({ page, s });
  const drawText = (x: number, yy: number, font: string, size: number, gray: number, bytes: number[]) => {
    emit(gray + ' g BT /' + (font === BOLD ? 'F2' : 'F1') + ' ' + size + ' Tf 1 0 0 1 ' + x.toFixed(2) + ' ' + yy.toFixed(2) + ' Tm ' + pdfString(bytes) + ' Tj ET');
  };
  const blocks: Block[] = doc.blocks;
  // Space a block and the lines after it need, so headings and role titles never sit alone at a page bottom.
  const heightOf = (b: Block) => {
    const st = S[b.kind] || S.para;
    const lines = (b.kind === 'line' ? wrapItems : wrap)(b.kind === 'heading' ? b.text.toUpperCase() : b.text, st.font, st.size, usable - st.indent, replaced).length;
    return st.before + lines * st.size * st.lead + st.after;
  };
  blocks.forEach((b, bi) => {
    const st = S[b.kind] || S.para;
    let need = heightOf(b);
    if (b.kind === 'heading' || b.kind === 'role') {
      for (let k = bi + 1; k < Math.min(blocks.length, bi + 3); k++) need += heightOf(blocks[k]);
    }
    if (y - need < MB && y < H - MT - 1) newPage();
    if (y < H - MT - 1) y -= st.before;
    const text = b.kind === 'heading' ? b.text.toUpperCase() : b.text;
    if (b.kind === 'contact' && b.parts?.length) {
      // One line of items with " | " between them, wrapped as a whole; each link gets its own clickable area.
      const sep = '  |  ';
      const items = b.parts;
      let x = ML;
      let lineY = y - st.size;
      items.forEach((p, i) => {
        const piece = (i ? sep : '') + p.text;
        const bytes = toWinAnsi(piece, replaced);
        let wpx = widthOf(bytes, st.font, st.size);
        if (x + wpx > ML + usable && x > ML) {
          lineY -= st.size * st.lead;
          x = ML;
          const nb = toWinAnsi(p.text, replaced);
          wpx = widthOf(nb, st.font, st.size);
          drawText(x, lineY, st.font, st.size, st.gray, nb);
          if (p.url) annots.push({ page, rect: [x, lineY - 2, x + wpx, lineY + st.size], url: p.url });
          x += wpx;
          return;
        }
        drawText(x, lineY, st.font, st.size, st.gray, bytes);
        if (p.url) {
          const pre = i ? widthOf(toWinAnsi(sep), st.font, st.size) : 0;
          annots.push({ page, rect: [x + pre, lineY - 2, x + wpx, lineY + st.size], url: p.url });
        }
        x += wpx;
      });
      y = lineY - st.size * (st.lead - 1) - st.after;
      return;
    }
    const lines = (b.kind === 'line' ? wrapItems : wrap)(text, st.font, st.size, usable - st.indent, replaced);
    lines.forEach((ln, li) => {
      if (y - st.size * st.lead < MB) newPage();
      const base = y - st.size;
      if (b.kind === 'bullet' && li === 0) drawText(ML + 2, base, REG, st.size, st.gray, [149]);
      drawText(ML + st.indent, base, st.font, st.size, st.gray, toWinAnsi(ln, replaced));
      y -= st.size * st.lead;
    });
    if (b.kind === 'heading' && !letter) {
      const ry = y + st.size * (st.lead - 1) - 2.5;
      emit('0.55 G 0.6 w ' + ML + ' ' + ry.toFixed(2) + ' m ' + (W - MR) + ' ' + ry.toFixed(2) + ' l S');
    }
    y -= st.after;
  });

  // Assemble the file.
  const pageCount = page + 1;
  const offsets: number[] = [];
  const chunks: Uint8Array[] = [];
  let size = 0;
  const push = (data: string | Uint8Array) => {
    const u = typeof data === 'string' ? latin1(data) : data;
    chunks.push(u);
    size += u.length;
  };
  const obj = (n: number, body: string | Uint8Array, stream?: Uint8Array) => {
    offsets[n] = size;
    push(n + ' 0 obj\n');
    if (stream) {
      push(body as string);
      push('\nstream\n');
      push(stream);
      push('\nendstream');
    } else push(body);
    push('\nendobj\n');
  };
  push('%PDF-1.4\n%âãÏÓ\n');
  const now = new Date();
  const d = 'D:' + now.getUTCFullYear() + pad(now.getUTCMonth() + 1) + pad(now.getUTCDate()) + pad(now.getUTCHours()) + pad(now.getUTCMinutes()) + pad(now.getUTCSeconds()) + 'Z';
  // 1 catalog, 2 pages, 3 regular font, 4 bold font, 5 info, then per page: page, content, annotations.
  let next = 6;
  const pageObjs: number[] = [];
  const pageBodies: { page: number; content: number; annots: number[] }[] = [];
  for (let p = 0; p < pageCount; p++) {
    const pg = next++;
    const content = next++;
    const an = annots.filter((a) => a.page === p).map(() => next++);
    pageObjs.push(pg);
    pageBodies.push({ page: pg, content, annots: an });
  }
  obj(1, '<< /Type /Catalog /Pages 2 0 R /Lang (en) >>');
  obj(2, '<< /Type /Pages /Kids [' + pageObjs.map((n) => n + ' 0 R').join(' ') + '] /Count ' + pageCount + ' >>');
  obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /' + REG + ' /Encoding /WinAnsiEncoding >>');
  obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /' + BOLD + ' /Encoding /WinAnsiEncoding >>');
  obj(5, '<< /Title ' + textString(doc.title) + ' /Author ' + textString(doc.author) + ' /Creator (Shortlist CV studio) /Producer (Shortlist) /CreationDate (' + d + ') >>');
  for (let p = 0; p < pageCount; p++) {
    const pb = pageBodies[p];
    const content = ops.filter((x) => x.page === p).map((x) => x.s).join('\n');
    const raw = latin1(content);
    const data = o.compress === false ? raw : zlibSync(raw, { level: 9 });
    obj(pb.page, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + pb.content + ' 0 R' + (pb.annots.length ? ' /Annots [' + pb.annots.map((n) => n + ' 0 R').join(' ') + ']' : '') + ' >>');
    obj(pb.content, '<< /Length ' + data.length + (o.compress === false ? '' : ' /Filter /FlateDecode') + ' >>', data);
    const pa = annots.filter((a) => a.page === p);
    pb.annots.forEach((n, i) => {
      const a = pa[i];
      obj(n, '<< /Type /Annot /Subtype /Link /Rect [' + a.rect.map((v) => v.toFixed(2)).join(' ') + '] /Border [0 0 0] /A << /S /URI /URI ' + pdfString(Array.from(a.url, (c) => c.charCodeAt(0) & 255)) + ' >> >>');
    });
  }
  const xref = size;
  const total = next;
  let x = 'xref\n0 ' + total + '\n0000000000 65535 f \n';
  for (let i = 1; i < total; i++) x += String(offsets[i] || 0).padStart(10, '0') + ' 00000 n \n';
  push(x);
  push('trailer\n<< /Size ' + total + ' /Root 1 0 R /Info 5 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return { bytes: out, pages: pageCount, replaced: Array.from(replaced) };
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function latin1(s: string): Uint8Array {
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255;
  return u;
}
