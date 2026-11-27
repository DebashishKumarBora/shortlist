// Reads a Word (.docx) CV directly from its XML, so we can see what parsers skip: text boxes, tables, headers.
import { unzipSync, strFromU8 } from 'fflate';
import { charHealth, emptyFacts, type CvDoc, type Line } from './doc.ts';

interface Para {
  text: string;
  bold: boolean;
  size?: number;
  heading: boolean;
  inTable: boolean;
  inBox: boolean;
  cellIndex?: number;
  rowCells?: number;
}

const TOKEN = /<(\/?)([\w:]+)((?:\s+[\w:.-]+\s*=\s*"[^"]*")*)\s*(\/?)>|([^<]+)/g;

function attr(attrs: string, name: string): string | undefined {
  const m = attrs.match(new RegExp('\\b' + name.replace(':', '\\:') + '\\s*=\\s*"([^"]*)"'));
  return m ? m[1] : undefined;
}

function unescapeXml(s: string): string {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&');
}

/** Walks WordprocessingML and returns paragraphs in document order, marking tables and text boxes. */
export function paragraphs(xml: string): { paras: Para[]; boxParas: { at: number; para: Para }[]; tables: number; layoutTables: boolean; columns: boolean; drawings: number; sizes: number[] } {
  const paras: Para[] = [];
  const boxParas: { at: number; para: Para }[] = [];
  const sizes: number[] = [];
  let tableDepth = 0;
  let boxDepth = 0;
  let tables = 0;
  let layoutTables = false;
  let drawings = 0;
  let columns = false;
  let cur: Para | null = null;
  const stack: Para[] = [];
  let inT = false;
  let runBold = false;
  let runSize: number | undefined;
  let rowCells = 0;
  let cellIdx = -1;
  let tableCells: number[] = [];
  TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN.exec(xml))) {
    const [, close, tag, attrs, self, text] = m;
    if (text !== undefined) {
      if (inT && cur) cur.text += unescapeXml(text);
      continue;
    }
    if (tag === 'w:tbl') {
      if (!close) {
        tableDepth++;
        tables++;
        tableCells = [];
      } else {
        tableDepth--;
        if (tableCells.some((n) => n >= 2)) layoutTables = true;
      }
    } else if (tag === 'w:tr' && !close) {
      rowCells = 0;
      cellIdx = -1;
    } else if (tag === 'w:tr' && close) {
      tableCells.push(rowCells);
    } else if (tag === 'w:tc' && !close) {
      rowCells++;
      cellIdx++;
    } else if (tag === 'w:txbxContent') {
      boxDepth += close ? -1 : 1;
    } else if (tag === 'w:drawing' && !close) {
      drawings++;
    } else if (tag === 'w:cols' && attr(attrs, 'w:num') && Number(attr(attrs, 'w:num')) > 1) {
      columns = true;
    } else if (tag === 'w:p') {
      if (!close && !self) {
        if (cur) stack.push(cur);
        cur = { text: '', bold: false, heading: false, inTable: tableDepth > 0, inBox: boxDepth > 0, cellIndex: tableDepth > 0 ? cellIdx : undefined };
      } else if (close && cur) {
        if (cur.inBox) boxParas.push({ at: paras.length, para: cur });
        else paras.push(cur);
        cur = stack.pop() || null;
      }
    } else if (tag === 'w:pStyle' && cur) {
      const v = attr(attrs, 'w:val') || '';
      if (/heading|title/i.test(v)) cur.heading = true;
    } else if (tag === 'w:r' && !close) {
      runBold = false;
      runSize = undefined;
    } else if (tag === 'w:b' && cur) {
      const v = attr(attrs, 'w:val');
      runBold = v === undefined || v === '1' || v === 'true';
    } else if (tag === 'w:sz') {
      const v = Number(attr(attrs, 'w:val'));
      if (v) runSize = v / 2;
    } else if (tag === 'w:t') {
      inT = !close && !self;
      if (!close && cur) {
        if (runBold) cur.bold = true;
        if (runSize) {
          cur.size = Math.max(cur.size || 0, runSize);
          sizes.push(runSize);
        }
      }
    } else if ((tag === 'w:tab' || tag === 'w:ptab') && cur && self) {
      cur.text += '   ';
    } else if ((tag === 'w:br' || tag === 'w:cr') && cur && self) {
      cur.text += '\n';
    }
  }
  return { paras, boxParas, tables, layoutTables, columns, drawings, sizes };
}

