/**
 * ═══════════════════════════════════════════════════════════════════
 *  Chunker — Split text into overlapping token-sized chunks
 * ═══════════════════════════════════════════════════════════════════
 *
 * Configuration:
 *   chunkSize:  500 tokens  (~375 words, since 1 word ≈ 1.33 tokens)
 *   overlap:    75 tokens   (~56 words)
 *
 * Token approximation:
 *   Since a full tokenizer is not available, we use word-based
 *   approximation: 1 word ≈ 1.33 tokens (standard GPT estimate).
 *   So 500 tokens ≈ 375 words, 75 tokens ≈ 56 words.
 */

const logger = require('../utils/logger');

// ─── Configuration ──────────────────────────────────────────────────────────
const CHUNK_SIZE_TOKENS = 500;
const CHUNK_OVERLAP_TOKENS = 75;

// Word-based approximation: 1 word ≈ 1.33 tokens for English text
const TOKENS_PER_WORD = 1.33;
const CHUNK_SIZE_WORDS = Math.round(CHUNK_SIZE_TOKENS / TOKENS_PER_WORD);   // ~375 words
const OVERLAP_WORDS = Math.round(CHUNK_OVERLAP_TOKENS / TOKENS_PER_WORD);   // ~56 words

/**
 * Splits document text into overlapping chunks.
 *
 * Each chunk contains:
 *   - content:  the chunk text
 *   - source:   filename or identifier
 *   - metadata: { chunkIndex, pageNumber }
 *
 * @param {string} text - Full document text
 * @param {string} source - Source identifier (e.g., filename)
 * @param {number|null} totalPages - Total pages (for page estimation)
 * @returns {Array<{content: string, source: string, metadata: object}>}
 */
function chunkDocument(text, source, totalPages = null) {
  if (!text || typeof text !== 'string' || text.trim().length === 0) {
    logger.warn(`Empty text received for chunking from source: ${source}`);
    return [];
  }

  // Normalize whitespace
  const cleanedText = text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

  // Split into words
  const words = cleanedText.split(/\s+/);

  // If the entire document fits in one chunk, return it as-is
  if (words.length <= CHUNK_SIZE_WORDS) {
    return [{
      content: cleanedText,
      source: source,
      metadata: { chunkIndex: 0, pageNumber: 1 },
    }];
  }

  const chunks = [];
  let startIndex = 0;
  let chunkIndex = 0;

  while (startIndex < words.length) {
    // Grab a window of words
    const endIndex = Math.min(startIndex + CHUNK_SIZE_WORDS, words.length);
    const chunkWords = words.slice(startIndex, endIndex);
    const chunkContent = chunkWords.join(' ');

    // Estimate page number based on word position
    let pageNumber = null;
    if (totalPages && totalPages > 0) {
      pageNumber = Math.max(1, Math.ceil((startIndex / words.length) * totalPages));
      pageNumber = Math.min(pageNumber, totalPages);
    }

    chunks.push({
      content: chunkContent,
      source: source,
      metadata: {
        chunkIndex: chunkIndex,
        pageNumber: pageNumber,
      },
    });

    chunkIndex++;

    // Advance the window, subtracting overlap
    // If we've reached the end, stop
    if (endIndex >= words.length) break;

    // Move forward by (chunkSize - overlap) words
    startIndex += (CHUNK_SIZE_WORDS - OVERLAP_WORDS);
  }

  logger.info(`Chunked "${source}" into ${chunks.length} chunks (~${CHUNK_SIZE_WORDS} words each, ${OVERLAP_WORDS} word overlap)`);
  return chunks;
}

module.exports = {
  chunkDocument,
  CHUNK_SIZE_TOKENS,
  CHUNK_OVERLAP_TOKENS,
};
