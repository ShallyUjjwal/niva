// =====================================================================
// Plant listing lifecycle — archive instead of delete.
//
// A listing is removed from the marketplace by stamping `archived_at`, never
// by DELETE:
//   • reviews, cart rows, wishlists and plant_images cascade on delete, so a
//     delete silently destroys them (and the historical order thumbnail,
//     which is read through plant_images);
//   • order_items.plant_id would be nulled, losing the link between history
//     and the listing that produced it.
//
// Archiving keeps every row and every foreign key. Visibility is decided by
// `archived_at is null` on the customer-facing read paths listed in
// ARCHIVED_FILTER_NOTES below; stock, price and vendor attribution are
// untouched, so a restore returns the listing exactly as it was.
// =====================================================================
import { OPEN_ORDER_STATUSES } from '../orders/lifecycle.js';

/**
 * Every customer-facing read path that must exclude archived listings. Kept
 * as documentation next to the predicate so a new query can be checked
 * against the inventory rather than rediscovered in production:
 *
 *   plants.routes.js      catalog count/page, PDP (410), slug lookup
 *   vendors.routes.js     storefront listing, dashboard availability bands
 *   categories.routes.js  per-category inventory counts
 *   account.routes.js     cart read, cart add, wishlist read, wishlist add
 *   orders.routes.js      quote, checkout stock lock
 *   schema.sql            vendors_for_plant_name() (replaced in migration 0011)
 *
 * Management views (admin `/plants`, vendor `/my-plants`, `/api/plants/mine`)
 * deliberately INCLUDE archived rows and expose `archivedAt` instead.
 */
export const ARCHIVED_FILTER_NOTES = 'archived_at is null';

/** SQL predicate for a `plants p` alias. */
export const PLANT_ACTIVE_SQL = 'p.archived_at is null';

/** Whitelisted, JSON-safe snapshot of a listing (also used by the audit trail). */
export function plantSnapshot(p) {
  if (!p) return null;
  return {
    name: p.name,
    price: Number(p.price),
    quantity: p.quantity,
    availability: p.availability,
    categoryId: p.category_id ?? null,
  };
}

/**
 * Orders that still need this listing fulfilled. Derived from the real
 * transition map, so "open" always means "can still move".
 * Returns opaque ids/statuses only — no customer information.
 */
export async function findOpenOrders(client, plantId) {
  const { rows } = await client.query(
    `select o.id, o.status, o.created_at
       from order_items oi
       join orders o on o.id = oi.order_id
      where oi.plant_id = $1
        and o.status = any($2::order_status[])
      order by o.created_at, o.id`,
    [plantId, OPEN_ORDER_STATUSES],
  );
  return rows.map((r) => ({ id: r.id, status: r.status, createdAt: r.created_at }));
}

/**
 * Counts of things still pointing at the listing. Informational only: an
 * archive never deletes or rewrites any of them, so a restore is lossless.
 */
export async function loadArchiveImpact(client, plantId) {
  const { rows } = await client.query(
    `select
       (select count(*)::int from cart_items  where plant_id = $1) as "cartItems",
       (select count(*)::int from wishlists   where plant_id = $1) as "wishlistItems",
       (select count(*)::int from reviews     where plant_id = $1) as "reviews",
       (select count(*)::int from order_items where plant_id = $1) as "orderItems",
       (select count(*)::int from plant_images where plant_id = $1) as "images"`,
    [plantId],
  );
  return rows[0];
}

/**
 * Free-text reason, made safe for a durable audit row: whitespace collapsed,
 * length-capped, and email addresses / long digit runs redacted so an operator
 * typing "call 98765 43210 about jane@example.com" cannot turn the audit trail
 * into a PII store. The unredacted text lives on the listing for ops.
 */
export function safeReason(reason, maxLength = 280) {
  if (typeof reason !== 'string') return null;
  const collapsed = reason.replace(/\s+/g, ' ').trim().slice(0, maxLength);
  if (!collapsed) return null;
  return collapsed
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/\+?\d[\d\s-]{6,}\d/g, '[number]');
}
