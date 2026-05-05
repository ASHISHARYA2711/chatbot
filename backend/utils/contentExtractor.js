/**
 * Extracts meaningful content from raw AI response by removing
 * conversational intro/outro phrases.
 */
const contentExtractor = (rawText) => {
  if (!rawText) return '';

  let extracted = rawText;

  // Common conversational prefixes to strip
  const introPhrases = [
    /^Certainly!.*?\n/gi,
    /^Of course!.*?\n/gi,
    /^Sure, I can help with that.*?\n/gi,
    /^Here is the (solution|document|report).*?\n/gi,
    /^Please hold on a moment while I generate the file.*?\n/gi,
    /^I will prepare a .*?\n/gi
  ];

  // Common conversational suffixes to strip
  const outroPhrases = [
    /Let me know if you need any modifications.*?$/gi,
    /If you need any further assistance.*?$/gi,
    /Download link.*?$/gi,
    /Feel free to ask.*?$/gi,
    /I hope this helps.*?$/gi
  ];

  // Apply stripping
  introPhrases.forEach(regex => {
    extracted = extracted.replace(regex, '');
  });

  outroPhrases.forEach(regex => {
    extracted = extracted.replace(regex, '');
  });

  // Additional cleanup for single lines
  const lines = extracted.split('\n');
  const filteredLines = lines.filter(line => {
    const l = line.toLowerCase().trim();
    if (l.includes('certainly!')) return false;
    if (l.includes('download link')) return false;
    if (l.includes('if you need any modifications')) return false;
    if (l.includes('please hold on a moment')) return false;
    if (l.includes('i will prepare')) return false;
    return true;
  });

  return filteredLines.join('\n').trim();
};

/**
 * Cleans extracted content by normalizing spacing and removing markdown.
 * Preserves math equations.
 */
const cleaner = (extractedText) => {
  if (!extractedText) return '';

  let cleaned = extractedText;

  // Remove markdown code block wrappers
  cleaned = cleaned.replace(/```(?:[a-z]*)\n/gi, '');
  cleaned = cleaned.replace(/```/g, '');

  // Remove bold/italic markdown but preserve content
  cleaned = cleaned.replace(/\*\*(.*?)\*\*/g, '$1');
  cleaned = cleaned.replace(/\*(.*?)\*/g, '$1');

  // Remove heading hashes (###) but preserve the text
  cleaned = cleaned.replace(/^#{1,6}\s+/gm, '');

  // Clean excessive symbols (be careful not to break math)
  // We'll leave math operators (+ - = / *) alone, but clean out weird artifacts if any
  
  // Normalize spacing
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n'); // Max 2 newlines

  return cleaned.trim();
};

module.exports = { contentExtractor, cleaner };
