/**
 * ═══════════════════════════════════════════════════════════════════
 *  AI Service — RAG-Grounded Response Generation
 * ═══════════════════════════════════════════════════════════════════
 *
 * Modified to accept retrieved context as a parameter.
 * The retrieval step happens in chatController, and the context
 * is injected here into the prompt.
 *
 * Existing functionality preserved:
 *   ✅ plannerService — still generates response structure plans
 *   ✅ formatter      — still formats output markdown
 *   ✅ contextManager — still manages chat history (conversational continuity)
 *   ✅ Export pipeline — works unchanged (same return shape)
 */

const openai = require('../config/openai');
const logger = require('../utils/logger');
const { generatePlan } = require('./plannerService');
const { formatResponse } = require('../utils/formatter');
const { manageContext } = require('../utils/contextManager');

// ─── RAG System Prompt (Strict Grounding) ───────────────────────────────────
const RAG_SYSTEM_PROMPT = `You are a company assistant.
Answer ONLY from the provided context. If not present, say: 'I don't have enough information.' Do not use prior knowledge.

Always include sources at the end of your response in this format:

Sources:
- <source name>

Use Markdown formatting for readability.`;

/**
 * Generates a RAG-grounded AI response.
 *
 * @param {Array} messages - Chat history array [{ role, content }]
 * @param {Array} retrievedContext - Retrieved chunks from retrievalService
 *   Each chunk: { content: string, source: string, score: number }
 *   Defaults to empty array (no context = "I don't have enough info")
 * @returns {Promise<string>} - Formatted AI response with citations
 */
const generateResponse = async (messages, retrievedContext = []) => {
  try {
    // 1. Extract the latest user query
    const lastUserMessage = [...messages].reverse().find(m => m.role === 'user');
    let userInput = lastUserMessage ? lastUserMessage.content : '';

    // Strip attached file context from query for cleaner processing
    if (userInput.includes('Attached file content:')) {
      userInput = userInput.split('\n').pop();
    }

    if (!userInput) {
      return formatResponse("Please provide a prompt.");
    }

    // 2. Build the context block from retrieved chunks
    let contextBlock = '';
    let sourcesList = [];

    if (retrievedContext.length > 0) {
      contextBlock = retrievedContext
        .map((chunk, i) => `[Source ${i + 1}: ${chunk.source}]\n${chunk.content}`)
        .join('\n\n---\n\n');

      // Extract unique sources for citation
      const sourcesSet = new Set(retrievedContext.map(c => c.source));
      sourcesList = [...sourcesSet];

      logger.info(`RAG: Injecting ${retrievedContext.length} chunks from ${sourcesList.length} source(s) into prompt.`);
    } else {
      logger.info('RAG: No retrieved context — LLM will respond with "I don\'t have enough information."');
    }

    // 3. Generate plan (existing feature — preserved)
    const plan = await generatePlan(userInput);
    logger.info(`Generated plan: ${JSON.stringify(plan)}`);

    // 4. Manage conversation context (existing feature — preserved)
    //    Used ONLY for conversational continuity, NOT for factual answers
    const optimizedMessages = await manageContext(messages);

    // 5. Build the final prompt
    const systemContent = buildPrompt(contextBlock, plan, optimizedMessages);

    // 6. Assemble the messages payload
    const chatHistory = optimizedMessages.filter(m => m.role !== 'system');
    const payloadMessages = [
      { role: 'system', content: systemContent },
      ...chatHistory,
    ];

    // 7. Call Azure OpenAI
    logger.info(`RAG: Sending payload to Azure OpenAI (${payloadMessages.length} messages)`);
    const completion = await openai.chat.completions.create({
      model: process.env.AZURE_OPENAI_DEPLOYMENT,
      messages: payloadMessages,
      temperature: 0.1, // Low temperature for factual RAG responses
    });

    let aiResponse = completion.choices[0].message.content;

    // 8. Append sources if the LLM didn't include them and we have sources
    if (sourcesList.length > 0 && !aiResponse.includes('Sources:')) {
      aiResponse += '\n\n**Sources:**\n' + sourcesList.map(s => `- ${s}`).join('\n');
    }

    // 9. Format response (existing feature — preserved)
    return formatResponse(aiResponse);

  } catch (error) {
    logger.error("AI Pipeline Error:", error);

    if (error.status === 401) {
      throw new Error('Invalid AI credentials.');
    } else if (error.status === 429) {
      throw new Error('Rate limit exceeded. Please wait a moment.');
    } else if (error.code === 'ETIMEDOUT') {
      throw new Error('Request timed out.');
    } else {
      throw new Error('Failed to generate response. Please try again.');
    }
  }
};

/**
 * Builds the structured system prompt for RAG generation.
 *
 * Structure:
 *   SYSTEM PROMPT (strict grounding rules)
 *   ↓
 *   CONTEXT (retrieved chunks)
 *   ↓
 *   PLAN (response structure from planner)
 *   ↓
 *   CHAT HISTORY (conversation summary if available)
 *
 * @param {string} contextBlock - Formatted retrieved chunks
 * @param {object} plan - Plan from plannerService
 * @param {Array} chatHistory - Optimized chat history
 * @returns {string} - Complete system prompt
 */
function buildPrompt(contextBlock, plan, chatHistory) {
  let prompt = RAG_SYSTEM_PROMPT;

  // Add CONTEXT section
  if (contextBlock) {
    prompt += `\n\n--- CONTEXT ---\n${contextBlock}\n--- END CONTEXT ---`;
  } else {
    prompt += `\n\n--- CONTEXT ---\nNo relevant documents were found in the knowledge base.\n--- END CONTEXT ---`;
  }

  // Add PLAN section (from plannerService)
  if (plan && plan.sections) {
    prompt += `\n\nResponse plan:\nType: ${plan.type}\nSections to cover: ${plan.sections.join(', ')}`;
  }

  // Add CHAT HISTORY summary (for conversational continuity only)
  const historySummary = chatHistory
    .filter(m => m.role === 'system' && m.content.includes('Previous conversation summary'))
    .map(m => m.content)
    .join('\n');

  if (historySummary) {
    prompt += `\n\n--- CHAT HISTORY ---\n${historySummary}\n--- END CHAT HISTORY ---`;
  }

  return prompt;
}

module.exports = { generateResponse };
