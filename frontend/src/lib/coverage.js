// =====================================================================
// Service coverage — does this society fall inside an area we serve?
//
// ONE predicate, shared by every surface that decides whether to show the
// waitlist. It mirrors what the booking endpoint enforces server-side
// (`service_areas.area_label`), so the UI never promises coverage the
// server would reject with a 409.
//
// A served area is matched against the society NAME because that is all
// we have: societies are free text ("ATS Village, Sector 93A") and the
// label is the sector a vendor travels to ("Sector 93"). Longest label
// first so a specific area wins over a broader one that happens to be its
// prefix.
// =====================================================================

export function matchedArea(societyName, areaLabels) {
  const name = String(societyName || '').toLowerCase();
  if (!name || !Array.isArray(areaLabels)) return null;
  const labels = areaLabels
    .filter(Boolean)
    .map((l) => String(l))
    .sort((a, b) => b.length - a.length);
  return labels.find((label) => name.includes(label.toLowerCase())) || null;
}

export function isSocietyCovered(societyName, areaLabels) {
  return matchedArea(societyName, areaLabels) != null;
}

// "Sector 49, Sector 50 and Sector 51" — for an honest "we serve X today" line.
export function describeAreas(areaLabels, max = 4) {
  const labels = (Array.isArray(areaLabels) ? areaLabels : []).filter(Boolean).map(String);
  const shown = labels.slice(0, max);
  if (shown.length === 0) return '';
  if (shown.length === 1) return shown[0];
  return `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
}
