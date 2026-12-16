// Reply formatting for the customer chat widget.
//
// The widget shows replies as PLAIN TEXT (white-space: pre-wrap), so Markdown
// such as **bold**, headings or tables would appear as literal symbols. The
// prompt asks the model for plain text; tidyReply() is the safety net, and
// formatIssues() is the objective checker used by tests and the evaluation.
// Neither ever adds, removes or changes a fact: only symbols and spacing.

const NBSP_LIKE = /[\u2010\u2011\u2012\u2013]/g;   // fancy hyphens the model likes → "-"
const ODD_SPACES = /[\u00A0\u2007\u202F\u2009\u200A]/g;   // non-breaking / thin spaces → normal space
const ZERO_WIDTH = /[\u200B-\u200D\uFEFF]/g;

/** Currency written as Rs / Rs. / INR / ₹ 399 / 399 rupees → ₹399. Amounts are untouched. */
export function normalizeCurrency(text) {
  return text
    .replace(/\b(?:Rs\.?|INR)\s*(\d[\d,]*(?:\.\d+)?)/gi, '₹$1')
    .replace(/₹\s+(\d)/g, '₹$1')
    .replace(/(\d[\d,]*(?:\.\d+)?)\s*(?:rupees|rupee)\b/gi, '₹$1');
}

export function tidyReply(raw) {
  if (typeof raw !== 'string') return '';
  let t = raw.replace(ZERO_WIDTH, '').replace(ODD_SPACES, ' ').replace(NBSP_LIKE, '-').replace(/\r\n?/g, '\n');

  // Markdown tables → one line per row ("a · b · c"); drop the |---| separator rows.
  t = t.split('\n').map((line) => {
    if (/^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(line) && /-/.test(line)) return null;
    if (/^\s*\|.*\|\s*$/.test(line)) {
      const cells = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim()).filter(Boolean);
      return cells.length ? `- ${cells.join(' · ')}` : null;
    }
    return line;
  }).filter((l) => l !== null).join('\n');

  t = t
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')              // headings
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')             // **bold**
    .replace(/__([^_\n]+)__/g, '$1')                 // __bold__
    .replace(/(?<![\w*])\*([^*\n]+)\*(?![\w*])/g, '$1') // *italic*
    .replace(/^\s*[*•]\s+/gm, '- ')                  // bullets → "- "
    .replace(/^\s*---+\s*$/gm, '')                   // horizontal rules
    .replace(/`([^`\n]+)`/g, '$1')                   // inline code
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n');
  return normalizeCurrency(t).trim();
}

/**
 * Objective formatting problems in a reply. Returns an array of short codes
 * (empty = clean). Used by tests and the response-quality evaluation.
 */
export function formatIssues(text, { maxChars = 700 } = {}) {
  const t = String(text ?? '');
  const issues = [];
  if (/\*\*|__/.test(t)) issues.push('markdown-bold');
  if (/^\s{0,3}#{1,6}\s/m.test(t)) issues.push('markdown-heading');
  if (/^\s*\|.*\|\s*$/m.test(t)) issues.push('markdown-table');
  if (/`/.test(t)) issues.push('markdown-code');
  if (/\b(?:Rs\.?|INR)\s*\d/i.test(t) || /\d\s*(?:rupees?)\b/i.test(t) || /₹\s+\d/.test(t)) issues.push('currency-format');
  if (/[\u2010-\u2013\u200B-\u200D\uFEFF\u00A0\u2007\u202F\u2009\u200A]/.test(t)) issues.push('odd-characters');
  if (/\n{3,}/.test(t)) issues.push('excess-blank-lines');
  if (t.length > maxChars) issues.push('too-long');
  if (/^\s*(?:yes|sure|absolutely|of course|great)[!]+/i.test(t)) issues.push('filler-opening');
  // Same sentence repeated.
  const sentences = t.split(/(?<=[.!?])\s+/).map((s) => s.trim().toLowerCase()).filter((s) => s.length > 20);
  if (new Set(sentences).size < sentences.length) issues.push('repeated-sentence');
  return issues;
}
