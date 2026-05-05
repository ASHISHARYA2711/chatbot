const pdfParse = require('pdf-parse');
const logger = require('../utils/logger');

/**
 * Handles file uploads and extracts text content based on file type.
 * Files are processed directly from memory buffer (multer memoryStorage).
 */
const processFileUpload = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded.' });
    }

    const file = req.file;
    const extension = file.originalname.split('.').pop().toLowerCase();
    let extractedText = '';

    logger.info(`Processing uploaded file: ${file.originalname} (${file.mimetype})`);

    // Ensure the file buffer exists
    if (!file.buffer) {
      throw new Error('File buffer is empty. File may be corrupted or too large.');
    }

    // Process based on file extension
    if (extension === 'txt' || extension === 'csv') {
      // Plain text formats can be converted directly to string
      extractedText = file.buffer.toString('utf8');
    } else if (extension === 'pdf') {
      // PDF requires pdf-parse to extract text
      const pdfData = await pdfParse(file.buffer);
      extractedText = pdfData.text;
    } else {
      return res.status(400).json({ error: `Unsupported file type: .${extension}. Only .txt, .csv, and .pdf are allowed.` });
    }

    // Sanitize the extracted text slightly
    extractedText = extractedText.trim();
    if (!extractedText) {
      return res.status(400).json({ error: 'Could not extract any readable text from the file.' });
    }

    // Truncate massively large files to prevent token overflow before it even hits the AI
    // 50,000 characters is roughly 10,000 to 12,000 tokens
    const MAX_CHARS = 50000; 
    if (extractedText.length > MAX_CHARS) {
      extractedText = extractedText.substring(0, MAX_CHARS) + '\n\n[TRUNCATED: File was too large]';
      logger.warn(`Truncated large file content to ${MAX_CHARS} characters.`);
    }

    logger.info(`Successfully extracted ${extractedText.length} characters from ${file.originalname}`);

    // Return the extracted text to the frontend
    res.status(200).json({ 
      filename: file.originalname,
      text: extractedText 
    });

  } catch (error) {
    logger.error(`File Processing Error: ${error.message}`);
    res.status(500).json({ error: 'Failed to process the uploaded file.' });
  }
};

module.exports = {
  processFileUpload
};
