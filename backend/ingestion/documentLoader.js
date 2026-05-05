/**
 * ═══════════════════════════════════════════════════════════════════
 *  Document Loader — Extract raw text from files
 * ═══════════════════════════════════════════════════════════════════
 *
 * Loads files and extracts plain text content.
 *
 * Supported formats:
 *   .txt  — Plain text (direct read)
 *   .md   — Markdown (direct read)
 *   .csv  — CSV (direct read)
 *   .pdf  — PDF files (uses pdf-parse)
 *   .docx — Word documents (uses mammoth)
 *   .xlsx — Excel spreadsheets (uses xlsx)
 */

const fs = require('fs');
const path = require('path');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const XLSX = require('xlsx');
const logger = require('../utils/logger');

/**
 * Loads a single file and extracts its text content.
 *
 * @param {string} filePath - Path to the file (absolute or relative)
 * @returns {Promise<{text: string, source: string, pages: number|null}>}
 */
async function loadDocument(filePath) {
  const absolutePath = path.resolve(filePath);
  const extension = path.extname(absolutePath).toLowerCase();
  const fileName = path.basename(absolutePath);

  // Validate file exists
  if (!fs.existsSync(absolutePath)) {
    throw new Error(`File not found: ${absolutePath}`);
  }

  logger.info(`Loading document: ${fileName} (${extension})`);

  switch (extension) {
    case '.txt':
    case '.md':
    case '.csv':
      return loadTextFile(absolutePath, fileName);

    case '.pdf':
      return await loadPDF(absolutePath, fileName);

    case '.docx':
      return await loadDOCX(absolutePath, fileName);

    case '.xlsx':
      return loadXLSX(absolutePath, fileName);

    default:
      throw new Error(`Unsupported file type: ${extension}. Supported: .txt, .pdf, .md, .csv, .docx, .xlsx`);
  }
}

/**
 * Reads a plain text file and returns its content.
 *
 * @param {string} filePath - Absolute path to the file
 * @param {string} fileName - Original filename (used as source identifier)
 * @returns {{text: string, source: string, pages: null}}
 */
function loadTextFile(filePath, fileName) {
  const content = fs.readFileSync(filePath, 'utf-8');
  logger.info(`  Loaded ${content.length} characters from ${fileName}`);

  return {
    text: content,
    source: fileName,
    pages: null,
  };
}

/**
 * Extracts text from a PDF file using pdf-parse.
 * Also captures page count for metadata.
 *
 * @param {string} filePath - Absolute path to the PDF
 * @param {string} fileName - Original filename (used as source identifier)
 * @returns {Promise<{text: string, source: string, pages: number|null}>}
 */
async function loadPDF(filePath, fileName) {
  const dataBuffer = fs.readFileSync(filePath);
  const data = await pdfParse(dataBuffer);

  logger.info(`  Loaded ${data.text.length} characters from ${fileName} (${data.numpages} pages)`);

  return {
    text: data.text || '',
    source: fileName,
    pages: data.numpages || null,
  };
}

/**
 * Extracts text from a DOCX file using mammoth.
 * Mammoth converts Word documents to plain text, stripping formatting.
 *
 * @param {string} filePath - Absolute path to the DOCX
 * @param {string} fileName - Original filename (used as source identifier)
 * @returns {Promise<{text: string, source: string, pages: null}>}
 */
async function loadDOCX(filePath, fileName) {
  const dataBuffer = fs.readFileSync(filePath);
  const result = await mammoth.extractRawText({ buffer: dataBuffer });

  logger.info(`  Loaded ${result.value.length} characters from ${fileName}`);

  if (result.messages && result.messages.length > 0) {
    result.messages.forEach(msg => {
      logger.warn(`  DOCX warning: ${msg.message}`);
    });
  }

  return {
    text: result.value || '',
    source: fileName,
    pages: null, // DOCX doesn't have reliable page count from mammoth
  };
}

/**
 * Extracts text from an XLSX file using the xlsx library.
 * Converts each sheet to CSV-like text and concatenates them.
 *
 * @param {string} filePath - Absolute path to the XLSX
 * @param {string} fileName - Original filename (used as source identifier)
 * @returns {{text: string, source: string, pages: number}}
 */
function loadXLSX(filePath, fileName) {
  const workbook = XLSX.readFile(filePath);
  const sheetTexts = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    // Convert sheet to CSV string for text extraction
    const csv = XLSX.utils.sheet_to_csv(sheet);
    if (csv.trim()) {
      sheetTexts.push(`--- Sheet: ${sheetName} ---\n${csv}`);
    }
  }

  const fullText = sheetTexts.join('\n\n');
  logger.info(`  Loaded ${fullText.length} characters from ${fileName} (${workbook.SheetNames.length} sheets)`);

  return {
    text: fullText,
    source: fileName,
    pages: workbook.SheetNames.length,
  };
}

module.exports = {
  loadDocument,
};
