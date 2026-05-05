/**
 * ═══════════════════════════════════════════════════════════════════
 *  Ingestion Pipeline — PostgreSQL + pgvector Storage
 * ═══════════════════════════════════════════════════════════════════
 *
 * Orchestrates the full document ingestion flow:
 *   1. Read all files from the /data folder
 *   2. Extract text from each file (PDF, DOCX, XLSX, TXT, MD, CSV)
 *   3. Chunk the text into ~500 token pieces with overlap
 *   4. Generate embeddings for each chunk via Azure OpenAI
 *   5. Batch-insert into PostgreSQL (pgvector)
 *
 * Can be run:
 *   - Automatically on server startup
 *   - Manually via: node ingestion/ingestionPipeline.js
 *   - Via admin endpoint: POST /admin/ingest
 */

const fs = require('fs');
const path = require('path');
const { loadDocument } = require('./documentLoader');
const { chunkDocument } = require('./chunker');
const { generateEmbeddingsBatch } = require('../services/embeddingService');
const { query, initializeSchema } = require('../services/dbService');
const logger = require('../utils/logger');

// ─── Data folder path ───────────────────────────────────────────────────────
const DATA_DIR = path.resolve(__dirname, '../data');

// ─── Batch insert size for PostgreSQL ───────────────────────────────────────
const INSERT_BATCH_SIZE = 50;

/**
 * Batch-inserts an array of chunk objects into the PostgreSQL documents table.
 * Uses a single multi-row INSERT for efficiency.
 *
 * @param {Array<{content: string, embedding: number[], source: string, metadata: object}>} chunks
 * @returns {Promise<number>} — Number of rows inserted
 */
async function batchInsert(chunks) {
  if (!chunks || chunks.length === 0) return 0;

  let totalInserted = 0;

  for (let i = 0; i < chunks.length; i += INSERT_BATCH_SIZE) {
    const batch = chunks.slice(i, i + INSERT_BATCH_SIZE);

    // Build a multi-row INSERT statement
    // Each row needs 4 values: content, embedding, source, metadata
    const values = [];
    const params = [];
    let paramIndex = 1;

    for (const chunk of batch) {
      // pgvector expects the embedding as a string like '[0.1, 0.2, ...]'
      const embeddingStr = `[${chunk.embedding.join(',')}]`;

      values.push(`($${paramIndex}, $${paramIndex + 1}, $${paramIndex + 2}, $${paramIndex + 3})`);
      params.push(
        chunk.content,
        embeddingStr,
        chunk.source,
        JSON.stringify(chunk.metadata || {})
      );
      paramIndex += 4;
    }

    const sql = `
      INSERT INTO documents (content, embedding, source, metadata)
      VALUES ${values.join(', ')};
    `;

    await query(sql, params);
    totalInserted += batch.length;

    logger.info(`  Inserted batch ${Math.floor(i / INSERT_BATCH_SIZE) + 1} (${batch.length} chunks)`);
  }

  return totalInserted;
}

/**
 * Runs the full ingestion pipeline:
 *   1. Initialize DB schema (idempotent)
 *   2. Scan /data folder for supported files
 *   3. Load and extract text from each file
 *   4. Chunk each document
 *   5. Generate embeddings for all chunks
 *   6. Batch-insert into PostgreSQL
 *
 * @returns {Promise<{documents: number, chunks: number, elapsed: string}>}
 */
