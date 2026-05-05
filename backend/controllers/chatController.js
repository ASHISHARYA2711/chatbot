/**
 * ═══════════════════════════════════════════════════════════════════
 *  Chat Controller — RAG Pipeline Flow (PostgreSQL + pgvector)
 * ═══════════════════════════════════════════════════════════════════
 *
 * Pipeline:
 *   1. determineExportIntent(userInput)  — chat or export?
 *   2. retrieveRelevantChunks(userInput) — fetch from PostgreSQL via pgvector
 *   3. generateResponse(messages, chunks) — LLM with RAG context
 *   4. Return { reply, mode, fileType }  — SAME API contract
 *
 * API Contract (UNCHANGED):
 *   Request:  POST /chat  { messages: [{role, content}] }
 *   Response: { reply: string, mode: string, fileType: string|null }
 */

const { generateResponse } = require('../services/aiService');
const { determineExportIntent } = require('../services/exportDecisionService');
const { retrieveRelevantChunks } = require('../services/retrievalService');
const logger = require('../utils/logger');

const handleChatRequest = async (req, res) => {
  try {
    const { messages } = req.body;

    logger.info('Processing new chat request (RAG pipeline)');

    // Extract the last user message for intent analysis and retrieval
    const lastUserMessage = [...messages].reverse().find(m => m.role === 'user');
    const userInput = lastUserMessage ? lastUserMessage.content : '';

    // Step 1: Determine if user wants to export or chat
    const { mode, fileType } = await determineExportIntent(userInput);
    logger.info(`Intent detected — mode: ${mode}, fileType: ${fileType}`);

    // Step 2: Retrieve relevant chunks from PostgreSQL via pgvector
    const retrievedChunks = await retrieveRelevantChunks(userInput);
    logger.info(`Retrieved ${retrievedChunks.length} relevant chunks for RAG context`);

    // Step 3: Generate RAG-grounded response
    const reply = await generateResponse(messages, retrievedChunks);

    // Step 4: Return (SAME API contract — frontend needs zero changes)
    res.status(200).json({ 
      reply,
      mode,
      fileType
    });

  } catch (error) {
    logger.error(`Controller Error: ${error.message}`);
    
    res.status(500).json({ 
      error: error.message || 'Something went wrong, please try again.' 
    });
  }
};

module.exports = { handleChatRequest };
