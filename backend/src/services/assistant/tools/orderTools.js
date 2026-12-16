// get_my_orders — the SIGNED-IN customer's own orders (read-only).
//
// Identity rule: the customer id comes ONLY from deps.userId, which the HTTP
// route copies from the verified login (req.user.sub). The model's arguments
// never contain, and are never allowed to contain, a user id. Every query is
// scoped `where customer_id = $userId`, so another user's order can't be
// returned even if the model guesses an order reference.
import { pool as defaultPool } from '../../../db.js';
import { CUSTOMER_CANCELLABLE } from '../../../orders/lifecycle.js';
import { ToolError } from './productTools.js';

export const MAX_ORDERS = 5;
const UUID = /^[0-9a-f-]{36}$/i;
const REF = /^[0-9a-f]{4,12}$/i;

const STATUS_TEXT = {
  pending: 'Order placed',
  accepted: 'Confirmed by the nursery',
  preparing: 'Packing in progress',
  ready: 'Packed and ready',
  out_for_delivery: 'Out for delivery',
  completed: 'Delivered',
  cancelled: 'Cancelled',
  declined: 'Declined by the nursery',
};

export function validateOrderArgs(raw) {
  const a = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  if (a.order_ref == null || a.order_ref === '') return {};
  const ref = String(a.order_ref).trim().replace(/^#/, '');
  if (!REF.test(ref)) {
    throw new ToolError('order_ref must be the first 4-12 characters of the order number (letters a-f and digits), e.g. "A1B2C3D4".', { kind: 'invalid_arguments' });
  }
  return { order_ref: ref.toLowerCase() };
}

const iso = (d) => (d instanceof Date ? d.toISOString() : d);

export async function getMyOrders(args, { pool = defaultPool, userId } = {}) {
  if (typeof userId !== 'string' || !UUID.test(userId)) {
    return { signedIn: false, note: 'The customer is not signed in, so their orders cannot be looked up. Ask them to log in and try again.' };
  }
  const f = validateOrderArgs(args);
  const params = [userId];
  let refClause = '';
  if (f.order_ref) { params.push(`${f.order_ref}%`); refClause = 'and o.id::text like $2'; }

  let rows;
  try {
    ({ rows } = await pool.query(
      `select o.id, o.status, o.delivery_type, o.delivery_slot, o.total_amount, o.payment_method,
              o.payment_status, o.created_at, o.updated_at, v.business_name as vendor_name,
              coalesce((select json_agg(json_build_object('name', oi.plant_name_snapshot,
                        'quantity', oi.quantity, 'unitPriceInr', oi.unit_price) order by oi.id)
                          from order_items oi where oi.order_id = o.id), '[]'::json) as items
         from orders o join vendors v on v.id = o.vendor_id
        where o.customer_id = $1 ${refClause}
        order by o.created_at desc, o.id desc
        limit ${MAX_ORDERS}`,
      params,
    ));
  } catch (err) {
    throw new ToolError(`Order lookup failed (${err.code || 'database error'}).`, { kind: 'database_error' });
  }

  return {
    signedIn: true,
    found: rows.length > 0,
    orders: rows.map((r) => ({
      orderRef: String(r.id).slice(0, 8).toUpperCase(),
      status: STATUS_TEXT[r.status] || r.status,
      customerCanCancelInApp: CUSTOMER_CANCELLABLE.includes(r.status),
      nursery: r.vendor_name,
      items: r.items,
      totalInr: Number(r.total_amount),
      paymentMethod: r.payment_method,
      paymentStatus: r.payment_status,
      deliveryType: r.delivery_type,
      deliverySlot: r.delivery_slot,
      placedAt: iso(r.created_at),
      lastUpdatedAt: iso(r.updated_at),
    })),
    note: rows.length ? undefined : (f.order_ref ? 'No order with that reference was found on this account.' : 'This account has no orders yet.'),
  };
}
