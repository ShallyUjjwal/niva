// Langfuse (SDK v6 on OpenTelemetry) integration: initialisation, shutdown and one safe wrapper, observe().
//
// Design rules, all enforced here so call sites stay one-liners:
//   * OFF unless LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY are set (then every helper is a pass-through);
//   * tracing can never break a request: SDK errors are swallowed and logged once, the wrapped function always runs,
//     and its own result or error is returned/thrown unchanged;
//   * observations are created only inside a chat trace started by the route (traceScope). Anything else that calls
//     the same code (evaluation scripts, the LLM judge, tests) produces nothing;
//   * data is already redacted by the caller (redact.js); the span processor masks again before export.
import { AsyncLocalStorage } from 'node:async_hooks';
import { context, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { LangfuseSpanProcessor } from '@langfuse/otel';
import { setLangfuseTracerProvider, startActiveObservation, propagateAttributes } from '@langfuse/tracing';
import { maskValue } from './redact.js';

const als = new AsyncLocalStorage();
let provider = null; let enabled = false; let processors = []; let warned = false;
const warnOnce = (msg) => { if (!warned) { warned = true; try { console.warn(`[observability] ${msg}`); } catch { /* ignore */ } } };

export const isEnabled = () => enabled;
export const NOOP_HANDLE = Object.freeze({ update() {}, error() {}, traceId: undefined, observationId: undefined });

/**
 * Start tracing. Idempotent. `spanProcessors` replaces the Langfuse exporter (tests pass an in-memory exporter);
 * `exporter` swaps only the network exporter (tests) while keeping the real Langfuse processor, masking and attribute
 * propagation; otherwise credentials come from the environment. Returns whether tracing is on. Never throws.
 */
export function initObservability({ env = process.env, spanProcessors, exporter } = {}) {
  if (provider) return enabled;
  try {
    if (!spanProcessors) {
      if (!env.LANGFUSE_PUBLIC_KEY || !env.LANGFUSE_SECRET_KEY) return false;       // not configured: stay off, silently
      spanProcessors = [new LangfuseSpanProcessor({
        publicKey: env.LANGFUSE_PUBLIC_KEY, secretKey: env.LANGFUSE_SECRET_KEY,
        baseUrl: env.LANGFUSE_BASEURL || env.LANGFUSE_BASE_URL || undefined,
        mask: ({ data }) => maskValue(data),
        environment: env.LANGFUSE_TRACING_ENVIRONMENT || env.NODE_ENV || 'development',
        timeout: 5,
        ...(exporter ? { exporter, exportMode: 'immediate' } : {}),
      })];
    }
    processors = spanProcessors;
    // Name the service explicitly: the default is "unknown_service:<path to node.exe>", which leaks a local file path.
    provider = new NodeTracerProvider({ spanProcessors, resource: resourceFromAttributes({ 'service.name': env.OTEL_SERVICE_NAME || 'niva-backend' }) });
    setLangfuseTracerProvider(provider);
    context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
    enabled = true;
  } catch (err) {
    warnOnce(`tracing disabled, initialisation failed: ${err?.message}`);
    provider = null; enabled = false;
  }
  return enabled;
}

/** Send what is buffered. Safe at any time; bounded by `timeoutMs`; never throws. */
export async function flushObservability(timeoutMs = 5000) {
  if (!enabled || !provider) return false;
  try { await Promise.race([provider.forceFlush(), new Promise((_, rej) => setTimeout(() => rej(new Error('flush timed out')), timeoutMs).unref())]); return true; } catch (err) { warnOnce(`flush failed: ${err?.message}`); return false; }
}

/** Flush and stop. Call on process shutdown. Safe to call twice or when tracing is off. */
export async function shutdownObservability(timeoutMs = 5000) {
  if (!provider) return false;
  const p = provider; provider = null; enabled = false;
  try { await Promise.race([p.shutdown(), new Promise((_, rej) => setTimeout(() => rej(new Error('shutdown timed out')), timeoutMs).unref())]); return true; } catch (err) { warnOnce(`shutdown failed: ${err?.message}`); return false; }
}

export const currentScope = () => als.getStore() || null;
export function currentTraceId() { try { return trace.getActiveSpan()?.spanContext().traceId; } catch { return undefined; } }

function makeHandle(obs) {
  const safe = (fn) => { try { fn(); } catch (err) { warnOnce(`observation update failed: ${err?.message}`); } };
  return {
    traceId: obs?.traceId, observationId: obs?.id,
    update: (attrs) => safe(() => obs.update(attrs)),
    error: (err) => safe(() => obs.update({ level: 'ERROR', statusMessage: String(err?.kind || err?.name || 'error').slice(0, 120) })),
  };
}

/**
 * Run `fn(handle)` inside an observation. `type` ∈ span|generation|retriever|tool|agent|chain|embedding|event.
 * Without an enclosing chat trace (or with tracing off) it just runs fn(NOOP_HANDLE). fn's result/error pass through
 * untouched even if the SDK fails before, during or after it.
 */
export async function observe(name, { type = 'span', input, metadata, model, modelParameters, root = false, attributes } = {}, fn) {
  if (!enabled || (!root && !als.getStore())) return fn(NOOP_HANDLE);
  let started = false; let outcome = null;
  const run = async (obs) => {
    started = true;
    const handle = makeHandle(obs);
    handle.update({ input, metadata, ...(model ? { model } : {}), ...(modelParameters ? { modelParameters } : {}) });
    try { const value = await fn(handle); outcome = { ok: true, value }; return value; } catch (err) { outcome = { ok: false, err }; handle.error(err); throw err; }
  };
  try {
    const exec = () => startActiveObservation(name, run, { asType: type });
    const scoped = (root ? (f) => als.run({ sensitive: false, step: 0 }, f) : (f) => f());
    const withAttrs = attributes ? (f) => propagateAttributes(attributes, f) : (f) => f();
    return await scoped(() => withAttrs(exec));
  } catch (err) {
    if (outcome) { if (outcome.ok) return outcome.value; throw outcome.err; }        // fn finished; the SDK failed afterwards
    if (started) throw err;
    warnOnce(`could not start observation "${name}": ${err?.message}`);              // SDK failed before fn ran
    return fn(NOOP_HANDLE);
  }
}

/** Test support: the processors passed to initObservability and a reset. */
export const __testing = { provider: () => provider, processors: () => processors, reset: async () => { await shutdownObservability(1000); provider = null; enabled = false; warned = false; processors = []; } };
