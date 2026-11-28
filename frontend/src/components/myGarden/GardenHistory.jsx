import React, { useCallback, useEffect, useState } from 'react';
import { assetUrl } from '../../lib/api';
import {
  AlertCircle,
  Calendar,
  Download,
  Image as ImageIcon,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  GARDEN_GENERATED_EVENT,
  deleteGardenGeneration,
  listGardenHistory,
} from '../../lib/gardenHistory';

// A page big enough to fill a desktop grid without a second request for the
// common case, small enough that a large account still paginates.
const PAGE_SIZE = 12;

const PREFERENCE_LABELS = {
  spaceType: 'Space',
  sunlight: 'Sunlight',
  size: 'Size',
  maintenance: 'Maintenance',
  style: 'Style',
  budget: 'Budget',
  density: 'Density',
};
const PREFERENCE_ORDER = ['spaceType', 'style', 'sunlight', 'size', 'maintenance', 'budget', 'density'];

function humanize(value) {
  if (typeof value !== 'string' || !value) return '';
  return value.charAt(0).toUpperCase() + value.slice(1).replace(/-/g, ' ');
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function preferenceChips(preferences) {
  if (!preferences || typeof preferences !== 'object') return [];
  return PREFERENCE_ORDER
    .filter((key) => typeof preferences[key] === 'string' && preferences[key])
    .map((key) => ({ key, label: PREFERENCE_LABELS[key], value: humanize(preferences[key]) }));
}

const chipStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  padding: '3px 9px',
  borderRadius: 'var(--radius-full, 999px)',
  background: 'var(--color-forest-pale, #e8f0e9)',
  color: 'var(--color-forest)',
  fontSize: '0.7rem',
  fontWeight: 700,
  whiteSpace: 'nowrap',
};

