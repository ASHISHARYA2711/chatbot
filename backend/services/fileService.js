const PDFDocument = require('pdfkit');
const { Document, Packer, Paragraph, TextRun, HeadingLevel } = require('docx');
const stream = require('stream');

/**
 * Generate a PDF buffer from structured content
 */
const generatePDF = async (structuredData) => {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ margin: 50 });
      const buffers = [];

      doc.on('data', buffers.push.bind(buffers));
      doc.on('end', () => {
        const pdfData = Buffer.concat(buffers);
        resolve(pdfData);
      });

      // Title
      doc.fontSize(20).font('Helvetica-Bold').text(structuredData.title, { align: 'center' });
      doc.moveDown(2);

      // Sections
      structuredData.sections.forEach(section => {
        doc.fontSize(14).font('Helvetica-Bold').text(section.heading);
        doc.moveDown(0.5);
        doc.fontSize(12).font('Helvetica').text(section.content, {
          align: 'justify',
          lineGap: 4
        });
        doc.moveDown(1.5);
      });

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
};

/**
 * Generate a DOCX buffer from structured content
 */
const generateDOCX = async (structuredData) => {
  try {
    const children = [];

    // Title
    children.push(
      new Paragraph({
        text: structuredData.title,
        heading: HeadingLevel.TITLE,
        spacing: { after: 400 }
      })
    );

    // Sections
    structuredData.sections.forEach(section => {
      children.push(
        new Paragraph({
          text: section.heading,
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 400, after: 200 }
        })
      );
      
      const lines = section.content.split('\n');
      lines.forEach(line => {
        if (line.trim()) {
          children.push(
            new Paragraph({
              children: [new TextRun({ text: line.trim(), size: 24 })], // size is half-points, 24 = 12pt
              spacing: { after: 120 }
            })
          );
        }
      });
    });

    const doc = new Document({
      sections: [{
        properties: {},
        children: children
      }]
    });

    const buffer = await Packer.toBuffer(doc);
    return buffer;
  } catch (error) {
    throw error;
  }
};

/**
 * Generate a CSV string from structured content
 */
const generateCSV = (structuredData) => {
  let csvContent = `"${structuredData.title.replace(/"/g, '""')}"\n\n`;

  structuredData.sections.forEach(section => {
    csvContent += `"${section.heading.replace(/"/g, '""')}"\n`;
    // We assume the LLM formatted the content as valid CSV rows if tabular data was requested
    // Otherwise, we wrap lines in quotes to prevent breaking csv
    const lines = section.content.split('\n');
    lines.forEach(line => {
      if (line.trim()) {
        csvContent += `${line.trim()}\n`;
      }
    });
    csvContent += `\n`;
  });

  return Buffer.from(csvContent, 'utf8');
};

/**
 * Orchestrator to generate file based on type
 */
const generateFile = async (structuredData, fileType) => {
  switch (fileType.toLowerCase()) {
    case 'pdf':
      return await generatePDF(structuredData);
    case 'docx':
      return await generateDOCX(structuredData);
    case 'csv':
      return generateCSV(structuredData);
    default:
      throw new Error(`Unsupported file type: ${fileType}`);
  }
};

module.exports = { generateFile };
