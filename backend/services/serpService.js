const axios = require('axios');
const logger = require('../utils/logger');

/**
 * Calls SerpAPI to fetch real-time search results for a given query.
 * Extracts the answer box or top organic snippets into a clean response string.
 * @param {string} query - The search query
 * @returns {Promise<string>}
 */
async function fetchFromSerp(query) {
  const apiKey = process.env.SERPAPI_API_KEY;

  if (!apiKey || apiKey === 'YOUR_SERPAPI_KEY_HERE') {
    return `⚠️ **SerpAPI Key Missing**\n\nI detected a real-time query, but your \`SERPAPI_API_KEY\` in the \`.env\` file is still set to the placeholder. Please add your valid API key to enable live internet data!`;
  }

  console.log("Calling SerpAPI...");
  logger.info(`Fetching real-time data from SerpAPI for query: "${query}"`);

  const url = `https://serpapi.com/search.json?q=${encodeURIComponent(query)}&api_key=${apiKey}&engine=google`;

  const response = await axios.get(url);
  const data = response.data;

  // Extract useful information and format a clean response
  let resultText = '';

  // 1. Try to get the direct answer box (Google's featured snippet)
  if (data.answer_box) {
    resultText += `**Real-time Answer:**\n`;
    if (data.answer_box.answer) {
      resultText += `${data.answer_box.answer}\n`;
    } else if (data.answer_box.snippet) {
      resultText += `${data.answer_box.snippet}\n`;
    }
    
    // Add source if available
    if (data.answer_box.link) {
      resultText += `\n*Source: [Link](${data.answer_box.link})*\n`;
    }
  } 
  // 2. If no answer box, try knowledge graph
  else if (data.knowledge_graph && data.knowledge_graph.description) {
    resultText += `**Real-time Information:**\n`;
    resultText += `${data.knowledge_graph.description}\n`;
  }
  // 3. Fallback to top organic results
  else if (data.organic_results && data.organic_results.length > 0) {
    resultText += `**Top Search Results:**\n\n`;
    const topResults = data.organic_results.slice(0, 3);
    topResults.forEach((res, index) => {
      resultText += `**${index + 1}. ${res.title}**\n`;
      resultText += `${res.snippet || 'No description available.'}\n`;
      resultText += `*Source: [Link](${res.link})*\n\n`;
    });
  } else {
    throw new Error('No useful information found in SerpAPI response');
  }

  return resultText.trim();
}

module.exports = {
  fetchFromSerp
};
