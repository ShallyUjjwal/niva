// =====================================================================
//  NIVA — expected database shape (used by `runner.mjs verify`)
// =====================================================================
//  This is the checklist a database must satisfy AFTER every migration in
//  ./registry.mjs has been applied. It is intentionally explicit: a fresh
//  PostgreSQL instance must end up with these tables, enums, columns,
//  indexes, foreign keys, functions and catalog categories, and an existing
//  database must not be adopted (baselined) until it matches.
//
//  Keep this list in sync with schema.sql + the migrate-* scripts. It is a
//  read-only assertion set — nothing here alters a database.
// =====================================================================

export const REQUIRED_EXTENSIONS = ['pgcrypto', 'pg_trgm'];

// Used for exact geo distance when the host provides it; vanilla Postgres
// falls back to haversine in SQL, so a missing PostGIS is a warning only.
export const OPTIONAL_EXTENSIONS = ['postgis'];

export const REQUIRED_ENUMS = {
  user_role: ['customer', 'vendor', 'admin'],
  verification_status: ['pending', 'approved', 'rejected', 'suspended'],
  availability_status: ['in_stock', 'low_stock', 'out_of_stock'],
  enquiry_status: ['new', 'seen', 'responded', 'closed'],
  contact_method: ['app_message', 'call', 'whatsapp'],
  order_status: ['pending', 'accepted', 'preparing', 'ready', 'out_for_delivery', 'completed', 'cancelled', 'declined'],
  delivery_type: ['pickup', 'delivery'],
  payment_status: ['pending', 'paid', 'failed', 'refunded', 'test'],
  booking_status: ['requested', 'accepted', 'scheduled', 'confirmed', 'in_progress', 'on_the_way', 'completed', 'rescheduled', 'cancelled', 'rejected'],
};

export const REQUIRED_TABLES = [
  'addresses',
  'admin_audit',
  'email_tokens',
  'order_financials',
  'payment_audit_events',
  'payment_webhook_events',
  'payments',
  'refunds',
  'vendor_ledger_entries',
  'vendor_payouts',
  'cart_items',
  'carts',
  'categories',
  'cities',
  'community_posts',
  'enquiries',
  'garden_generations',
  'gardeners',
  'lend_conversations',
  'lend_listings',
  'lend_messages',
  'lend_requests',
  'order_events',
  'order_items',
  'orders',
  'plant_images',
  'plants',
  'reviews',
  'service_areas',
  'service_bookings',
  'service_reviews',
  'societies',
  'user_garden_plants',
  'users',
  'vendor_installers',
  'vendor_service_booking_events',
  'vendor_service_bookings',
  'vendor_services',
  'vendors',
  'waitlist_signups',
  'wishlists',
];

/** Columns added by migrations — a half-applied database is caught here. */
export const REQUIRED_COLUMNS = [
  { table: 'users', column: 'society_id' },
  { table: 'reviews', column: 'plant_id' },
  { table: 'vendors', column: 'offering_type' },
  { table: 'vendors', column: 'service_tags' },
  { table: 'orders', column: 'delivery_slot' },
  { table: 'orders', column: 'client_reference' },
  { table: 'orders', column: 'delivery_fee' },
  { table: 'orders', column: 'discount_amount' },
  { table: 'orders', column: 'installation_fee' },
  { table: 'plants', column: 'search_vector' },
  { table: 'garden_generations', column: 'model' },
  { table: 'garden_generations', column: 'answers' },
  { table: 'plants', column: 'archived_at' },
  { table: 'plants', column: 'archived_by' },
  { table: 'plants', column: 'archive_reason' },
  { table: 'admin_audit', column: 'outcome' },
  { table: 'admin_audit', column: 'before_state' },
  { table: 'admin_audit', column: 'after_state' },
  { table: 'users', column: 'email_verified_at' },
  { table: 'vendors', column: 'commission_rate' },
  { table: 'payments', column: 'status' },
  { table: 'payments', column: 'idempotency_key' },
  { table: 'refunds', column: 'provider_refund_id' },
  { table: 'order_financials', column: 'vendor_payable' },
  { table: 'order_financials', column: 'refunded_amount' },
  { table: 'vendor_ledger_entries', column: 'payout_id' },
];

