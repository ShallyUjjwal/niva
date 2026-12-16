import { traceLlmAttempt, annotateLlmRouting, currentTraceId } from './observability/trace.js';

// Chat LLM client — Groq's OpenAI-compatible chat completions API (plain fetch,
// no extra dependency). GROQ_API_KEY stays in the environment, server side.
//
// Primary model: qwen/qwen3.8-27b (GROQ_MODEL). Fallback: openai/gpt-oss-120b
// (GROQ_FALLBACK_MODEL; empty string disables it), same Groq key. Tool use works
// on both (no parallel tool calls; the agent loop simply makes another round).
// See groqChat for exactly which failures trigger the fallback.

export const GROQ_URL = process.env.GROQ_API_URL || 'https://api.groq.com/openai/v1/chat/completions';
const timeoutMs = () => Number(process.env.GROQ_TIMEOUT_MS) || 30_000;

export class LlmError extends Error {
  /**
   * @param {string} message  safe, user-presentable text
   * @param {string} kind
   * @param {object} [detail] diagnostics for logs/evaluations ONLY (never shown to customers):
   *   { status, code, type, message, body, retryAfterSeconds, dailyLimit }
   */
  constructor(message, kind = 'llm_failed', detail = null) {
    super(message);
    this.name = 'LlmError';
    this.kind = kind;
    this.detail = detail;
  }
}

/** Read an error response into diagnostics. Never throws; the body is truncated and the API key is never in it. */
export async function describeUpstream(res) {
  let body = '';
  try { body = (await res.text()).slice(0, 1500); } catch { /* unreadable body */ }
  let parsed = null;
  try { parsed = JSON.parse(body)?.error ?? null; } catch { /* not JSON */ }
  const message = String(parsed?.message ?? '');
  const retry = Number(res.headers?.get?.('retry-after'));
  return {
    status: res.status,
    code: parsed?.code ?? null,
    type: parsed?.type ?? null,
    message: message.slice(0, 400),
    body,
    retryAfterSeconds: Number.isFinite(retry) ? retry : null,
    // Groq words a per-day request cap as "... on requests per day (RPD) ...".
    dailyLimit: res.status === 429 && /requests per day|\(RPD\)/i.test(message),
  };
}

export function isLlmConfigured() {
  return Boolean(process.env.GROQ_API_KEY);
}

// ---------------------------------------------------------------- model selection and fallback
export const PRIMARY_MODEL_DEFAULT = 'qwen/qwen3.8-27b';
export const FALLBACK_MODEL_DEFAULT = 'openai/gpt-oss-120b';

/**
 * Primary = GROQ_MODEL (default Qwen). Fallback = GROQ_FALLBACK_MODEL (default openai/gpt-oss-120b, same Groq key,
 * no extra service). Set GROQ_FALLBACK_MODEL to an empty string to turn fallback off.
 * @returns {{primary: string, fallback: string|null}}
 */
export function modelConfig(env = process.env) {
  const primary = String(env.GROQ_MODEL || '').trim() || PRIMARY_MODEL_DEFAULT;
  const raw = env.GROQ_FALLBACK_MODEL === undefined ? FALLBACK_MODEL_DEFAULT : String(env.GROQ_FALLBACK_MODEL).trim();
  return { primary, fallback: raw && raw !== primary ? raw : null };
}

/**
 * Is this failure a TRANSIENT problem with the model/provider, where another model may succeed?
 * Returns the reason, or null when falling back would be wrong:
 *   eligible : rate_limited (429, per-minute or daily) · server_error (5xx) · timeout · connection_failure
 *              · tool_call_generation_failed (Groq 400 code tool_use_failed: the MODEL produced a malformed tool call;
 *                this is not our request being invalid, and it is matched by that exact code only)
 *   NOT      : any other 4xx (malformed request, validation, unknown model), auth failures (same key would fail on
 *              the fallback too), unreadable/empty responses, missing configuration, and anything raised by the
 *              application's own tools or business rules (those never reach this layer).
 */
