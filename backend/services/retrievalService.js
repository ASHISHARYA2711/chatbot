/**
 * ═══════════════════════════════════════════════════════════════════
 *  Retrieval Service — PostgreSQL + pgvector Semantic Search
 * ═══════════════════════════════════════════════════════════════════
 *
 * Performs semantic search using pgvector's vector similarity operators.
 *
 * Flow:
 *   1. Generate embedding for the user query via Azure OpenAI
 *   2. Query PostgreSQL using pgvector's <-> (cosine distance) operator
 *   3. Return top K most relevant document chunks
 *
 * The <-> operator computes cosine distance (1 - cosine_similarity).
 * Lower distance = higher similarity. ORDER BY ... ASC returns
 * the most similar results first.
 */

const { generateEmbedding } = require('./embeddingService');
const { query } = require('./dbService');
const logger = require('../utils/logger');

// ─── Configuration ──────────────────────────────────────────────────────────
const TOP_K = parseInt(process.env.RAG_TOP_K) || 5;

/**
 * Retrieves the most relevant document chunks for a given user query
 * using pgvector semantic search.
 *
 * Steps:
 *   1. Generate embedding for the query via Azure OpenAI
 *   2. Query PostgreSQL with pgvector cosine distance
 *   3. Return top K chunks with content and source
 *
 * @param {string} query_ - The user's natural language query
 * @returns {Promise<Array<{content: string, source: string, score: number}>>}
 */
async function retrieveRelevantChunks(query_) {
  if (!query_ || typeof query_ !== 'string') {
    logger.warn('retrieveRelevantChunks called with invalid query.');
    return [];
  }

  try {
    // 1. Generate embedding for the user query
    logger.info(`Retrieval: Generating query embedding for: "${query_.substring(0, 60)}..."`);
    const queryEmbedding = await generateEmbedding(query_);

    // 2. Format embedding as pgvector string: '[0.1, 0.2, ...]'
    const embeddingStr = `[${queryEmbedding.join(',')}]`;

    // 3. Query PostgreSQL with pgvector cosine distance operator (<->)
    //    <-> returns cosine distance (0 = identical, 2 = opposite)
    //    We compute similarity as (1 - distance) for scoring
    const sql = `
      SELECT content, source, 
             (1 - (embedding <-> $1::vector)) AS score
      FROM documents
      ORDER BY embedding <-> $1::vector
      LIMIT $2;
    `;

    const result = await query(sql, [embeddingStr, TOP_K]);

    if (result.rows.length === 0) {
      logger.info('Retrieval: No documents found in the database.');
      return [];
    }

    // 4. Map results to the expected format
    const topChunks = result.rows.map(row => ({
      content: row.content,
      source: row.source,
      score: parseFloat(row.score),
    }));

    logger.info(`Retrieval: Returned ${topChunks.length} chunks (scores: ${topChunks.map(c => c.score.toFixed(3)).join(', ')})`);

    return topChunks;

  } catch (error) {
    logger.error(`Retrieval failed: ${error.message}`);
    return [];
  }
}

/**
 * Formats retrieved chunks into a context string for the LLM prompt.
 * Includes source attribution for the citation system.
 *
 * @param {Array} chunks - Array of chunk objects from retrieveRelevantChunks
 * @returns {string} - Formatted context block
 */
function formatChunksForPrompt(chunks) {
  if (!chunks || chunks.length === 0) {
    return '';
  }

  return chunks
    .map((chunk, index) => `[Source ${index + 1}: ${chunk.source}]\n${chunk.content}`)
    .join('\n\n---\n\n');
}

/**
 * Extracts unique source names from retrieved chunks.
 *
 * @param {Array} chunks - Array of chunk objects
 * @returns {string[]} - Unique source identifiers
 */
function extractSources(chunks) {
  if (!chunks || chunks.length === 0) return [];

  const sources = new Set();
  chunks.forEach(chunk => sources.add(chunk.source));

  return [...sources];
}

module.exports = {
  retrieveRelevantChunks,
  formatChunksForPrompt,
  extractSources,
};
