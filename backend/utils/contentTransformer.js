const openai = require('../config/openai');
const logger = require('./logger');

const transformContent = async (rawContent, fileType) => {
  try {
    const prompt = `
You are a document structuring assistant.
The user wants to export the following AI-generated text into a ${fileType} file.
Your job is to transform the raw text into a clean, structured JSON format.

Responsibilities:
1. Remove conversational filler or system text (e.g. "Here is the report...", "Certainly!").
2. Remove excessive markdown artifacts like asterisks or hash symbols, keeping plain readable text.
3. Organize the text into a logical 'title' and an array of 'sections'.
4. Each section must have a 'heading' and 'content'.
5. If the target fileType is 'csv', format the 'content' of the sections such that it represents tabular data clearly (e.g. comma-separated rows or a clear list of items).

Return ONLY a JSON object in this format:
{
  "title": "Document Title",
  "sections": [
    {
      "heading": "Section Heading",
      "content": "Cleaned section content without markdown symbols..."
    }
  ]
}

Raw text to transform:
${rawContent}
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
    logger.error('Error transforming content:', error);
    
    // Fallback parser if LLM fails
    return {
      title: 'Exported Document',
      sections: [
        {
          heading: 'Content',
          content: rawContent.replace(/[#*`]/g, '').trim()
        }
      ]
    };
  }
};

module.exports = { transformContent };
