const express = require('express');
const router = express.Router();

// Controllers & Middleware
const { handleChatRequest } = require('../controllers/chatController');
const { validateChatInput } = require('../middleware/validateInput');
const { chatRateLimiter } = require('../middleware/rateLimiter');

/**
 * POST /chat
 * Pipeline: Rate Limiter -> Input Validation -> Controller (AI Orchestration)
 */
router.post('/', chatRateLimiter, validateChatInput, handleChatRequest);

module.exports = router;
