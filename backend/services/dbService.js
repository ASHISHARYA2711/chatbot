/**
 * ═══════════════════════════════════════════════════════════════════
 *  Database Service — PostgreSQL + pgvector Connection
 * ═══════════════════════════════════════════════════════════════════
 *
 * Manages a connection pool to PostgreSQL and provides a query helper.
 * Used by the ingestion pipeline (INSERT) and retrieval service (SELECT).
 *
 * Environment Variables:
 *   PG_HOST     — PostgreSQL host (default: localhost)
 *   PG_PORT     — PostgreSQL port (default: 5432)
 *   PG_USER     — Database user (default: postgres)
 *   PG_PASSWORD — Database password
 *   PG_DATABASE — Database name (default: rag_db)
 */

const { Pool } = require('pg');
const logger = require('../utils/logger');

// ─── Connection Pool ────────────────────────────────────────────────────────
const pool = new Pool({
  host: process.env.PG_HOST || 'localhost',
  port: parseInt(process.env.PG_PORT) || 5432,
  user: process.env.PG_USER || 'postgres',
  password: process.env.PG_PASSWORD || '',
  database: process.env.PG_DATABASE || 'rag_db',
  max: 10, // Maximum number of clients in the pool
});

// Log connection errors (pool emits 'error' for idle clients)
pool.on('error', (err) => {
  logger.error(`PostgreSQL pool error: ${err.message}`);
});

/**
 * Executes a parameterized SQL query against the database.
 *
 * @param {string} text — SQL query string with $1, $2, ... placeholders
 * @param {Array} params — Array of parameter values
 * @returns {Promise<import('pg').QueryResult>}
 */
async function query(text, params) {
  const start = Date.now();
  try {
    const result = await pool.query(text, params);
    const duration = Date.now() - start;
    logger.info(`DB Query executed in ${duration}ms (rows: ${result.rowCount})`);
    return result;
  } catch (error) {
    logger.error(`DB Query failed: ${error.message}`);
    throw error;
  }
}

/**
 * Tests the database connection by running a simple query.
 * Call this on server startup to verify connectivity.
 *
 * @returns {Promise<boolean>} — true if connection is healthy
 */
async function testConnection() {
  try {
    await pool.query('SELECT 1');
    logger.info('PostgreSQL connection verified successfully.');
    return true;
  } catch (error) {
    logger.error(`PostgreSQL connection failed: ${error.message}`);
    return false;
  }
}

/**
 * Initializes the database schema if it doesn't exist.
 * Creates the documents table and pgvector index.
 * Safe to run multiple times (uses IF NOT EXISTS).
 */
async function initializeSchema() {
  try {
    // Enable pgvector extension
    await pool.query('CREATE EXTENSION IF NOT EXISTS vector;');
    logger.info('pgvector extension enabled.');

    // Create documents table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS documents (
        id SERIAL PRIMARY KEY,
        content TEXT NOT NULL,
        embedding VECTOR(1536),
        source TEXT,
        metadata JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);
    logger.info('Documents table created/verified.');

    // Create IVFFlat index for fast cosine similarity search
    // Note: IVFFlat requires at least (lists * 10) rows to be effective.
    // For small datasets, pgvector will fall back to sequential scan.
    // We use IF NOT EXISTS to prevent errors on restart.
    const indexExists = await pool.query(`
      SELECT 1 FROM pg_indexes 
      WHERE indexname = 'documents_embedding_idx';
    `);

    if (indexExists.rowCount === 0) {
      // Only create index if there are enough rows (IVFFlat needs data)
      const countResult = await pool.query('SELECT COUNT(*) FROM documents;');
      const docCount = parseInt(countResult.rows[0].count);

      if (docCount >= 100) {
        await pool.query(`
          CREATE INDEX documents_embedding_idx
          ON documents
          USING ivfflat (embedding vector_cosine_ops)
          WITH (lists = 100);
        `);
        logger.info('IVFFlat vector index created.');
      } else {
        logger.info(`Skipping IVFFlat index creation (${docCount} rows — need ≥100). pgvector will use sequential scan.`);
      }
    } else {
      logger.info('IVFFlat vector index already exists.');
    }

    return true;
  } catch (error) {
    logger.error(`Schema initialization failed: ${error.message}`);
    throw error;
  }
}

/**
 * Gracefully shuts down the connection pool.
 * Call on server shutdown or process exit.
 */
async function closePool() {
  await pool.end();
  logger.info('PostgreSQL connection pool closed.');
}

module.exports = {
  query,
  pool,
  testConnection,
  initializeSchema,
  closePool,
};
