// The observations NIVA emits, one function per kind, so call sites stay one-liners and redaction is in one place.
// Hierarchy:  assistant-chat (route) → agent-run → llm-step-N → groq:<model> (generation, one per attempt)
//                                              → tool:<name> → retrieve-knowledge → embed-query
import { observe, currentScope, currentTraceId, NOOP_HANDLE } from './langfuse.js';
import { safeText, hashUserId, summarizeMessages, summarizeToolArgs, summarizeToolResult } from './redact.js';

export { currentTraceId };
const ORDER_TOOLS = new Set(['get_my_orders']);
const withheld = (n) => `[withheld: this answer may contain order details, ${n} chars]`;

/** Root trace for one chat request (called by the route). */
export function traceChat({ message, history, userId }, fn) {
  return observe('assistant-chat', {
    type: 'span', root: true,
    input: { question: safeText(message), questionChars: String(message ?? '').length, historyTurns: Array.isArray(history) ? history.length : 0 },
    metadata: { signedIn: Boolean(userId), route: 'POST /api/assistant/chat' },
    attributes: { traceName: 'assistant-chat', tags: ['niva-assistant'], ...(userId ? { userId: hashUserId(userId) } : {}) },
  }, async (h) => {
    try {
      const out = await fn();
      const sensitive = Boolean(currentScope()?.sensitive);
      h.update({ output: { reply: sensitive ? withheld(String(out?.reply ?? '').length) : safeText(out?.reply), replyChars: String(out?.reply ?? '').length, toolsUsed: (out?.toolsUsed || []).map((t) => t.name), linkCount: out?.links?.length ?? 0, status: 'ok' } });
      return out;
    } catch (err) {
      h.update({ output: { status: 'error', kind: err?.kind || err?.name || 'error', httpStatus: err?.status }, statusMessage: String(err?.kind || 'error') });
      throw err;
    }
  });
}

/** The agent loop for one question. */
export function traceAgentRun({ maxSteps, maxToolCalls, tools, signedIn }, fn) {
  return observe('agent-run', { type: 'agent', metadata: { maxSteps, maxToolCalls, toolsOffered: tools, signedIn } }, async (h) => {
    try {
      const out = await fn();
      h.update({ output: { toolsUsed: (out.toolsUsed || []).map((t) => `${t.name}:${t.ok ? 'ok' : 'error'}`), replyChars: String(out.reply ?? '').length }, metadata: { outcome: 'answered' } });
      return out;
    } catch (err) { h.update({ metadata: { outcome: 'error', errorKind: err?.kind || err?.name } }); throw err; }
  });
}

/** One model round trip of the agent loop. */
export function traceLlmStep(step, { messages, toolNames }, fn) {
  return observe(`llm-step-${step}`, { type: 'span', input: summarizeMessages(messages), metadata: { step, toolsOffered: toolNames } }, async (h) => {
    const scope = currentScope(); if (scope) { scope.stepHandle = h; scope.step = step; }
    try {
      const reply = await fn();
      const calls = Array.isArray(reply?.tool_calls) ? reply.tool_calls : [];
      const sensitive = Boolean(currentScope()?.sensitive);
      h.update({ output: { toolCalls: calls.map((c) => String(c?.function?.name)), contentChars: typeof reply?.content === 'string' ? reply.content.length : 0,
        content: calls.length ? undefined : (typeof reply?.content === 'string' ? (sensitive ? withheld(reply.content.length) : safeText(reply.content)) : undefined) } });
      return reply;
    } catch (err) { h.update({ output: { errorKind: err?.kind || err?.name } }); throw err; }
    finally { if (scope) scope.stepHandle = null; }
  });
}

/** Model routing summary (primary, fallback, reason, selected model, latencies) attached to the current llm-step. */
export function annotateLlmRouting(log) {
  try {
    const h = currentScope()?.stepHandle; if (!h) return;
    h.update({ metadata: { routing: { primaryModel: log.primaryModel, fallbackModel: log.fallbackModel, failureReason: log.failureReason, failure: log.failure, selectedModel: log.selectedModel, outcome: log.outcome, primaryLatencyMs: log.primaryLatencyMs, fallbackLatencyMs: log.fallbackLatencyMs, totalLatencyMs: log.latencyMs } } });
  } catch { /* tracing must never matter */ }
}

