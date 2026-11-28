// Service booking dates arrive from the API as ISO timestamps: the backend's
// Postgres DATE columns are returned as server-local-midnight moments
// (IST midnight = 18:30Z the day before), so slicing the UTC date string is
// one day behind the booked calendar date. Normalize to the booked IST
// calendar date before displaying or comparing.

// 'YYYY-MM-DD' key for the booked IST calendar date. Passes plain date
// strings through unchanged; returns '' for empty/invalid input.
export function istDateKey(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); // YYYY-MM-DD
}

// e.g. 'Thu, 8 Oct' — with the year appended when the booking is not in the
// current year, so a far-future appointment is never ambiguous.
export function fmtServiceDate(iso) {
  const key = istDateKey(iso);
  if (!key) return '';
  const date = new Date(`${key}T00:00:00`);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}
