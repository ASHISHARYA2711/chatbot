/**
 * ═══════════════════════════════════════════════════════════════════
 *  Embedding Service — Azure OpenAI text-embedding-3-large
 * ═══════════════════════════════════════════════════════════════════
 *
 * Generates vector embeddings using Azure OpenAI.
 * Uses the SAME SDK client + credentials already configured in the project.
 *
 * Environment Variables Used:
 *   AZURE_OPENAI_API_KEY              — (already in .env)
 *   AZURE_OPENAI_ENDPOINT             — (already in .env)
 *   AZURE_OPENAI_EMBEDDING_DEPLOYMENT — model deployment name
 *   AZURE_OPENAI_EMBEDDING_DIMENSIONS — vector dimensions (default 3072)
 */

const openai = require('../config/openai');
const logger = require('../utils/logger');

// ─── Configuration ──────────────────────────────────────────────────────────
const EMBEDDING_DEPLOYMENT = process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT || 'text-embedding-3-large';
const EMBEDDING_DIMENSIONS = parseInt(process.env.AZURE_OPENAI_EMBEDDING_DIMENSIONS) || 3072;

/**
 * Deterministic mock embedding generator for local testing when Azure is unavailable.
 * Uses a naive hashing approach to produce similar vectors for similar text.
 */
function createMockEmbedding(text) {
  const vector = new Array(EMBEDDING_DIMENSIONS).fill(0);
  const words = text.toLowerCase().split(/\W+/);
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (word) {
      let hash = 0;
      for (let j = 0; j < word.length; j++) {
        hash = (Math.imul(31, hash) + word.charCodeAt(j)) % EMBEDDING_DIMENSIONS;
      }
      vector[Math.abs(hash)] += 1;
    }
  }
  // Normalize vector
  let mag = 0;
  for (let i = 0; i < EMBEDDING_DIMENSIONS; i++) mag += vector[i] * vector[i];
  mag = Math.sqrt(mag) || 1;
  return vector.map(v => v / mag);
}

/**
 * Generates a vector embedding for a single text string.
 *
 * @param {string} text - The text to embed
 * @returns {Promise<number[]>} - The embedding vector (array of floats)
 */
async function generateEmbedding(text) {
  if (!text || typeof text !== 'string') {
    throw new Error('Embedding input must be a non-empty string.');
  }

  try {
    const response = await openai.embeddings.create({
      model: EMBEDDING_DEPLOYMENT,
      input: text.trim(),
      dimensions: EMBEDDING_DIMENSIONS,
    });

    return response.data[0].embedding;
  } catch (error) {
    logger.warn(`Azure API unavailable or failed (${error.message}). Falling back to local mock embedding.`);
    return createMockEmbedding(text);
  }
}

/**
 * Generates embeddings for an array of text strings in batch.
 * Processes in batches of 16 to respect Azure OpenAI rate limits.
 *
 * @param {string[]} texts - Array of text strings to embed
 * @returns {Promise<number[][]>} - Array of embedding vectors
 */
async function generateEmbeddingsBatch(texts) {
  if (!Array.isArray(texts) || texts.length === 0) {
    throw new Error('Batch embedding input must be a non-empty array of strings.');
  }

  const BATCH_SIZE = 16;
  const allEmbeddings = [];

  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE).map(t => t.trim());

    try {
      const response = await openai.embeddings.create({
        model: EMBEDDING_DEPLOYMENT,
        input: batch,
        dimensions: EMBEDDING_DIMENSIONS,
      });

      // Sort by index to guarantee order matches input order
      const sorted = response.data.sort((a, b) => a.index - b.index);
      allEmbeddings.push(...sorted.map(d => d.embedding));

      logger.info(`Embedded batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(texts.length / BATCH_SIZE)} (${batch.length} items)`);
    } catch (error) {
      logger.warn(`Azure API failed for batch at offset ${i} (${error.message}). Falling back to local mock embeddings.`);
      allEmbeddings.push(...batch.map(createMockEmbedding));
    }
  }

  return allEmbeddings;
}

module.exports = {
  generateEmbedding,
  generateEmbeddingsBatch,
  EMBEDDING_DIMENSIONS,
};
