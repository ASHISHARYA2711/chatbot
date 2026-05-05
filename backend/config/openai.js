const { AzureOpenAI } = require('openai');

// Ensure the Azure configurations are present
if (!process.env.AZURE_OPENAI_API_KEY) {
  console.warn('[WARN] AZURE_OPENAI_API_KEY is missing from the environment variables.');
}

// Initialize the official Azure OpenAI client
const openai = new AzureOpenAI({
  endpoint: process.env.AZURE_OPENAI_ENDPOINT,
  apiKey: process.env.AZURE_OPENAI_API_KEY,
  apiVersion: process.env.AZURE_OPENAI_API_VERSION,
});

module.exports = openai;
