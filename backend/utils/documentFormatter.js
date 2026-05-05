const openai = require('../config/openai');
const logger = require('./logger');

const formatter = async (cleanedContent, fileType) => {
  try {
    const prompt = `
You are an expert document formatter. Your task is to take the provided text and organize it into a strictly structured JSON document.

Rules:
1. Identify the main subject and create a concise "title".
2. Convert the content into logical sections. If the content contains steps, convert each step into its own section.
3. Each section must have a clear "heading" and the corresponding "content".
4. Ensure the tone is purely objective and document-like. Do not include ANY conversational language.
5. Do not include any UI text or markdown wrappers.

If the fileType is 'csv', format the 'content' of the sections so it represents clear tabular data rows (comma separated).

Output MUST be a valid JSON object matching exactly this structure:
{
  "title": "Document Title",
  "sections": [
    {
      "heading": "Section Heading",
      "content": "Section content body..."
    }
  ]
}

Content to format:
${cleanedContent}
`;

    const completion = await openai.chat.completions.create({
      model: process.env.AZURE_OPENAI_DEPLOYMENT,
      messages: [
        { role: 'system', content: prompt }
      ],
      temperature: 0.1,
      response_format: { type: "json_object" }
    });

    const structuredData = JSON.parse(completion.choices[0].message.content);
    return structuredData;
  } catch (error) {
    logger.error('Error formatting document:', error);
    
    // Fallback in case of failure
    return {
      title: 'Exported Document',
      sections: [
        {
          heading: 'Details',
          content: cleanedContent
        }
      ]
    };
  }
};

module.exports = { formatter };