export const REQUIRED_INDEXES = [
  'idx_vendors_verification',
  'idx_vendors_name_trgm',
  'idx_plants_vendor',
  'idx_plants_category',
  'idx_plants_availability',
  'idx_plants_search',
  'idx_plants_name_trgm',
  'idx_plants_attributes',
  'idx_plant_images_plant',
  'idx_reviews_vendor',
  'idx_reviews_plant',
  'idx_reviews_store_level',
  'idx_reviews_plant_level',
  'idx_reviews_store_review',
  'idx_enquiries_vendor',
  'idx_enquiries_customer',
  'idx_community_posts_user',
  'idx_community_posts_kind',
  'idx_community_posts_moderation',
  'idx_addresses_customer',
  'idx_cart_items_cart',
  'idx_orders_customer',
  'idx_orders_vendor',
  'uq_orders_customer_client_ref',
  'idx_order_events_order',
  'idx_order_items_order',
  'idx_bookings_customer',
  'idx_bookings_gardener',
  'idx_garden_plants_customer',
  'idx_vendor_installers_vendor',
  'idx_garden_generations_user',
  'idx_garden_generations_created',
  'idx_garden_generations_status',
  'idx_garden_generations_user_created',
  'idx_vendor_services_vendor',
  'idx_vsb_vendor',
  'idx_vsb_customer',
  'idx_vsb_service_day',
  'idx_vsbe_booking',
  'idx_service_reviews_vendor',
  'uq_waitlist_phone_society',
  'idx_waitlist_status',
  'idx_waitlist_society',
  'lend_listings_society_idx',
  'lend_listings_owner_idx',
  'lend_requests_pending_uidx',
  'lend_requests_requester_idx',
  'lend_conversations_participants_idx',
  'lend_messages_conversation_idx',
  // 0011_admin_safety — plant lifecycle + audit trail
  'idx_plants_active_created',
  'idx_plants_active_vendor',
  'idx_admin_audit_time',
  'idx_admin_audit_entity',
  'idx_admin_audit_admin',
  'idx_admin_audit_action',
  'idx_admin_audit_request',
  // 0015_commerce_operations — payments, ledger, payouts, email tokens
  'idx_email_tokens_user_purpose',
  'idx_email_tokens_live',
  'uq_payments_one_live_attempt',
  'uq_payments_provider_payment',
  'idx_payments_order',
  'idx_payments_customer',
  'idx_payments_status',
  'idx_refunds_payment',
  'idx_refunds_order',
  'idx_refunds_status',
  'idx_payment_webhook_status',
  'idx_payment_audit_payment',
  'idx_payment_audit_order',
  'idx_vendor_payouts_vendor',
  'idx_vendor_payouts_status',
  'idx_vendor_ledger_vendor',
  'idx_vendor_ledger_order',
  'idx_vendor_ledger_payout',
  'idx_vendor_ledger_available',
];

/**
 * Foreign keys that encode a delete/security boundary. Each entry is checked
 * as "<table>.<column> → <refTable>.<refColumn>" in pg_constraint.
 */