export function fallbackReason(err) {
  if (!(err instanceof LlmError)) return null;
  if (err.kind === 'rate_limited') return 'rate_limited';
  if (err.kind === 'timeout') return 'timeout';
  if (err.kind === 'unreachable') return 'connection_failure';
  if (err.kind === 'upstream_error') {
    if (err.detail?.status >= 500) return 'server_error';
    if (err.detail?.status === 400 && err.detail?.code === 'tool_use_failed') return 'tool_call_generation_failed';
  }
  return null;
}

// One structured line per model request: no prompts, no answers, no keys.
let logger = (line) => console.info(`[assistant-llm] ${JSON.stringify(line)}`);
export function setLlmLogger(fn) { logger = typeof fn === 'function' ? fn : () => {}; }

// After the primary is rate-limited, skip it until the provider says it is free again (capped) so the following
// steps of the same conversation do not each waste a request, and one answer is not split across two models.
let primaryCooldownUntil = 0;
const COOLDOWN_DEFAULT_MS = 30_000; const COOLDOWN_MAX_MS = 10 * 60_000;
let clock = () => Date.now();
export function resetLlmState({ now } = {}) { primaryCooldownUntil = 0; clock = now || (() => Date.now()); }

const failTag = (e) => `${e.kind}${e.detail?.status ? `/${e.detail.status}` : ''}${e.detail?.code ? `/${e.detail.code}` : ''}`;

/**
 * Ask the chat model. Same messages (system instructions, history, tool results) and the same tool schemas go to
 * whichever model answers. The LLM call never runs a tool, so a failed attempt cannot repeat a tool side effect:
 * tools run once, in the agent loop, after a model has answered.
 *   1. The primary is tried. A garbled tool call is retried up to twice on the primary at a warmer temperature
 *      (0.2 → 0.5 → 0.8) because it is random. No other failure is retried on the same model.
 *   2. If the failure is eligible (see fallbackReason) the fallback model is tried once, with the same input.
 *   3. If both fail, the LAST error is thrown as kind "all_models_failed" with the reasons in detail; the route turns
 *      it into a calm "temporarily unavailable" message. A non-eligible failure is thrown unchanged, without fallback.
 * @param {{messages: object[], tools?: object[]}} input
 * @returns {Promise<{role:'assistant', content:string|null, tool_calls?:object[]}>}
 */
export async function groqChat({ messages, tools }) {
  // Observability only: each provider attempt becomes a generation observation (no-op when tracing is off or outside a chat trace).
  const attemptOf = (model, role, attempt, temperature) => traceLlmAttempt({ model, role, attempt, temperature, messages }, (onResponse) => callGroq(model, { messages, tools }, temperature, { onResponse }));
  if (!isLlmConfigured()) throw new LlmError('GROQ_API_KEY is not configured.', 'not_configured');
  const { primary, fallback } = modelConfig();
  const t0 = clock();
  const log = { event: 'llm_call', primaryModel: primary, fallbackModel: fallback, failureReason: null, failure: null, selectedModel: null, primaryLatencyMs: null, fallbackLatencyMs: null, latencyMs: null, outcome: null };
  const finish = (outcome, selectedModel) => { log.outcome = outcome; log.selectedModel = selectedModel; log.latencyMs = clock() - t0; const traceId = currentTraceId(); if (traceId) log.traceId = traceId; annotateLlmRouting(log); try { logger(log); } catch { /* logging must never break an answer */ } };

  let primaryErr = null;
  if (fallback && clock() < primaryCooldownUntil) {
    log.failureReason = 'primary_cooling_down'; // skipped on purpose; the earlier rate limit is still in force
  } else {
    const t1 = clock();
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const out = await attemptOf(primary, 'primary', attempt, attempt === 1 ? 0.2 : 0.2 + 0.3 * (attempt - 1));
        log.primaryLatencyMs = clock() - t1; finish('primary_ok', primary); return out;
      } catch (err) {
        primaryErr = err;
        if (fallbackReason(err) === 'tool_call_generation_failed' && attempt < 3) continue;
        break;
      }
    }
    log.primaryLatencyMs = clock() - t1;
    log.failure = failTag(primaryErr);
    log.failureReason = fallbackReason(primaryErr) || 'not_eligible';
    if (primaryErr.kind === 'rate_limited') {
      const ra = Number(primaryErr.detail?.retryAfterSeconds);
      primaryCooldownUntil = clock() + Math.min(COOLDOWN_MAX_MS, Number.isFinite(ra) && ra > 0 ? ra * 1000 : COOLDOWN_DEFAULT_MS);
    }
    if (!fallbackReason(primaryErr)) { finish('failed_not_eligible_for_fallback', primary); throw primaryErr; }
    if (!fallback) { finish('failed_no_fallback_configured', primary); throw primaryErr; }
  }

  const t2 = clock();
  try {
    const out = await attemptOf(fallback, 'fallback', 1, 0.2);
    log.fallbackLatencyMs = clock() - t2; finish('fallback_ok', fallback); return out;
  } catch (fbErr) {
    log.fallbackLatencyMs = clock() - t2;
    log.failure = [log.failure, `fallback:${failTag(fbErr)}`].filter(Boolean).join(' | ');
    finish('all_models_failed', null);
    const retry = Math.max(Number(primaryErr?.detail?.retryAfterSeconds) || 0, Number(fbErr.detail?.retryAfterSeconds) || 0);
    throw new LlmError('The AI service is temporarily unavailable.', 'all_models_failed', { primary: primaryErr ? failTag(primaryErr) : 'primary_cooling_down', fallback: failTag(fbErr), status: fbErr.detail?.status, retryAfterSeconds: retry || null });
  }
}

