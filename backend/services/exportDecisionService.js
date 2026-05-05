const openai = require('../config/openai');
const logger = require('../utils/logger');

const determineExportIntent = async (query) => {
  if (!query || typeof query !== 'string') {
    return { mode: 'chat', fileType: null };
  }

  try {
    const prompt = `
You are an intent classifier for a chatbot. 
Determine if the user wants to EXPORT the response to a downloadable file, or just wants to CHAT.

Rules:
1. If the user asks for a report, a document, notes, to download, to export, or a specific file type, the mode is "export".
2. If the user just asks a question or wants an explanation (e.g. "Explain recursion"), the mode is "chat".
3. If mode is "export", determine the best fileType:
  - "csv" for tabular data, lists, datasets, rankings, or explicit CSV requests.
  - "docx" for editable text documents, word documents.
  - "pdf" for static reports, notes, documents, or general exports without a specific format mentioned.

Respond ONLY with a JSON object in this exact format:
{ "mode": "chat" | "export", "fileType": "pdf" | "docx" | "csv" | null }
`;

    const completion = await openai.chat.completions.create({
      model: process.env.AZURE_OPENAI_DEPLOYMENT,
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: query }
      ],
      temperature: 0,
      response_format: { type: "json_object" }
    });

    const result = JSON.parse(completion.choices[0].message.content);
    
    // Fallback validation
    if (result.mode === 'export' && !['pdf', 'docx', 'csv'].includes(result.fileType)) {
      result.fileType = 'pdf'; // default export format
    }
    
    if (result.mode !== 'export') {
      result.fileType = null;
    }

    return result;

  } catch (error) {
    logger.error('Error determining export intent:', error);
    // Fallback to simple keyword check if LLM fails
    const lowerQuery = query.toLowerCase();
    if (lowerQuery.includes('export') || lowerQuery.includes('download')) {
      return { mode: 'export', fileType: 'pdf' };
    }
    return { mode: 'chat', fileType: null };
  }
};

module.exports = { determineExportIntent };
