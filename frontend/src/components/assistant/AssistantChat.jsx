import React, { useEffect, useRef, useState } from 'react';
import { Sprout, X, Send, LifeBuoy } from 'lucide-react';
import { askAssistant } from '../../lib/api';
import { safeProductLinks } from './productLinks';
import { buildHistory } from './history';
import { buildSupportMailto, splitSupportEmail, SUPPORT_LABEL, SUPPORT_EMAIL } from './support';

// =============================================================================
// NIVA plant assistant — floating chat button + panel.
//
// Talks to POST /api/assistant/chat (guests allowed). The assistant answers
// gardening questions from the knowledge base and reads live price/stock from
// the marketplace; this component only displays text, it never renders HTML.
// Conversation lives in component state only (nothing is stored in the browser).
// =============================================================================
const MAX_CHARS = 1000;
const MAX_HISTORY = 10;
const SUGGESTIONS = [
  'How often should I water a snake plant?',
  'Is a money plant available?',
  'Which soil suits a snake plant?',
];

function friendlyError(err) {
  if (err?.status === 429) return 'You are sending messages quickly. Please wait a few minutes and try again.';
  if (err?.details?.error === 'AI_NOT_CONFIGURED') return 'The plant assistant is not available yet.';
  return err?.details?.message || 'Something went wrong. Please try again.';
}