/**
 * One chat completion on ONE explicit model: no fallback, no retry, no cooldown. Used by the offline evaluation
 * judge, which must always run on the model it records (a silent model switch would make scores incomparable).
 * `jsonMode` asks Groq for a JSON object. Errors are the same LlmError kinds as the assistant path.
 */
export async function groqComplete({ model, messages, temperature = 0, maxTokens = 1200, jsonMode = false }) {
  if (!isLlmConfigured()) throw new LlmError('GROQ_API_KEY is not configured.', 'not_configured');
  if (!model) throw new LlmError('No model given.', 'invalid_request');
  return callGroq(model, { messages }, temperature, { maxTokens, responseFormat: jsonMode ? { type: 'json_object' } : undefined });
}

async function callGroq(model, { messages, tools }, temperature = 0.2, { maxTokens = 700, responseFormat, onResponse } = {}) {

  let res;
  try {
    res = await fetch(GROQ_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model,
        messages,
        ...(tools?.length ? { tools, tool_choice: 'auto' } : {}),
        ...(responseFormat ? { response_format: responseFormat } : {}),
        temperature, // 0.2: answers should follow the tool results; raised only when retrying a garbled tool call
        max_tokens: maxTokens,
      }),
      signal: AbortSignal.timeout(timeoutMs()),
    });
  } catch (err) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      throw new LlmError('The AI service timed out.', 'timeout');
    }
    throw new LlmError('The AI service could not be reached.', 'unreachable');
  }

  if (!res.ok) {
    const detail = await describeUpstream(res);
    if (res.status === 429) throw new LlmError('The AI service is busy.', 'rate_limited', detail);
    if (res.status === 401 || res.status === 403) throw new LlmError('The AI service rejected the credentials.', 'auth_failed', detail);
    throw new LlmError(`The AI service returned an error (${res.status}).`, 'upstream_error', detail);
  }

  let data;
  try { data = await res.json(); } catch { throw new LlmError('The AI service returned an unreadable response.', 'bad_response'); }
  const message = data?.choices?.[0]?.message;
  if (!message || (message.content == null && !message.tool_calls?.length)) {
    throw new LlmError('The AI service returned an empty response.', 'bad_response');
  }
  try { onResponse?.({ usage: data?.usage, model: data?.model, id: data?.id }); } catch { /* observability hook must never matter */ }
  return message;
}
