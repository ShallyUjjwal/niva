import React from 'react';
import { useGarden } from '../../context/GardenContext';
import { CheckCircle, AlertCircle, Info, X } from 'lucide-react';

export default function Notification() {
  const { toasts, removeToast } = useGarden();

  // The live region stays mounted even when empty — assistive tech only
  // reliably announces insertions into a region that already exists.
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="false"
      style={{
        position: 'fixed',
        bottom: '30px',
        right: '24px',
        zIndex: 2000,
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        maxWidth: '380px',
        width: '100%',
        pointerEvents: 'none'
      }}
    >
      {toasts.map(toast => (
        <div
          key={toast.id}
          className="niva-toast-card"
          style={{
            background: 'var(--bg-surface)',
            color: 'var(--color-charcoal)',
            borderRadius: 'var(--radius-md)',
            padding: '14px 16px',
            boxShadow: 'var(--shadow-xl)',
            border: '1px solid var(--color-border)',
            borderLeft: `4px solid ${toast.type === 'error' ? 'var(--color-terracotta)' : 'var(--color-forest)'}`,
            display: 'flex',
            alignItems: 'flex-start',
            gap: '12px',
            pointerEvents: 'auto',
            animation: 'slideUp 220ms ease forwards',
          }}
        >
          <div style={{ marginTop: '2px' }}>
            {toast.type === 'error' ? (
              <AlertCircle size={18} color="var(--color-terracotta)" aria-hidden="true" />
            ) : toast.type === 'info' ? (
              <Info size={18} color="var(--color-forest)" aria-hidden="true" />
            ) : (
              <CheckCircle size={18} color="var(--color-forest)" aria-hidden="true" />
            )}
          </div>

          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: '700', fontSize: '0.88rem', color: 'var(--color-forest)' }}>
              {toast.title}
            </div>
            {toast.message && (
              <div style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)', marginTop: '2px' }}>
                {toast.message}
              </div>
            )}
            {toast.action && (
              <button
                onClick={() => {
                  if (toast.action.onClick) toast.action.onClick();
                  removeToast(toast.id);
                }}
                style={{
                  marginTop: '8px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '0.78rem',
                  fontWeight: '700',
                  color: 'var(--color-terracotta)',
                  textDecoration: 'underline',
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer'
                }}
              >
                {toast.action.label}
              </button>
            )}
          </div>            <button
              onClick={() => removeToast(toast.id)}
              aria-label="Dismiss notification"
              style={{ color: 'var(--color-charcoal-light)', padding: 0, marginTop: '2px' }}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        ))}

      {/* Slide-in animation, suppressed for reduced-motion users. */}
      <style>{`
        @media (prefers-reduced-motion: reduce) {
          .niva-toast-card { animation: none !important; }
        }
      `}</style>
    </div>
  );
}
