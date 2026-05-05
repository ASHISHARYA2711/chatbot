require('dotenv').config();
const express = require('express');
const cors = require('cors');
const chatRoutes = require('./routes/chatRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const exportRoutes = require('./routes/exportRoutes');

const logger = require('./utils/logger');
const { runIngestion } = require('./ingestion/ingestionPipeline');
const { testConnection } = require('./services/dbService');

const app = express();
const PORT = process.env.PORT || 5000;

// Global Middleware
app.use(cors());
app.use(express.json());

// Routes
app.use('/chat', chatRoutes);
app.use('/upload', uploadRoutes);
app.use('/export', exportRoutes);

// ─── Admin: Manual Ingestion Endpoint ───────────────────────────────────────
// Trigger re-ingestion via POST /admin/ingest
app.post('/admin/ingest', async (req, res) => {
  try {
    logger.info('Manual ingestion triggered via /admin/ingest');
    const result = await runIngestion();
    res.status(200).json({ status: 'ok', ...result });
  } catch (err) {
    logger.error(`Manual ingestion failed: ${err.message}`);
    res.status(500).json({ error: err.message });
  }
});

// Health Check Endpoint
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', message: 'Backend is running' });
});

// Global Error Handler
app.use((err, req, res, next) => {
  logger.error(`Unhandled Error: ${err.message}`);
  res.status(500).json({ error: 'An unexpected error occurred on the server.' });
});

app.listen(PORT, async () => {
  console.log(`Server running on port ${PORT}`);
  logger.info(`Server is successfully running on port ${PORT}`);

  // ─── Verify PostgreSQL connection ──────────────────────────────────────
  const dbConnected = await testConnection();
  if (!dbConnected) {
    logger.warn('PostgreSQL is not reachable. RAG features will not work until the database is available.');
    return;
  }

  // ─── Auto-run ingestion on startup ─────────────────────────────────────
  // Loads documents from /data folder, chunks them, generates embeddings,
  // and inserts into PostgreSQL with pgvector for semantic search.
  // This runs in the background — the server is already accepting requests.
  try {
    logger.info('Starting RAG ingestion pipeline on server boot...');
    const result = await runIngestion();
    if (result.chunks > 0) {
      logger.info(`RAG knowledge base ready: ${result.chunks} chunks from ${result.documents} documents.`);
    } else {
      logger.warn('RAG knowledge base is empty. Add files to backend/data/ and restart.');
    }
  } catch (err) {
    // Don't crash the server if ingestion fails — chat still works (without RAG context)
    logger.warn(`Ingestion failed on startup: ${err.message}. Server continues without RAG.`);
  }
});