export const REQUIRED_FOREIGN_KEYS = [
  { table: 'users', column: 'society_id', refTable: 'societies', refColumn: 'id' },
  { table: 'lend_listings', column: 'user_id', refTable: 'users', refColumn: 'id' },
  { table: 'lend_listings', column: 'society_id', refTable: 'societies', refColumn: 'id' },
  { table: 'lend_requests', column: 'listing_id', refTable: 'lend_listings', refColumn: 'id' },
  { table: 'lend_requests', column: 'requester_id', refTable: 'users', refColumn: 'id' },
  { table: 'lend_conversations', column: 'listing_id', refTable: 'lend_listings', refColumn: 'id' },
  { table: 'lend_conversations', column: 'requester_id', refTable: 'users', refColumn: 'id' },
  { table: 'lend_conversations', column: 'owner_id', refTable: 'users', refColumn: 'id' },
  { table: 'lend_messages', column: 'conversation_id', refTable: 'lend_conversations', refColumn: 'id' },
  { table: 'lend_messages', column: 'sender_id', refTable: 'users', refColumn: 'id' },
  { table: 'orders', column: 'customer_id', refTable: 'users', refColumn: 'id' },
  { table: 'order_events', column: 'order_id', refTable: 'orders', refColumn: 'id' },
  { table: 'order_items', column: 'plant_id', refTable: 'plants', refColumn: 'id' },
  { table: 'vendor_service_bookings', column: 'service_id', refTable: 'vendor_services', refColumn: 'id' },
  { table: 'vendor_service_bookings', column: 'customer_id', refTable: 'users', refColumn: 'id' },
  { table: 'vendor_service_bookings', column: 'address_id', refTable: 'addresses', refColumn: 'id' },
  { table: 'vendor_service_booking_events', column: 'booking_id', refTable: 'vendor_service_bookings', refColumn: 'id' },
  { table: 'service_reviews', column: 'booking_id', refTable: 'vendor_service_bookings', refColumn: 'id' },
  { table: 'vendor_installers', column: 'vendor_id', refTable: 'vendors', refColumn: 'id' },
  { table: 'garden_generations', column: 'user_id', refTable: 'users', refColumn: 'id' },
  { table: 'plants', column: 'archived_by', refTable: 'users', refColumn: 'id' },
  { table: 'admin_audit', column: 'admin_user_id', refTable: 'users', refColumn: 'id' },
  { table: 'email_tokens', column: 'user_id', refTable: 'users', refColumn: 'id' },
  { table: 'payments', column: 'order_id', refTable: 'orders', refColumn: 'id' },
  { table: 'payments', column: 'customer_id', refTable: 'users', refColumn: 'id' },
  { table: 'refunds', column: 'payment_id', refTable: 'payments', refColumn: 'id' },
  { table: 'refunds', column: 'order_id', refTable: 'orders', refColumn: 'id' },
  { table: 'order_financials', column: 'order_id', refTable: 'orders', refColumn: 'id' },
  { table: 'order_financials', column: 'vendor_id', refTable: 'vendors', refColumn: 'id' },
  { table: 'vendor_payouts', column: 'vendor_id', refTable: 'vendors', refColumn: 'id' },
  { table: 'vendor_ledger_entries', column: 'vendor_id', refTable: 'vendors', refColumn: 'id' },
  { table: 'vendor_ledger_entries', column: 'order_id', refTable: 'orders', refColumn: 'id' },
  { table: 'vendor_ledger_entries', column: 'payout_id', refTable: 'vendor_payouts', refColumn: 'id' },
];

export const REQUIRED_FUNCTIONS = [
  'set_updated_at',
  'is_vendor_open_now',
  'nearby_vendors',
  'vendors_for_plant_name',
  'refresh_vendor_rating',
  'refresh_plant_rating',
  'admin_audit_immutable',
  'admin_audit_no_truncate',
  'prevent_financial_record_mutation',
  'prevent_audit_mutation',
];

/**
 * Functions whose body must hide archived listings. Names alone cannot catch
 * a body that silently reverts to counting/dealing every row, so verify also
 * asserts each definition contains every fragment listed here.
 *   - vendors_for_plant_name → "other nurseries" lookups (0011_admin_safety)
 *   - nearby_vendors         → storefront cards' plants_listed (0012)
 */
export const ARCHIVED_AWARE_FUNCTIONS = [
  { name: 'vendors_for_plant_name', requires: ['archived_at is null'] },
  { name: 'nearby_vendors', requires: ['archived_at is null'] },
];

export const REQUIRED_TRIGGERS = [
  'trg_users_updated_at',
  'trg_vendors_updated_at',
  'trg_plants_updated_at',
  'trg_reviews_updated_at',
  'trg_reviews_refresh_vendor',
  'trg_reviews_refresh_plant',
  'trg_enquiries_updated_at',
  'trg_community_posts_updated_at',
  'trg_addresses_updated_at',
  'trg_carts_updated_at',
  'trg_orders_updated_at',
  'trg_bookings_updated_at',
  'trg_vendor_installers_updated_at',
  'trg_garden_generations_updated_at',
  'trg_vendor_services_updated_at',
  'trg_vsb_updated_at',
  'trg_waitlist_updated_at',
  'trg_admin_audit_immutable',
  'trg_admin_audit_no_truncate',
  'trg_payments_updated_at',
  'trg_refunds_updated_at',
  'trg_vendor_payouts_updated_at',
  'trg_order_financials_updated_at',
  'trg_vendor_ledger_updated_at',
  'trg_vendor_ledger_immutable',
  'trg_order_financials_immutable',
  'trg_payments_immutable',
  'trg_payment_audit_immutable',
];

/**
 * Taxonomy the shop UI depends on: Plants | Seeds | Pots. The base schema
 * seeds the eight plant categories; 0010_shop_categories adds the last two.
 * Extras are allowed (a later taxonomy addition), missing ones are not.
 */
export const REQUIRED_CATEGORIES = [
  'indoor-plants',
  'outdoor-plants',
  'flowering-plants',
  'succulents',
  'herbs',
  'trees',
  'climbers',
  'air-purifying-plants',
  'seeds',
  'pots',
];
