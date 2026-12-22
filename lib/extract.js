// Extraction layer (paper section C / utils.py read_resume()).
// PDF -> unpdf (pdf.js), DOCX -> mammoth (paragraphs AND table cells), else plain text.
// The file type is detected from the file's magic bytes first, then its extension.

import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';
import { cleanText } from './engine.js';

export class ExtractionError extends Error {
  constructor(message, code = 'EXTRACTION_FAILED') {
    super(message);
    this.code = code;
  }
}

const MIN_CHARS = 40;

function detectType(buf, filename = '') {
  if (buf.length >= 4 && buf.subarray(0, 4).toString('latin1') === '%PDF') return 'pdf';
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b) return 'docx'; // zip container
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))) return 'doc';
  const ext = filename.toLowerCase().split('.').pop();
  if (ext === 'pdf') return 'pdf';
  if (ext === 'docx') return 'docx';
  if (ext === 'doc') return 'doc';
  return 'text';
}

async function readPdf(buf) {
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(pdf, { mergePages: true });
  return Array.isArray(text) ? text.join('\n') : text;
}

async function readDocx(buf) {
  const { value } = await mammoth.extractRawText({ buffer: buf });
  return value;
}

/**
 * @param {Buffer} buf
 * @param {string} filename
 * @returns {Promise<{text:string, type:string, chars:number}>}
 */
export async function readResume(buf, filename = '') {
  const type = detectType(buf, filename);
  let raw;
  try {
    if (type === 'pdf') raw = await readPdf(buf);
    else if (type === 'docx') raw = await readDocx(buf);
    else if (type === 'doc') {
      throw new ExtractionError('Legacy .doc files are not supported. Please save the resume as PDF or DOCX.', 'UNSUPPORTED_TYPE');
    } else raw = buf.toString('utf8'); // plain-text fallback (paper: "revert to plain text")
  } catch (err) {
    if (err instanceof ExtractionError) throw err;
    throw new ExtractionError(`Could not read "${filename || 'file'}" as a ${type.toUpperCase()} file. It may be corrupted or password protected.`);
  }
  const text = cleanText(raw);
  // Binary data decoded as UTF-8 is full of replacement characters / has almost no words.
  const garbled = (text.match(/\uFFFD/g)?.length ?? 0) > text.length * 0.02;
  const words = text.match(/[\p{L}]{2,}/gu)?.length ?? 0;
  if (type === 'text' && (garbled || words < 8)) {
    throw new ExtractionError(`"${filename || 'The file'}" does not look like a readable resume. Upload a PDF or DOCX file, or paste the resume text.`, 'UNREADABLE');
  }
  if (text.length < MIN_CHARS) {
    throw new ExtractionError(
      type === 'pdf'
        ? `No readable text found in "${filename || 'the PDF'}". It looks like a scanned image; this system has no OCR, so please upload a text-based PDF or DOCX.`
        : `"${filename || 'The file'}" contains too little text to analyse.`,
      'NO_TEXT',
    );
  }
  return { text, type, chars: text.length };
}