/**
 * One provider call (a generation). `call(onResponse)` performs the request. Usage is recorded only when the provider
 * returned it; nothing is estimated.
 */
export function traceLlmAttempt({ model, role, attempt, temperature, maxTokens = 700, messages }, call) {
  return observe(`groq:${model}`, { type: 'generation', model, modelParameters: { temperature, max_tokens: maxTokens }, input: summarizeMessages(messages), metadata: { provider: 'groq', role, attempt } }, async (h) => {
    let meta = null; const t0 = Date.now();
    try {
      const msg = await call((r) => { meta = r; });
      const sensitive = Boolean(currentScope()?.sensitive); const u = meta?.usage;
      const usageDetails = u && [u.prompt_tokens, u.completion_tokens].every(Number.isFinite) ? { input: u.prompt_tokens, output: u.completion_tokens, ...(Number.isFinite(u.total_tokens) ? { total: u.total_tokens } : {}) } : undefined;
      const calls = Array.isArray(msg?.tool_calls) ? msg.tool_calls : [];
      h.update({ output: { toolCalls: calls.map((c) => String(c?.function?.name)), content: calls.length || typeof msg?.content !== 'string' ? undefined : (sensitive ? withheld(msg.content.length) : safeText(msg.content)) },
        ...(usageDetails ? { usageDetails } : {}), metadata: { status: 'ok', latencyMs: Date.now() - t0, responseModel: meta?.model, providerResponseId: meta?.id, usageReported: Boolean(usageDetails) } });
      return msg;
    } catch (err) {
      h.update({ metadata: { status: 'error', latencyMs: Date.now() - t0, errorKind: err?.kind || err?.name, httpStatus: err?.detail?.status, errorCode: err?.detail?.code, retryAfterSeconds: err?.detail?.retryAfterSeconds }, statusMessage: String(err?.kind || 'error') });
      throw err;
    }
  });
}

/** One tool execution. Arguments and result are reduced to safe summaries; an order lookup marks the run sensitive. */
export function traceTool(name, rawArgs, run) {
  const label = String(name).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60) || 'unknown';
  return observe(`tool:${label}`, { type: 'tool', input: summarizeToolArgs(name, rawArgs), metadata: { tool: label } }, async (h) => {
    if (ORDER_TOOLS.has(name)) { const s = currentScope(); if (s) s.sensitive = true; }
    const t0 = Date.now();
    const result = await run();
    h.update({ output: summarizeToolResult(name, result?.ok, result?.content), metadata: { status: result?.ok ? 'ok' : 'error', latencyMs: Date.now() - t0 }, ...(result?.ok ? {} : { level: 'WARNING' }) });
    return result;
  });
}

/** Knowledge retrieval: query (redacted), settings and chunk METADATA only. Chunk text is never recorded. */
export function traceRetrieval({ query, topK, minScore }, run) {
  return observe('retrieve-knowledge', { type: 'retriever', input: { query: safeText(query, { max: 200 }), topK, minScore }, metadata: { store: 'pgvector knowledge_chunks' } }, async (h) => {
    const rows = await run();
    h.update({ output: { returned: rows.length, chunks: rows.map((r) => ({ source: r.source, heading: r.heading, score: r.score, chars: String(r.content ?? '').length })) } });
    return rows;
  });
}

/** Query embedding: latency and dimensions only (no text, no vector). */
export function traceEmbedding(model, run) {
  return observe('embed-query', { type: 'embedding', model, metadata: { local: true } }, async (h) => {
    const t0 = Date.now(); const vec = await run();
    h.update({ metadata: { latencyMs: Date.now() - t0, dimensions: Array.isArray(vec) ? vec.length : undefined } });
    return vec;
  });
}
export { NOOP_HANDLE };