function toLines(ps: Para[]): Line[] {
  const out: Line[] = [];
  for (const p of ps) {
    for (const part of p.text.split('\n')) {
      const t = part.replace(/\s+$/, '');
      if (t.trim()) out.push({ text: t, bold: p.bold || p.heading, size: p.size });
    }
  }
  return out;
}

export function readDocx(data: Uint8Array, fileName: string): CvDoc {
  const facts = emptyFacts('docx', fileName, data.byteLength);
  const files = unzipSync(data, { filter: (f) => /^word\/(document|header\d*|footer\d*)\.xml$|^word\/_rels\/document\.xml\.rels$|^docProps\/app\.xml$/.test(f.name) });
  const docXml = files['word/document.xml'] ? strFromU8(files['word/document.xml']) : '';
  if (!docXml) throw new Error('This Word file has no readable body.');
  const body = paragraphs(docXml);
  const headerParas: Para[] = [];
  const footerParas: Para[] = [];
  for (const [name, bytes] of Object.entries(files)) {
    if (/word\/header\d*\.xml/.test(name)) headerParas.push(...paragraphs(strFromU8(bytes)).paras);
    if (/word\/footer\d*\.xml/.test(name)) footerParas.push(...paragraphs(strFromU8(bytes)).paras);
  }
  const rels = files['word/_rels/document.xml.rels'] ? strFromU8(files['word/_rels/document.xml.rels']) : '';
  const linkUrls = Array.from(rels.matchAll(/Target="(https?:[^"]+|mailto:[^"]+)"[^>]*TargetMode="External"/g)).map((x) => unescapeXml(x[1]));
  const app = files['docProps/app.xml'] ? strFromU8(files['docProps/app.xml']) : '';
  const pages = Number((app.match(/<Pages>(\d+)<\/Pages>/) || [])[1]) || 0;

  const smartParas: Para[] = [];
  let bi = 0;
  for (let i = 0; i <= body.paras.length; i++) {
    while (bi < body.boxParas.length && body.boxParas[bi].at === i) smartParas.push(body.boxParas[bi++].para);
    if (i < body.paras.length) smartParas.push(body.paras[i]);
  }
  const strict = toLines(body.paras);
  const standard = [...toLines(headerParas), ...toLines(body.paras), ...toLines(body.boxParas.map((b) => b.para)), ...toLines(footerParas)];
  const smart = [...toLines(headerParas), ...toLines(smartParas), ...toLines(footerParas)];

  const allText = smart.map((l) => l.text).join('\n');
  facts.chars = allText.replace(/\s/g, '').length;
  const h = charHealth(allText);
  facts.garbled = h.garbled;
  facts.icons = h.icons;
  facts.images = body.drawings;
  facts.tables = body.tables;
  facts.layoutTables = body.layoutTables;
  facts.columns = body.columns;
  facts.textBoxes = body.boxParas.length;
  facts.textBoxChars = body.boxParas.reduce((n, b) => n + b.para.text.length, 0);
  facts.headerFooterText = [...headerParas, ...footerParas].map((p) => p.text).join(' ').trim();
  facts.pages = pages || Math.max(1, Math.round(facts.chars / 3200));
  facts.scanned = facts.chars < 150 && facts.images > 0;
  const flat = allText.toLowerCase().replace(/\s/g, '');
  facts.links = Array.from(new Set(linkUrls)).map((url) => {
    const bare = url.replace(/^mailto:|^https?:\/\/(www\.)?/i, '').replace(/\/$/, '').toLowerCase();
    return { url, visible: flat.includes(bare.replace(/\s/g, '')) };
  });
  if (body.sizes.length) {
    const counts = new Map<number, number>();
    for (const s of body.sizes) counts.set(s, (counts.get(s) || 0) + 1);
    facts.bodyFont = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0][0];
    facts.minFont = Math.min(...body.sizes);
  }
  return { reads: { strict, standard, smart }, facts };
}