export default function GardenHistory() {
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, hasMore: false });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [viewer, setViewer] = useState(null);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const page = await listGardenHistory({ limit: PAGE_SIZE, offset: 0 });
      setItems(page.items);
      setPagination(page.pagination);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Fetch on mount: a page refresh (or a fresh login) always reads the
  // server-side history, never a cached list.
  useEffect(() => { load(); }, [load]);

  // A design generated in the builder is saved server-side; refetch so it
  // appears here immediately instead of after a manual refresh.
  useEffect(() => {
    const onGenerated = () => {
      setNotice('Your new design was saved to this history.');
      load({ silent: true });
    };
    window.addEventListener(GARDEN_GENERATED_EVENT, onGenerated);
    return () => window.removeEventListener(GARDEN_GENERATED_EVENT, onGenerated);
  }, [load]);

  // Close the viewer with Escape and keep the page behind it from scrolling.
  useEffect(() => {
    if (!viewer) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setViewer(null); };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [viewer]);

  const loadMore = async () => {
    setLoadingMore(true);
    setError(null);
    try {
      const page = await listGardenHistory({ limit: PAGE_SIZE, offset: items.length });
      setItems((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        return [...prev, ...page.items.filter((item) => !seen.has(item.id))];
      });
      setPagination(page.pagination);
    } catch (err) {
      setError(err);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleDelete = async (id) => {
    setDeletingId(id);
    setError(null);
    try {
      await deleteGardenGeneration(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      setPagination((prev) => ({
        ...prev,
        total: Math.max(0, (prev.total || 1) - 1),
        hasMore: prev.hasMore && prev.total - 1 > items.length - 1,
      }));
      setViewer((current) => (current?.id === id ? null : current));
      setConfirmId(null);
      setNotice('That design was deleted from your history.');
    } catch (err) {
      setError(err);
    } finally {
      setDeletingId(null);
    }
  };

  const header = (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '16px', flexWrap: 'wrap', marginBottom: '20px' }}>
      <div>
        <span className="badge badge-forest" style={{ marginBottom: '6px' }}>Saved to your account</span>
        <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.7rem', color: 'var(--color-forest)', lineHeight: 1.2 }}>
          AI Design History
        </h2>
        <p style={{ fontSize: '0.86rem', color: 'var(--color-charcoal-muted)', marginTop: '4px' }}>
          Every garden the AI has designed for you — reopen a design any time, or remove the ones you no longer need.
        </p>
      </div>

      <button
        type="button"
        onClick={() => load({ silent: true })}
        className="btn btn-outline btn-sm"
        disabled={refreshing || loading}
        style={{ borderColor: 'var(--color-forest)', color: 'var(--color-forest)', opacity: refreshing || loading ? 0.6 : 1 }}
      >
        <RefreshCw size={14} /> {refreshing ? 'Refreshing…' : 'Refresh'}
      </button>
    </div>
  );

  if (loading) {
    return (
      <div>
        {header}
        <div
          className="card-base"
          style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--color-charcoal-muted)' }}
          aria-live="polite"
        >
          <Sparkles size={26} color="var(--color-forest)" style={{ marginBottom: '10px' }} />
          <div style={{ fontWeight: 700, color: 'var(--color-forest)' }}>Loading your saved designs…</div>
          <div style={{ fontSize: '0.82rem', marginTop: '4px' }}>This is your private history — only you can see it.</div>
        </div>
      </div>
    );
  }

  return (
    <div>
      {header}

      {notice && (
        <div
          role="status"
          style={{
            background: 'var(--color-forest-pale, #e8f0e9)',
            color: 'var(--color-forest)',
            border: '1px solid rgba(24, 58, 42, 0.15)',
            borderRadius: 'var(--radius-md)',
            padding: '10px 14px',
            marginBottom: '16px',
            fontSize: '0.82rem',
            fontWeight: 600,
            display: 'flex',
            justifyContent: 'space-between',
            gap: '10px',
            alignItems: 'center',
          }}
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss message"
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'inherit', display: 'flex' }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          style={{
            background: 'var(--color-terracotta-pale, #fdf1ea)',
            color: 'var(--color-terracotta)',
            border: '1px solid rgba(155, 94, 60, 0.3)',
            borderRadius: 'var(--radius-md)',
            padding: '12px 16px',
            marginBottom: '16px',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            flexWrap: 'wrap',
            fontSize: '0.84rem',
            fontWeight: 600,
          }}
        >
          <AlertCircle size={18} />
          <span style={{ flex: 1, minWidth: '180px' }}>
            {error.status === 401
              ? 'Please log in again to see your saved designs.'
              : error.message || 'We could not load your design history.'}
          </span>
          <button type="button" onClick={() => load({ silent: true })} className="btn btn-sm btn-outline" style={{ borderColor: 'var(--color-terracotta)', color: 'var(--color-terracotta)' }}>
            Try again
          </button>
        </div>
      )}

      {!error && items.length === 0 && (
        <div className="card-base" style={{ padding: '56px 24px', textAlign: 'center' }}>
          <div style={{
            width: '56px', height: '56px', borderRadius: '50%', margin: '0 auto 14px auto',
            background: 'var(--color-forest-pale, #e8f0e9)', display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <ImageIcon size={24} color="var(--color-forest)" />
          </div>
          <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: '1.3rem', color: 'var(--color-forest)' }}>
            No saved designs yet
          </h3>
          <p style={{ fontSize: '0.86rem', color: 'var(--color-charcoal-muted)', marginTop: '6px', maxWidth: '380px', marginLeft: 'auto', marginRight: 'auto' }}>
            Design a garden in the AI Garden Builder and it will be saved here automatically — ready to revisit whenever you like.
          </p>
        </div>
      )}

      {items.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))', gap: '20px' }}>
          {items.map((generation) => {
            const chips = preferenceChips(generation.preferences).slice(0, 4);
            const isConfirming = confirmId === generation.id;
            const isDeleting = deletingId === generation.id;
            return (
              <div key={generation.id} className="card-base" style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                <button
                  type="button"
                  onClick={() => setViewer(generation)}
                  aria-label={`Open garden design from ${formatDate(generation.createdAt)}`}
                  style={{ display: 'block', width: '100%', padding: 0, border: 'none', background: 'var(--bg-surface-subtle, #f3f5f2)', cursor: 'zoom-in', position: 'relative' }}
                >
                  <img
                    src={assetUrl(generation.imageUrl || generation.generatedImageUrl)}
                    alt={`AI garden design from ${formatDate(generation.createdAt)}`}
                    loading="lazy"
                    style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', display: 'block' }}
                  />
                </button>

                <div style={{ padding: '14px 16px 16px 16px', display: 'flex', flexDirection: 'column', gap: '10px', flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', color: 'var(--color-charcoal-muted)' }}>
                    <Calendar size={13} />
                    <span>{formatDate(generation.createdAt)}</span>
                  </div>

                  {chips.length > 0 && (
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      {chips.map((chip) => (
                        <span key={chip.key} style={chipStyle} title={chip.label}>
                          {chip.value}
                        </span>
                      ))}
                    </div>
                  )}

                  <div style={{ fontSize: '0.7rem', color: 'var(--color-charcoal-muted)', marginTop: 'auto' }}>
                    {[generation.provider, generation.model].filter(Boolean).join(' · ') || 'AI garden design'}
                  </div>

                  <div style={{ display: 'flex', gap: '8px', paddingTop: '8px', borderTop: '1px solid var(--color-border)' }}>
                    <button type="button" onClick={() => setViewer(generation)} className="btn btn-secondary btn-sm" style={{ flex: 1, fontSize: '0.76rem' }}>
                      View
                    </button>

                    {isConfirming ? (
                      <div style={{ display: 'flex', gap: '6px', flex: 1 }}>
                        <button
                          type="button"
                          onClick={() => handleDelete(generation.id)}
                          disabled={isDeleting}
                          className="btn btn-terracotta btn-sm"
                          style={{ flex: 1, fontSize: '0.74rem' }}
                        >
                          {isDeleting ? 'Deleting…' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmId(null)}
                          disabled={isDeleting}
                          className="btn btn-outline btn-sm"
                          style={{ fontSize: '0.74rem' }}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => { setNotice(null); setConfirmId(generation.id); }}
                        className="btn btn-outline btn-sm"
                        style={{ color: 'var(--color-terracotta)', borderColor: 'rgba(155, 94, 60, 0.4)', fontSize: '0.76rem' }}
                        aria-label="Delete this design"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {pagination.hasMore && (
        <div style={{ textAlign: 'center', marginTop: '24px' }}>
          <button
            type="button"
            onClick={loadMore}
            disabled={loadingMore}
            className="btn btn-outline btn-sm"
            style={{ borderColor: 'var(--color-forest)', color: 'var(--color-forest)' }}
          >
            {loadingMore ? 'Loading…' : `Load more designs (${Math.max(0, pagination.total - items.length)} left)`}
          </button>
        </div>
      )}

      {viewer && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Garden design preview"
          onClick={(e) => { if (e.target === e.currentTarget) setViewer(null); }}
          style={{
            position: 'fixed', inset: 0, zIndex: 1000,
            background: 'rgba(16, 32, 24, 0.72)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '20px',
          }}
        >
          <div
            style={{
              background: 'var(--bg-surface, #fff)',
              borderRadius: 'var(--radius-xl, 20px)',
              maxWidth: '980px',
              width: '100%',
              maxHeight: '92vh',
              overflow: 'auto',
              boxShadow: 'var(--shadow-lg, 0 24px 60px rgba(0,0,0,0.3))',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', padding: '16px 20px', borderBottom: '1px solid var(--color-border)' }}>
              <div>
                <div style={{ fontFamily: 'var(--font-serif)', fontSize: '1.15rem', color: 'var(--color-forest)' }}>
                  Your garden design
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--color-charcoal-muted)' }}>
                  {formatDate(viewer.createdAt)}
                  {[viewer.provider, viewer.model].filter(Boolean).length > 0 && ` · ${[viewer.provider, viewer.model].filter(Boolean).join(' · ')}`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewer(null)}
                aria-label="Close preview"
                style={{ background: 'var(--bg-surface-subtle, #f3f5f2)', border: 'none', borderRadius: '50%', width: '36px', height: '36px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-forest)' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ background: 'var(--bg-surface-subtle, #f3f5f2)', padding: '12px' }}>
              <img
                src={assetUrl(viewer.imageUrl || viewer.generatedImageUrl)}
                alt={`Full-size AI garden design from ${formatDate(viewer.createdAt)}`}
                style={{ display: 'block', width: '100%', maxHeight: '62vh', objectFit: 'contain', borderRadius: 'var(--radius-md, 12px)', background: '#fff' }}
              />
            </div>

            <div style={{ padding: '16px 20px 20px 20px', display: 'flex', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', flex: 1 }}>
                {preferenceChips(viewer.preferences).map((chip) => (
                  <span key={chip.key} style={chipStyle}>{chip.label}: {chip.value}</span>
                ))}
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <a
                  href={assetUrl(viewer.imageUrl || viewer.generatedImageUrl)}
                  download
                  className="btn btn-secondary btn-sm"
                  style={{ textDecoration: 'none' }}
                >
                  <Download size={14} /> Download
                </a>

                {confirmId === viewer.id ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleDelete(viewer.id)}
                      disabled={deletingId === viewer.id}
                      className="btn btn-terracotta btn-sm"
                    >
                      {deletingId === viewer.id ? 'Deleting…' : 'Confirm delete'}
                    </button>
                    <button type="button" onClick={() => setConfirmId(null)} className="btn btn-outline btn-sm">
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => { setNotice(null); setConfirmId(viewer.id); }}
                    className="btn btn-outline btn-sm"
                    style={{ color: 'var(--color-terracotta)', borderColor: 'rgba(155, 94, 60, 0.4)' }}
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
