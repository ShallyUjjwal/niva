// The "contact customer support" email: link building, privacy masking and linking of the support address in replies.
// Nothing here sends anything: it only builds a mailto: link the customer opens in their own mail app and reviews first.
export const SUPPORT_EMAIL = 'support@niva.in';
export const SUPPORT_SUBJECT = 'Help needed from NIVA Plant Assistant';
export const SUPPORT_LABEL = 'Need more help? Contact our customer support team.';
const MAX_HREF = 1800;          // some mail clients drop or reject longer mailto: links
const MAX_QUESTIONS = 5;
const MAX_QUESTION_CHARS = 200;

/** Remove personal or order details from text before it goes into an email body. */
export function maskSensitive(text) {
  return String(text ?? '')
    .replace(/https?:\/\/\S+/gi, '[link removed]')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '[id removed]')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, (m) => (m.toLowerCase() === SUPPORT_EMAIL ? m : '[email removed]'))
    .replace(/\b(?:order|ord|booking|tracking)\b[\s#:no.-]*[A-Za-z]*\d[A-Za-z0-9-]*/gi, '[order reference removed]')
    .replace(/\b[A-Z]{2,}-?\d{3,}\b/g, '[reference removed]')
    .replace(/(?:\+?\d[\s().-]?){9,}\d/g, '[number removed]')
    .replace(/\b\d{6,}\b/g, '[number removed]')
    .replace(/\s+/g, ' ').trim();
}

/**
 * mailto: link to support. Body = a short template plus context: the customer's own recent questions (masked) and the
 * plants discussed. The assistant's replies are NOT copied: they can hold order or account details.
 * @param {{role: string, content: string, error?: boolean}[]} messages
 * @param {{plants?: string[]}|null} context
 */
export function buildSupportMailto(messages = [], context = null) {
  const plants = (Array.isArray(context?.plants) ? context.plants : []).map((p) => maskSensitive(p)).filter(Boolean).slice(0, 3);
  let questions = (Array.isArray(messages) ? messages : [])
    .filter((m) => m && m.role === 'user' && !m.error && typeof m.content === 'string')
    .map((m) => maskSensitive(m.content).slice(0, MAX_QUESTION_CHARS)).filter(Boolean).slice(-MAX_QUESTIONS);
  const href = () => {
    const lines = [
      'Hi NIVA support,', '', 'I need help from a person. Please describe what you need here:', '', '',
      'Order number (optional, add it yourself): ', '', '--- From my chat with the NIVA plant assistant ---',
    ];
    if (plants.length) lines.push(`Plants discussed: ${plants.join(', ')}`);
    if (questions.length) { lines.push('My recent questions:'); questions.forEach((q) => lines.push(`- ${q}`)); }
    return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(SUPPORT_SUBJECT)}&body=${encodeURIComponent(lines.join('\n'))}`;
  };
  let out = href();
  while (out.length > MAX_HREF && questions.length) { questions = questions.slice(1); out = href(); }   // drop the oldest first
  return out;
}

/** Split text so the support address can be rendered as a link: [{text}|{email}], text otherwise untouched. */
export function splitSupportEmail(text) {
  const parts = []; const re = /support@niva\.in/gi; let last = 0; const s = String(text ?? '');
  for (const m of s.matchAll(re)) {
    if (m.index > last) parts.push({ text: s.slice(last, m.index) });
    parts.push({ email: m[0] }); last = m.index + m[0].length;
  }
  if (last < s.length) parts.push({ text: s.slice(last) });
  return parts;
}