async function runIngestion() {
  const startTime = Date.now();

  logger.info('═══════════════════════════════════════════════════════════');
  logger.info('  RAG Ingestion Pipeline — PostgreSQL + pgvector');
  logger.info('═══════════════════════════════════════════════════════════');

  // Step 0: Ensure DB schema exists
  logger.info('Step 0/5 — Verifying database schema...');
  await initializeSchema();

  // Step 1: Verify /data directory exists
  if (!fs.existsSync(DATA_DIR)) {
    logger.warn(`Data directory not found: ${DATA_DIR}`);
    logger.info('Creating /data directory. Add your PDF, DOCX, XLSX, or TXT files there.');
    fs.mkdirSync(DATA_DIR, { recursive: true });
    return { documents: 0, chunks: 0, elapsed: '0.0s' };
  }

  // Step 2: Find all supported files in /data
  const supportedExtensions = ['.txt', '.pdf', '.md', '.csv', '.docx', '.xlsx'];
  const files = fs.readdirSync(DATA_DIR)
    .filter(f => {
      const ext = path.extname(f).toLowerCase();
      return supportedExtensions.includes(ext);
    })
    .map(f => path.join(DATA_DIR, f));

  if (files.length === 0) {
    logger.warn('No supported files found in /data folder.');
    logger.info('Supported formats: ' + supportedExtensions.join(', '));
    logger.info('Add files to: ' + DATA_DIR);
    return { documents: 0, chunks: 0, elapsed: '0.0s' };
  }

  logger.info(`Step 1/5 — Found ${files.length} file(s) in /data`);
  files.forEach(f => logger.info(`  → ${path.basename(f)}`));

  // Step 3: Load and extract text from each file
  logger.info('Step 2/5 — Extracting text from documents...');
  const documents = [];
  for (const filePath of files) {
    try {
      const doc = await loadDocument(filePath);
      if (doc.text.trim().length > 0) {
        documents.push(doc);
      } else {
        logger.warn(`  Skipping ${path.basename(filePath)} — no text extracted.`);
      }
    } catch (err) {
      logger.warn(`  Skipping ${path.basename(filePath)}: ${err.message}`);
    }
  }
  logger.info(`  Loaded ${documents.length} document(s) successfully.`);

  // Step 4: Chunk all documents
  logger.info('Step 3/5 — Chunking documents...');
  const allChunks = [];
  for (const doc of documents) {
    const chunks = chunkDocument(doc.text, doc.source, doc.pages);
    allChunks.push(...chunks);
  }
  logger.info(`  Created ${allChunks.length} total chunks.`);

  if (allChunks.length === 0) {
    logger.warn('No chunks generated. Check if your documents have text content.');
    return { documents: documents.length, chunks: 0, elapsed: '0.0s' };
  }

  // Step 5: Generate embeddings for all chunks
  logger.info('Step 4/5 — Generating embeddings via Azure OpenAI...');
  const texts = allChunks.map(chunk => chunk.content);
  const embeddings = await generateEmbeddingsBatch(texts);

  // Combine chunks with embeddings
  const enrichedChunks = allChunks.map((chunk, index) => ({
    content: chunk.content,
    embedding: embeddings[index],
    source: chunk.source,
    metadata: chunk.metadata,
  }));

  // Step 6: Clear existing documents and batch-insert into PostgreSQL
  logger.info('Step 5/5 — Inserting into PostgreSQL...');

  // Clear old data to avoid duplicates on re-ingestion
  await query('DELETE FROM documents;');
  logger.info('  Cleared existing documents from database.');

  const insertedCount = await batchInsert(enrichedChunks);

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

  logger.info('═══════════════════════════════════════════════════════════');
  logger.info('  ✅ INGESTION COMPLETE (PostgreSQL + pgvector)');
  logger.info(`  Documents: ${documents.length}`);
  logger.info(`  Chunks:    ${insertedCount}`);
  logger.info(`  Time:      ${elapsed}s`);
  logger.info('  Storage:   PostgreSQL with pgvector');
  logger.info('═══════════════════════════════════════════════════════════');

  return {
    documents: documents.length,
    chunks: insertedCount,
    vectorLength: embeddings.length > 0 ? embeddings[0].length : 0,
    elapsed: elapsed + 's',
  };
}

module.exports = {
  runIngestion,
};

// ─── CLI Entry Point ────────────────────────────────────────────────────────
// Allows running: node ingestion/ingestionPipeline.js
if (require.main === module) {
  require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

  runIngestion()
    .then(result => {
      console.log('\nIngestion Result:', result);
      process.exit(0);
    })
    .catch(err => {
      console.error('Ingestion failed:', err.message);
      process.exit(1);
    });
}
