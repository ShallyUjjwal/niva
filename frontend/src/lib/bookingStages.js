// =====================================================================
// Shared service-booking stage helpers — ONE source of truth for the
// My Orders → Services list and the booking tracking page. Every stage
// label maps onto a REAL booking_status value; nothing here is invented,
// and a stage is only marked reached from the booking's own history.
// =====================================================================

// The vendor-services lifecycle, in order (see NEXT_BOOKING_STATUS on the
// server). Terminal outcomes (rejected/cancelled/rescheduled) are handled
// separately — they are not rungs on this ladder.
export const BOOKING_LIFECYCLE = ['requested', 'accepted', 'scheduled', 'on_the_way', 'in_progress', 'completed'];

export const BOOKING_STATUS_LABEL = {
  requested: 'Requested',
  accepted: 'Accepted',
  scheduled: 'Scheduled',
  on_the_way: 'On the Way',
  in_progress: 'In Progress',
  completed: 'Completed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  rescheduled: 'Rescheduled',
};

export const BOOKING_STATUS_TONE = {
  requested: { bg: '#fff7e6', color: '#92610a' },
  accepted: { bg: '#e8f4fd', color: '#0b5d8c' },
  scheduled: { bg: '#e8f4fd', color: '#0b5d8c' },
  on_the_way: { bg: '#eef8e8', color: '#3a6b1f' },
  in_progress: { bg: '#eef8e8', color: '#3a6b1f' },
  completed: { bg: '#eef8e8', color: '#2d6a4f' },
  rejected: { bg: '#fdecea', color: '#b3261e' },
  cancelled: { bg: '#fdecea', color: '#b3261e' },
  rescheduled: { bg: '#fff7e6', color: '#92610a' },
};

export const BOOKING_TERMINAL = new Set(['rejected', 'cancelled']);

// Customer-facing wording for each real status, plus the stage description.
// 'requested' is deliberately NOT called confirmed — a submitted request is
// only a request until the vendor accepts it.
export const BOOKING_STAGE_COPY = {
  // doneSub is shown once the stage has been passed — "awaiting confirmation"
  // must not linger after the vendor has actually confirmed.
  requested: { label: 'Request submitted', sub: 'Awaiting vendor confirmation', doneSub: 'Received by the vendor' },
  accepted: { label: 'Booking confirmed', sub: 'The vendor accepted your request' },
  scheduled: { label: 'Appointment scheduled', sub: 'Locked in for your selected slot' },
  on_the_way: { label: 'Service provider on the way', sub: 'Heading to your address' },
  in_progress: { label: 'Service in progress', sub: 'Work started at your location' },
  completed: { label: 'Service completed', sub: 'The vendor finished this visit' },
  rejected: { label: 'Booking rejected', sub: 'The vendor could not take this booking' },
  cancelled: { label: 'Booking cancelled', sub: 'No further updates' },
  rescheduled: { label: 'Appointment rescheduled', sub: 'The vendor moved this visit to the new date and time shown above' },
};

// Timestamp for a stage, read from the persisted event history only.
const lastEventAt = (events, statuses) => {
  const matches = (events || []).filter((e) => statuses.includes(e.status));
  return matches.length ? matches[matches.length - 1].occurredAt : null;
};

const firstEventAt = (events, statuses) => {
  const matches = (events || []).filter((e) => statuses.includes(e.status));
  return matches.length ? matches[0].occurredAt : null;
};

// Vertical tracking timeline. `reached` comes from the booking's own history
// when it exists; for bookings created before events were recorded the server's
// strict one-way transition map makes the earlier rungs genuinely reached, so
// they are shown without a fabricated timestamp (at === null).
export function bookingTimeline(booking, events = []) {
  const status = booking?.status;
  const rank = BOOKING_LIFECYCLE.indexOf(status);
  const terminal = BOOKING_TERMINAL.has(status);
  const eventStatuses = new Set((events || []).map((e) => e.status));

  const rows = BOOKING_LIFECYCLE.map((s, idx) => {
    const reached = eventStatuses.has(s) || rank >= idx;
    // The current status is the furthest rung actually recorded.
    const isCurrent = !terminal && rank === idx;
    return {
      key: s,
      label: BOOKING_STAGE_COPY[s].label,
      sub: reached
        ? (isCurrent ? BOOKING_STAGE_COPY[s].sub : (BOOKING_STAGE_COPY[s].doneSub || BOOKING_STAGE_COPY[s].sub))
        : 'Pending',
      state: isCurrent ? 'current' : reached ? 'done' : 'upcoming',
      at: reached ? firstEventAt(events, [s]) || lastEventAt(events, [s]) : null,
    };
  });

  if (terminal || status === 'rescheduled') {
    return [
      // A rejected/cancelled booking will never reach the remaining rungs, so
      // they are omitted rather than shown as forever-pending. A rescheduled
      // booking is not a failure: it keeps the steps it really reached and ends
      // on the move, in the ordinary (not red) style.
      ...rows.filter((r) => r.state !== 'upcoming'),
      {
        key: status,
        label: BOOKING_STAGE_COPY[status].label,
        sub: BOOKING_STAGE_COPY[status].sub,
        state: status === 'rescheduled' ? 'current' : 'cancelled',
        at: lastEventAt(events, [status]),
      },
    ];
  }
  return rows;
}

export function formatBookingTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
    });
  } catch { return ''; }
}
