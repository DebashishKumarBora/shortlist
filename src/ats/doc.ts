// The shared document model: one CV, read three ways, plus the layout facts that decide how ATS parsers cope.

export type ReadName = 'strict' | 'standard' | 'smart';

export interface Line {
  text: string;
  size?: number;
  bold?: boolean;
  page?: number;
  y?: number;
  x?: number;
}

export interface DocFacts {
  kind: 'pdf' | 'docx' | 'txt';
  fileName: string;
  bytes: number;
  pages: number;
  chars: number;
  images: number;
  scanned: boolean;
  /** share of characters that are unreadable (broken fonts, icon fonts) */
  garbled: number;
  icons: number;
  links: { url: string; visible: boolean }[];
  bodyFont?: number;
  minFont?: number;
  columns: boolean;
  tables: number;
  layoutTables: boolean;
  textBoxes: number;
  textBoxChars: number;
  headerFooterText: string;
  tinyText: number;
}

export interface CvDoc {
  reads: Record<ReadName, Line[]>;
  facts: DocFacts;
}

export const READ_LABELS: Record<ReadName, { name: string; about: string }> = {
  strict: { name: 'Strict parser', about: 'Reads text in raw order and skips headers, footers and text boxes, like older and stricter ATS parsers.' },
  standard: { name: 'Standard parser', about: 'Reads the page row by row from left to right, the way many popular ATS parsers flatten a PDF.' },
  smart: { name: 'Smart parser', about: 'Understands columns and layout, like the best modern parsers. This is the reading closest to what you see.' },
};

export function emptyFacts(kind: DocFacts['kind'], fileName: string, bytes: number): DocFacts {
  return {
    kind, fileName, bytes, pages: 1, chars: 0, images: 0, scanned: false, garbled: 0, icons: 0, links: [],
    columns: false, tables: 0, layoutTables: false, textBoxes: 0, textBoxChars: 0, headerFooterText: '', tinyText: 0,
  };
}

/** Character-level health: unreadable glyphs, icon-font characters and consonant soup from broken font maps. */
export function charHealth(text: string): { garbled: number; icons: number } {
  if (!text) return { garbled: 0, icons: 0 };
  let bad = 0;
  let icons = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c === 0xfffd || (c < 32 && c !== 10 && c !== 9)) bad++;
    else if (c >= 0xe000 && c <= 0xf8ff) icons++;
  }
  const words = text.match(/[A-Za-z]{5,}/g) || [];
  const soup = words.filter((w) => !/[aeiouyAEIOUY]/.test(w)).length;
  const soupRatio = words.length > 20 ? soup / words.length : 0;
  const total = Math.max(1, text.length);
  return { garbled: Math.min(1, bad / total + (soupRatio > 0.2 ? soupRatio : 0)), icons };
}

export function linesFromText(text: string): Line[] {
  return text.replace(/\r\n?/g, '\n').split('\n').map((t) => ({ text: t.replace(/\t/g, '   ').trimEnd() })).filter((l) => l.text.trim());
}

export function readTxt(text: string, fileName: string, bytes: number): CvDoc {
  const lines = linesFromText(text);
  const facts = emptyFacts('txt', fileName, bytes);
  facts.chars = text.length;
  const h = charHealth(text);
  facts.garbled = h.garbled;
  facts.icons = h.icons;
  return { reads: { strict: lines, standard: lines, smart: lines }, facts };
}
