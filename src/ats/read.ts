// Opens a CV file of any common type and returns the three readings plus layout facts.
import { readTxt, type CvDoc } from './doc.ts';
import { readDocx } from './docx.ts';
import { readPdf } from './pdf.ts';

export class CvFileError extends Error {}

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function readCv(bytes: Uint8Array, fileName: string, pdfjs?: any): Promise<CvDoc> {
  const ext = (fileName.split('.').pop() || '').toLowerCase();
  const head = String.fromCharCode(...bytes.slice(0, 5));
  if (ext === 'pdf' || head === '%PDF-') {
    if (!pdfjs) throw new CvFileError('PDF reader is not loaded.');
    return readPdf(bytes, pdfjs, fileName);
  }
  if (ext === 'docx' || (head.startsWith('PK') && ext !== 'zip')) return readDocx(bytes, fileName);
  if (ext === 'txt' || ext === 'md' || ext === 'text') return readTxt(new TextDecoder().decode(bytes), fileName, bytes.byteLength);
  if (ext === 'doc') throw new CvFileError('Old Word (.doc) files are hard for many ATS. Save it as .docx or PDF in Word, then upload again.');
  if (['png', 'jpg', 'jpeg', 'heic', 'webp'].includes(ext)) throw new CvFileError('This is a picture of a CV. ATS software cannot read pictures. Upload the PDF or Word file instead.');
  if (['pages', 'odt', 'rtf'].includes(ext)) throw new CvFileError('Export this file as PDF or .docx first. Many ATS cannot open .' + ext + ' files.');
  throw new CvFileError('Upload a PDF, Word (.docx) or text file.');
}
