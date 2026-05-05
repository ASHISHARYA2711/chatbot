const openai = require('../config/openai');
const logger = require('./logger');

const MAX_HISTORY = 10;

async function manageContext(messages) {
  if (messages.length <= MAX_HISTORY) return messages;

  const olderMessages = messages.slice(0, messages.length - MAX_HISTORY);
  const recentMessages = messages.slice(-MAX_HISTORY);

  logger.info(`Context is large (${messages.length}). Summarizing ${olderMessages.length} older messages.`);

  try {
    const summaryPrompt = [
      { role: 'system', content: 'You are a summarization assistant. Summarize the following conversation history briefly but retain key facts, user preferences, and context.' },
      { role: 'user', content: olderMessages.map(m => `${m.role}: ${m.content}`).join('\n') }
    ];

    const completion = await openai.chat.completions.create({
      model: process.env.AZURE_OPENAI_DEPLOYMENT,
      messages: summaryPrompt,
      temperature: 0.3
    });

    const summaryText = completion.choices[0].message.content;

    return [
      { role: 'system', content: `Previous conversation summary:\n${summaryText}` },
      ...recentMessages
    ];
  } catch (err) {
    logger.warn(`Failed to summarize context, falling back to truncating. Error: ${err.message}`);
    return recentMessages;
  }
}

module.exports = { manageContext };
