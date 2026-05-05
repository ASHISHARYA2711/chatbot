const logger = require('../utils/logger');

const BLOCKED_PATTERNS = [
  /how\s+to\s+(hack|crack|break\s+into)/i,
  /make\s+a?\s*(bomb|weapon|explosive|virus|malware)/i,
  /steal\s+(password|identity|credit\s+card|data)/i,
  /bypass\s+(security|firewall|authentication)/i,
  /ddos|phishing|ransomware|keylogger/i,
  /how\s+to\s+kill/i,
  /illegal\s+drug/i,
  /generate\s+(fake|forged)\s+(id|passport|document)/i,
];

/**
 * Middleware to validate incoming chat payloads.
 * Ensures the messages array exists and that the user input is within bounds.
 */
const validateChatInput = (req, res, next) => {
  const { messages } = req.body;

  if (!messages || !Array.isArray(messages) || messages.length === 0) {
    logger.warn('Validation Failed: Missing or invalid messages array');
    return res.status(400).json({ error: 'A valid array of messages is required.' });
  }

  // Extract the latest user message
  const userMessage = messages[messages.length - 1];

  if (!userMessage || userMessage.role !== 'user' || !userMessage.content) {
    logger.warn('Validation Failed: Last message is not a valid user message');
    return res.status(400).json({ error: 'The final message must be from the user and contain content.' });
  }

  const content = userMessage.content.trim();

  // Reject empty messages
  if (content.length === 0) {
    logger.warn('Validation Failed: Empty message content');
    return res.status(400).json({ error: 'Message cannot be empty.' });
  }

  // Enforce character limit (2000 characters to allow file text)
  if (content.length > 20000) {
    logger.warn(`Validation Failed: Message exceeds 20000 chars (Length: ${content.length})`);
    return res.status(400).json({ error: 'Message exceeds the character limit.' });
  }

  // Security checks against blocked patterns
  for (const pattern of BLOCKED_PATTERNS) {
    if (pattern.test(content)) {
      logger.warn('Validation Failed: Blocked pattern detected');
      return res.status(403).json({ error: 'I appreciate your question, but I am not able to help with that request due to safety guidelines.' });
    }
  }

  // Passed validation
  next();
};

module.exports = { validateChatInput };
