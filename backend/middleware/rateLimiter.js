const rateLimit = require('express-rate-limit');
const logger = require('../utils/logger');

// Limit requests to 10 per minute per IP
const chatRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 10,
  message: {
    error: 'Too many requests. Please wait a minute before trying again.'
  },
  handler: (req, res, next, options) => {
    logger.warn(`Rate limit exceeded for IP: ${req.ip}`);
    res.status(options.statusCode).send(options.message);
  }
});

module.exports = { chatRateLimiter };
