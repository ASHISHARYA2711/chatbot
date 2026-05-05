function formatResponse(rawText) {
  let text = rawText || '';

  // Remove unnecessary symbols (!@#%^&) outside of code or math contexts
  // A safe heuristic is to remove these characters if they stand alone or appear repeated
  // The simplest reliable way requested by prompt is: remove (!@#%^&) but preserve inside equations
  // We'll strip them if they are isolated or not attached to numbers/variables
  text = text.replace(/(?<!\w)[!@#%^&]+(?!\w)/g, '');

  // Add spacing around headings for readability
  text = text.replace(/^(#+\s.*)$/gm, '\n$1\n');

  // Clean up any double empty lines introduced
  text = text.replace(/\n{3,}/g, '\n\n');

  return text.trim();
}

module.exports = { formatResponse };
