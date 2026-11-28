// Shared service-booking widgets used by BOTH the Services list (My Orders)
// and the booking tracking page — one implementation, no drift:
//   • BookingReviewForm — §9 star ratings + comment for a completed booking
//   • BookingReportView — §8 the vendor's completion report
import React, { useState, useEffect, useCallback } from 'react';
import { useGarden } from '../../context/GardenContext';
import * as vendorServicesApi from '../../lib/vendorServicesApi';
import { Star, FileText, ChevronDown, ChevronUp } from 'lucide-react';

// Module-scope (not re-created on every render) so React keeps the star
// buttons' identity while the customer is rating.
function Rate({ k, label, value, onPick }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
      <span style={{ fontSize: '0.8rem', color: 'var(--color-charcoal-muted)' }}>{label}</span>
      <span style={{ display: 'flex', gap: 3 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onPick(k, n)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 1 }}
            aria-label={`${label} ${n} stars`}
          >
            <Star size={16} fill={n <= value ? '#D4A373' : 'none'} color="#D4A373" />
          </button>
        ))}
      </span>
    </div>
  );
}

export function BookingReviewForm({ booking, onDone }) {
  const { showToast } = useGarden();
  const [ratings, setRatings] = useState({ overall: 5, quality: 5, professionalism: 5, punctuality: 5 });
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const pick = (k, n) => setRatings((r) => ({ ...r, [k]: n }));

  const submit = async () => {
    setBusy(true);
    try {
      await vendorServicesApi.reviewServiceBooking(booking.id, {
        overallRating: ratings.overall,
        qualityRating: ratings.quality,
        professionalismRating: ratings.professionalism,
        punctualityRating: ratings.punctuality,
        comment: comment.trim() || undefined,
      });
      // onDone() refreshes the booking with its new "reviewed" state.
      onDone();
    } catch (err) {
      showToast('Could not post review', err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ background: 'rgba(24,58,42,0.04)', borderRadius: 12, padding: '12px 14px', marginTop: 10 }}>
      <Rate k="overall" label="Overall rating" value={ratings.overall} onPick={pick} />
      <Rate k="quality" label="Service quality" value={ratings.quality} onPick={pick} />
      <Rate k="professionalism" label="Professionalism" value={ratings.professionalism} onPick={pick} />
      <Rate k="punctuality" label="Punctuality" value={ratings.punctuality} onPick={pick} />
      <textarea
        placeholder="How was the service? (optional)"
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        style={{
          width: '100%', minHeight: 60, marginTop: 8, padding: '9px 11px',
          borderRadius: 10, border: '1px solid var(--color-border)', fontSize: '0.82rem',
          boxSizing: 'border-box', resize: 'vertical',
        }}
      />
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button className="btn btn-secondary btn-sm" onClick={onDone}>Skip</button>
        <button className="btn btn-primary btn-sm" disabled={busy} onClick={submit}>
          {busy ? 'Posting…' : 'Post Review'}
        </button>
      </div>
    </div>
  );
}

export function BookingReportView({ booking, defaultOpen = false }) {
  const [report, setReport] = useState(null);
  const [open, setOpen] = useState(defaultOpen);

  const load = useCallback(async () => {
    try {
      const r = await vendorServicesApi.getServiceReport(booking.id);
      setReport(r);
    } catch {
      setReport(null);
    }
  }, [booking.id]);

  useEffect(() => { if (open && !report) load(); }, [open, report, load]);

  return (
    <div style={{ marginTop: 10 }}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="btn btn-secondary btn-sm"
        style={{ display: 'flex', alignItems: 'center', gap: 6 }}
      >
        <FileText size={13} /> {open ? 'Hide Report' : 'View Service Report'}
        {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
      </button>
      {open && (
        <div style={{
          background: 'rgba(45,106,79,0.06)', borderRadius: 12, padding: '12px 16px',
          marginTop: 8, fontSize: '0.82rem',
        }}>
          {!report ? (
            'Loading report…'
          ) : (
            <>
              <strong style={{ color: 'var(--color-forest)' }}>Plant Care Visit Complete 🌿</strong>
              {report.report.plantsTreated != null && (
                <div style={{ marginTop: 4 }}><strong>Plants treated:</strong> {report.report.plantsTreated}</div>
              )}
              {Array.isArray(report.report.workPerformed) && report.report.workPerformed.length > 0 && (
                <div style={{ marginTop: 4 }}>
                  <strong>Work completed:</strong>
                  <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                    {report.report.workPerformed.map((w, i) => <li key={i}>{w}</li>)}
                  </ul>
                </div>
              )}
              {report.report.recommendedFollowUp && (
                <div style={{ marginTop: 4 }}><strong>Recommended next visit:</strong> {report.report.recommendedFollowUp}</div>
              )}
              {report.extraCharges > 0 && (
                <div style={{ marginTop: 4 }}><strong>Additional charges:</strong> ₹{Number(report.extraCharges).toLocaleString('en-IN')}</div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
