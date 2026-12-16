// Only in-app plant links are ever rendered: "#/plants/<uuid>" — the app's own
// plant-detail route. Anything else the server might send (or a tampered
// response) is dropped, so a chat answer can never make a link to another site.
const SAFE = /^#\/plants\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function safeProductLinks(links) {
  if (!Array.isArray(links)) return [];
  return links
    .filter((l) => l && typeof l.url === 'string' && SAFE.test(l.url) && typeof l.label === 'string')
    .slice(0, 6)
    .map((l) => ({ url: l.url, label: l.label.slice(0, 120), ...(typeof l.nursery === 'string' && l.nursery ? { nursery: l.nursery.slice(0, 80) } : {}) }));
}
