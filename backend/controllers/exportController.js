const { contentExtractor, cleaner } = require('../utils/contentExtractor');
const { formatter } = require('../utils/documentFormatter');
const { generateFile } = require('../services/fileService');
const logger = require('../utils/logger');

const handleExportRequest = async (req, res) => {
  try {
    const { content, fileType } = req.body;

    if (!content || !fileType) {
      return res.status(400).json({ error: 'Missing content or fileType' });
    }

    logger.info(`Processing export request for ${fileType}`);

    // 1. Extract meaningful content
    const extracted = contentExtractor(content);

    // 2. Clean content
    const cleaned = cleaner(extracted);

    // 3. Format into structured JSON document
    const structuredData = await formatter(cleaned, fileType);
    logger.info(`Successfully structured content with title: ${structuredData.title}`);

    // 2. Generate file buffer
    const fileBuffer = await generateFile(structuredData, fileType);

    // 3. Set proper headers for download
    let contentType = 'application/octet-stream';
    let extension = fileType.toLowerCase();

    if (extension === 'pdf') {
      contentType = 'application/pdf';
    } else if (extension === 'docx') {
      contentType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    } else if (extension === 'csv') {
      contentType = 'text/csv';
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="export_${Date.now()}.${extension}"`);
    res.setHeader('Content-Length', fileBuffer.length);

    // Send the file buffer
    res.status(200).send(fileBuffer);
  } catch (error) {
    logger.error(`Export Controller Error: ${error.message}`);
    res.status(500).json({ error: 'Failed to generate export file.' });
  }
};

module.exports = { handleExportRequest };