export default function AssistantChat() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]); // {role: 'user'|'assistant', content, error?}
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [showSupport, setShowSupport] = useState(false); // clicking the support line reveals the address
  const [copied, setCopied] = useState(false);
  const [context, setContext] = useState(null); // plants of the last verified answer (a hint for "it"/"that plant")
  const listRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy, open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  // Human handoff: opens the user's own mail app with the recent chat prefilled.
  // Nothing is sent by NIVA; the user reviews and sends the email themselves.
  // Opens the customer's own mail app with a template and their (masked) questions; the assistant's replies are not copied.
  const supportHref = buildSupportMailto(messages, context);
  const supportLinkStyle = { color: 'var(--color-forest)', fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 2 };
  const renderContent = (text) => splitSupportEmail(text).map((p, k) => (p.email
    ? <a key={k} href={supportHref} className="niva-assistant-support" aria-label="Email NIVA customer support" style={supportLinkStyle}>{p.email}</a>
    : <React.Fragment key={k}>{p.text}</React.Fragment>));

  async function send(text) {
    const message = text.trim();
    if (!message || busy) return;
    // Only real exchanges go back as history (errors, unverified fallbacks and the greeting do not).
    const history = buildHistory(messages, MAX_HISTORY);
    setMessages((prev) => [...prev, { role: 'user', content: message }]);
    setInput('');
    setBusy(true);
    try {
      const { reply, links, unverified, context: nextContext } = await askAssistant(message, history, context);
      if (nextContext) setContext(nextContext);
      setMessages((prev) => [...prev, { role: 'assistant', content: reply, links: safeProductLinks(links), ...(unverified ? { unverified: true } : {}) }]);
    } catch (err) {
      setMessages((prev) => [...prev, { role: 'assistant', content: friendlyError(err), error: true }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <style>{`
        .niva-assistant-fab { bottom: 24px; }
        .niva-assistant-panel { bottom: 90px; }
        @media (max-width: 768px) {
          .niva-assistant-fab { bottom: 84px; right: 14px !important; }
          .niva-assistant-panel { bottom: 148px; right: 10px !important; left: 10px !important; width: auto !important; max-height: calc(100vh - 200px) !important; }
        }
        .niva-assistant-input:focus-visible, .niva-assistant-fab:focus-visible, .niva-assistant-chip:focus-visible,
        .niva-assistant-send:focus-visible, .niva-assistant-close:focus-visible, .niva-assistant-support:focus-visible {
          outline: 2px solid var(--color-forest); outline-offset: 2px;
        }
        @keyframes niva-assistant-dot { 0%, 80%, 100% { opacity: .25 } 40% { opacity: 1 } }
        @media (prefers-reduced-motion: reduce) { .niva-assistant-dot { animation: none !important; opacity: .6 !important; } }
      `}</style>

      {open && (
        <section
          role="dialog"
          aria-label="NIVA plant assistant"
          className="niva-assistant-panel"
          style={{
            position: 'fixed', right: 24, width: 380, maxHeight: 'min(600px, calc(100vh - 130px))',
            display: 'flex', flexDirection: 'column', zIndex: 1200,
            background: 'var(--bg-surface)', border: '1px solid var(--color-border-forest)',
            borderRadius: 'var(--radius-md)', boxShadow: 'var(--shadow-xl)', overflow: 'hidden',
          }}
        >
          <header style={{
            display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px',
            background: 'var(--color-forest)', color: '#fff',
          }}>
            <Sprout size={20} aria-hidden="true" />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>Plant assistant</div>
              <div style={{ fontSize: '0.72rem', opacity: 0.8 }}>Care tips, live price &amp; stock</div>
            </div>
            <a
              href={supportHref} className="niva-assistant-support" aria-label="Contact NIVA customer support by email" title="Opens your email app"
              style={{ color: '#fff', display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.72rem', textDecoration: 'none', padding: '4px 8px', border: '1px solid rgba(255,255,255,.5)', borderRadius: 999 }}
            >
              <LifeBuoy size={13} aria-hidden="true" /> Support
            </a>
            <button
              type="button" className="niva-assistant-close" aria-label="Close assistant"
              onClick={() => setOpen(false)}
              style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', padding: 6, display: 'flex' }}
            >
              <X size={18} />
            </button>
          </header>

          <div
            ref={listRef} role="log" aria-live="polite" aria-label="Conversation"
            style={{ flex: 1, overflowY: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 10, background: 'var(--bg-surface-subtle)', minHeight: 220 }}
          >
            {messages.length === 0 && (
              <div>
                <p style={{ margin: '0 0 10px', fontSize: '0.88rem', color: 'var(--color-charcoal-muted)', lineHeight: 1.5 }}>
                  Hi! Ask me how to care for a plant, or whether we have one in stock.
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s} type="button" className="niva-assistant-chip" onClick={() => send(s)}
                      style={{
                        textAlign: 'left', padding: '9px 12px', fontSize: '0.84rem', cursor: 'pointer',
                        background: 'var(--bg-surface)', color: 'var(--color-forest)',
                        border: '1px solid var(--color-border-forest)', borderRadius: 'var(--radius-sm)',
                      }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m, i) => (
              <div
                key={i}
                style={{
                  alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '86%',
                  padding: '9px 12px', fontSize: '0.88rem', lineHeight: 1.55, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                  borderRadius: 'var(--radius-sm)',
                  background: m.role === 'user' ? 'var(--color-forest)' : m.error ? 'var(--color-warning-pale)' : 'var(--bg-surface)',
                  color: m.role === 'user' ? '#fff' : 'var(--color-charcoal)',
                  border: m.role === 'user' ? 'none' : `1px solid ${m.error ? 'var(--color-warning)' : 'var(--color-border)'}`,
                }}
              >
                {m.role === 'assistant' && !m.error ? renderContent(m.content) : m.content}
                {m.links?.length > 0 && (
                  <div style={{ whiteSpace: 'normal', marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {m.links.map((l) => (
                      <a
                        key={l.url} href={l.url}
                        onClick={() => { if (window.matchMedia('(max-width: 640px)').matches) setOpen(false); }}
                        style={{ color: 'var(--color-forest)', fontWeight: 600, fontSize: '0.84rem', textDecoration: 'underline' }}
                      >
                        {l.label}{m.links.length > 1 && l.nursery ? ` · ${l.nursery}` : ''}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {busy && (
              <div aria-label="Assistant is typing" style={{ alignSelf: 'flex-start', display: 'flex', gap: 4, padding: '10px 12px', background: 'var(--bg-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)' }}>
                {[0, 1, 2].map((d) => (
                  <span key={d} className="niva-assistant-dot" style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--color-forest)', animation: `niva-assistant-dot 1.2s ${d * 0.2}s infinite` }} />
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => { e.preventDefault(); send(input); }}
            style={{ display: 'flex', gap: 8, padding: 10, borderTop: '1px solid var(--color-border)', background: 'var(--bg-surface)' }}
          >
            <input
              ref={inputRef} className="niva-assistant-input" value={input} maxLength={MAX_CHARS}
              onChange={(e) => setInput(e.target.value)} disabled={busy}
              placeholder="Ask about a plant…" aria-label="Your question"
              style={{ flex: 1, minWidth: 0, padding: '9px 12px', fontSize: '0.9rem', border: '1px solid var(--color-border-forest)', borderRadius: 'var(--radius-sm)', background: 'var(--bg-surface)', color: 'var(--color-charcoal)' }}
            />
            <button
              type="submit" className="niva-assistant-send" aria-label="Send message" disabled={busy || !input.trim()}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 14px', border: 'none',
                borderRadius: 'var(--radius-sm)', background: 'var(--color-forest)', color: '#fff',
                cursor: busy || !input.trim() ? 'not-allowed' : 'pointer', opacity: busy || !input.trim() ? 0.5 : 1,
              }}
            >
              <Send size={16} />
            </button>
          </form>
          <div style={{ padding: '2px 12px 6px', fontSize: '0.78rem', background: 'var(--bg-surface)', color: 'var(--color-charcoal)' }}>
            <button
              type="button" className="niva-assistant-support" aria-expanded={showSupport} aria-controls="niva-support-details"
              onClick={() => setShowSupport((v) => !v)}
              style={{ ...supportLinkStyle, background: 'none', border: 'none', padding: 0, font: 'inherit', fontWeight: 600, cursor: 'pointer', textAlign: 'left' }}
            >
              {SUPPORT_LABEL}
            </button>
            {showSupport && (
              <div id="niva-support-details" style={{ marginTop: 6, padding: '8px 10px', border: '1px solid var(--color-border-forest)', borderRadius: 'var(--radius-sm)', background: 'var(--bg-surface-subtle)' }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--color-charcoal-muted)' }}>Email our customer support team at:</div>
                <div style={{ fontWeight: 700, fontSize: '0.92rem', userSelect: 'all', wordBreak: 'break-all' }}>{SUPPORT_EMAIL}</div>
                <div style={{ display: 'flex', gap: 12, marginTop: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button" className="niva-assistant-support"
                    onClick={async () => {
                      try { await navigator.clipboard.writeText(SUPPORT_EMAIL); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); }
                    }}
                    style={{ ...supportLinkStyle, background: 'none', border: 'none', padding: 0, font: 'inherit', fontWeight: 600, cursor: 'pointer' }}
                  >
                    Copy email address
                  </button>
                  <a href={supportHref} className="niva-assistant-support" aria-label="Open an email to NIVA customer support in your email app" style={supportLinkStyle}>
                    Open in email app
                  </a>
                  <span role="status" aria-live="polite" style={{ fontSize: '0.72rem', color: 'var(--color-forest)' }}>{copied ? 'Copied' : ''}</span>
                </div>
              </div>
            )}
          </div>
          <p style={{ margin: 0, padding: '0 12px 10px', fontSize: '0.68rem', color: 'var(--color-charcoal-light)', background: 'var(--bg-surface)' }}>
            AI can make mistakes. Prices and stock come from live listings.
          </p>
        </section>
      )}

      <button
        type="button" className="niva-assistant-fab"
        aria-label={open ? 'Close plant assistant' : 'Open plant assistant'} aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        style={{
          position: 'fixed', right: 24, zIndex: 1200, width: 54, height: 54, borderRadius: '50%',
          display: 'flex', alignItems: 'center', justifyContent: 'center', border: 'none', cursor: 'pointer',
          background: 'var(--color-forest)', color: '#fff', boxShadow: 'var(--shadow-xl)',
        }}
      >
        {open ? <X size={22} /> : <Sprout size={24} />}
      </button>
    </>
  );
}
