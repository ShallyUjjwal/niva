// Redaction for observability data. EVERYTHING sent to Langfuse passes through here first (and the span processor
// applies maskValue() again as a second line of defence). Principles:
//   * allowlist, not denylist: tool arguments and results are summarised, never copied;
//   * free text is masked (emails, phones, long numbers, tokens, order references) and truncated;
//   * no retrieved chunk text, no database rows, no order details, no credentials, ever.
import { createHash } from 'node:crypto';

export const MAX_TEXT = 300;
const SENSITIVE_KEY = /pass(word)?|secret|token|api[-_]?key|authorization|auth|cookie|credential|bearer|jwt|signature|otp|cvv|card|account|phone|mobile|email|address|pincode|pin_code|order_?ref|order_?id|customer|user_?id|ssn|aadhaar|pan\b/i;

const PATTERNS = [
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/g, '[token]'],                      // JWT
  [/\b(?:gsk|sk|pk|lf|hf|rzp)_[A-Za-z0-9_-]{8,}\b/gi, '[key]'],                                      // provider keys
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [token]'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|[A-Za-z0-9._-]{2,}@[a-z]{2,}\b/g, '[email]'],     // email and UPI ids
  [/\b(order\s*(?:id|ref(?:erence)?|number|no\.?)?\s*[#:]?\s*)[A-Fa-f0-9-]{4,36}\b/gi, '$1[order-ref]'], // order references
  [/(?:\+?\d[\d\s().-]{6,}\d)/g, '[number]'],
  [/\b\d{6,}\b/g, '[number]'],                                                                          // pin codes, bare long numbers                                                          // phones, cards, pin codes, long digit runs
  [/\b[A-Za-z0-9+/_-]{32,}={0,2}(?=\s|$|[.,;:!?)"'])/g, '[secret]'],                                   // long opaque strings
];

// Strings that are EXACTLY a provider response id or a failure tag we generate ourselves (e.g. "rate_limited/429/rate_limit_exceeded
// | fallback:upstream_error/503") carry no personal data, but the generic rules below would mangle them. Exact full-string match only.
const SAFE_IDENTIFIER = [
  /^chatcmpl-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i,                                   // provider response id (a UUID)
  /^(?:fallback:)?[a-z_]{3,40}(?:\/\d{3})?(?:\/[a-z_]{3,60})?(?: \| (?:fallback:)?[a-z_]{3,40}(?:\/\d{3})?(?:\/[a-z_]{3,60})?)*$/, // failure tags
];

/** Mask sensitive patterns in free text; truncate to `max` characters (Infinity = mask only). */
export function redactText(value, max = MAX_TEXT) {
  let s = String(value ?? '');
  if (s.length <= 200 && SAFE_IDENTIFIER.some((re) => re.test(s))) return s;
  for (const [re, rep] of PATTERNS) s = s.replace(re, rep);
  s = s.replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** Whether text may be stored at all (LANGFUSE_CAPTURE_TEXT=false keeps lengths and metadata only). */
export const captureText = (env = process.env) => String(env.LANGFUSE_CAPTURE_TEXT ?? 'true').toLowerCase() !== 'false';

/** A short, one-way identifier for a signed-in user. Never the id itself, never an email. */
export function hashUserId(id, env = process.env) {
  if (id == null || id === '') return undefined;
  return createHash('sha256').update(`${env.LANGFUSE_USER_HASH_SALT || 'niva-observability'}:${String(id)}`).digest('hex').slice(0, 16);
}

/** Text safe to store: redacted and truncated, or just its length when text capture is off. */
export function safeText(value, { max = MAX_TEXT, env = process.env } = {}) {
  const raw = String(value ?? '');
  return captureText(env) ? redactText(raw, max) : `[text not stored, ${raw.length} chars]`;
}

/** Second line of defence applied by the span processor to every attribute value before export. */
export function maskValue(v, depth = 0) {
  if (typeof v === 'string') return redactText(v, Infinity);
  if (v == null || typeof v !== 'object') return v;
  if (depth > 6) return '[depth limit]';
  if (Array.isArray(v)) return v.slice(0, 100).map((x) => maskValue(x, depth + 1));
  const out = {};
  for (const [k, x] of Object.entries(v)) out[k] = SENSITIVE_KEY.test(k) && k !== 'order_ref_present' ? '[REDACTED]' : maskValue(x, depth + 1);
  return out;
}

const ARG_KEYS = {   // the only arguments ever recorded, per tool (all public catalogue / knowledge search inputs)
  search_knowledge_base: ['query'],
  search_products: ['query', 'category', 'light', 'difficulty', 'indoor_outdoor', 'min_price', 'max_price', 'in_stock_only'],
  get_product_details: ['product_name'], check_product_stock: ['product_name'], get_product_price: ['product_name'],
  get_payment_options: [], get_my_orders: [],
};

/** Arguments the model supplied, reduced to what is safe. get_my_orders arguments are never copied (only whether an order ref was given). */
export function summarizeToolArgs(name, rawArgs, { env = process.env } = {}) {
  let args = rawArgs;
  if (typeof args === 'string') { try { args = args.trim() ? JSON.parse(args) : {}; } catch { return { argumentsParsed: false }; } }
  if (!args || typeof args !== 'object' || Array.isArray(args)) return { argumentsParsed: false };
  const out = {};
  if (name === 'get_my_orders') out.order_ref_present = Boolean(args.order_ref);
  for (const k of ARG_KEYS[name] || []) {
    if (!(k in args) || SENSITIVE_KEY.test(k)) continue;
    const v = args[k];
    out[k] = typeof v === 'string' ? safeText(v, { max: 120, env }) : (typeof v === 'number' || typeof v === 'boolean') ? v : '[unsupported type]';
  }
  out.droppedArgumentCount = Object.keys(args).filter((k) => !(ARG_KEYS[name] || []).includes(k)).length;
  return out;
}

/** What a tool returned, reduced to status, size and counts. Never the content (it can hold order and catalogue rows). */
export function summarizeToolResult(name, ok, content) {
  const s = { ok: Boolean(ok), bytes: typeof content === 'string' ? content.length : 0 };
  try {
    const j = JSON.parse(content);
    if (j && typeof j === 'object') {
      if (j.truncated) s.truncated = true;
      if (j.error) s.errored = true;
      for (const k of ['chunks', 'products', 'listings', 'orders', 'items', 'results']) if (Array.isArray(j[k])) { s[`${k}Count`] = j[k].length; break; }
      if (typeof j.found === 'boolean') s.found = j.found;
    }
  } catch { /* not JSON: size only */ }
  return s;
}

/** The messages sent to the model, as structure only: counts, tool names, a prompt fingerprint, the redacted latest question. */
export function summarizeMessages(messages, { env = process.env } = {}) {
  const sys = messages.find((m) => m.role === 'system');
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  return {
    systemPromptSha256: sys ? createHash('sha256').update(String(sys.content)).digest('hex').slice(0, 12) : null,
    systemPromptChars: sys ? String(sys.content).length : 0,
    messageCount: messages.length,
    historyMessages: messages.filter((m) => m.role === 'user' || m.role === 'assistant').length - 1,
    latestUserMessage: lastUser ? safeText(lastUser.content, { env }) : null,
    assistantToolCalls: messages.flatMap((m) => (m.tool_calls || []).map((c) => String(c?.function?.name))),
    toolResults: messages.filter((m) => m.role === 'tool').map((m) => ({ tool: String(m.name), chars: String(m.content ?? '').length })),
  };
}
