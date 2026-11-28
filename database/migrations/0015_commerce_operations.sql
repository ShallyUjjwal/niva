-- =====================================================================
-- 0015 — commerce operations
--
-- Additive only. This migration introduces:
--   • email verification / password-reset token hashes
--   • payment attempts, refunds and idempotent provider webhook receipts
--   • vendor commission configuration and order-level financial snapshots
--   • an immutable vendor ledger and manual payout tracking
--
-- The existing payment_status enum (pending/paid/failed/refunded/test) is
-- deliberately not altered: it is already applied in migration 0001 and
-- changing an enum here would make rollback harder. Payment-provider state
-- lives in payments.status instead.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Account verification
-- ---------------------------------------------------------------------
alter table users add column if not exists email_verified_at timestamptz;

-- Existing accounts predate email verification. Treat them as verified so
-- enabling REQUIRE_EMAIL_VERIFICATION cannot lock every current user out.
update users
   set email_verified_at = coalesce(email_verified_at, created_at)
 where email_verified_at is null;

create table if not exists email_tokens (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users(id) on delete cascade,
  purpose     text not null check (purpose in ('verify_email', 'reset_password')),
  token_hash  text not null unique,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);

create index if not exists idx_email_tokens_user_purpose
  on email_tokens (user_id, purpose, created_at desc);
create index if not exists idx_email_tokens_live
  on email_tokens (token_hash, purpose, expires_at)
  where used_at is null;

-- ---------------------------------------------------------------------
-- Vendor commission configuration
-- ---------------------------------------------------------------------
alter table vendors
  add column if not exists commission_rate numeric(5,2) not null default 10.00;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'vendors_commission_rate_range'
       and conrelid = 'vendors'::regclass
  ) then
    alter table vendors
      add constraint vendors_commission_rate_range
      check (commission_rate >= 0 and commission_rate <= 100);
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------
create table if not exists payments (
  id                 uuid primary key default gen_random_uuid(),
  order_id           uuid not null references orders(id) on delete restrict,
  customer_id        uuid not null references users(id) on delete restrict,
  provider           text not null,
  provider_order_id  text,
  provider_payment_id text,
  provider_reference text,
  amount             numeric(10,2) not null check (amount > 0),
  currency           text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  status             text not null default 'pending' check (
    status in ('pending', 'requires_action', 'processing', 'paid',
               'failed', 'cancelled', 'expired', 'refunded', 'partially_refunded')
  ),
  checkout_url       text,
  idempotency_key    text not null,
  failure_code       text,
  failure_message    text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  paid_at            timestamptz,
  failed_at          timestamptz,
  cancelled_at       timestamptz,
  unique (order_id, idempotency_key)
);

-- At most one live attempt per order. A failed/cancelled attempt may be
-- followed by a fresh one, but a double-click cannot open two checkouts.
create unique index if not exists uq_payments_one_live_attempt
  on payments (order_id)
  where status in ('pending', 'requires_action', 'processing');

create unique index if not exists uq_payments_provider_payment
  on payments (provider, provider_payment_id)
  where provider_payment_id is not null;

create index if not exists idx_payments_order on payments (order_id, created_at desc);
create index if not exists idx_payments_customer on payments (customer_id, created_at desc);
create index if not exists idx_payments_status on payments (status, created_at desc);

create trigger trg_payments_updated_at before update on payments
  for each row execute function set_updated_at();

create table if not exists refunds (
  id                 uuid primary key default gen_random_uuid(),
  payment_id         uuid not null references payments(id) on delete restrict,
  order_id           uuid not null references orders(id) on delete restrict,
  amount             numeric(10,2) not null check (amount > 0),
  currency           text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  status             text not null default 'pending' check (
    status in ('pending', 'processing', 'succeeded', 'failed', 'cancelled')
  ),
  provider_refund_id text,
  idempotency_key    text not null unique,
  reason             text,
  created_by         uuid references users(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  processed_at       timestamptz
);

create index if not exists idx_refunds_payment on refunds (payment_id, created_at desc);
create index if not exists idx_refunds_order on refunds (order_id, created_at desc);
create index if not exists idx_refunds_status on refunds (status, created_at desc);

create trigger trg_refunds_updated_at before update on refunds
  for each row execute function set_updated_at();

create table if not exists payment_webhook_events (
  id              uuid primary key default gen_random_uuid(),
  provider        text not null,
  event_id        text not null,
  event_type      text not null,
  payload_hash    text not null,
  status          text not null default 'processing' check (
    status in ('processing', 'processed', 'ignored', 'failed')
  ),
  attempts        integer not null default 1,
  error_message   text,
  received_at     timestamptz not null default now(),
  processed_at    timestamptz,
  unique (provider, event_id)
);

create index if not exists idx_payment_webhook_status
  on payment_webhook_events (status, received_at);

-- A minimal audit trail for provider operations. It intentionally stores no
-- request bodies, signatures, keys or customer contact details.
create table if not exists payment_audit_events (
  id          uuid primary key default gen_random_uuid(),
  payment_id  uuid references payments(id) on delete set null,
  order_id    uuid references orders(id) on delete set null,
  actor_id    uuid references users(id) on delete set null,
  action      text not null,
  detail      jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists idx_payment_audit_payment
  on payment_audit_events (payment_id, created_at desc);
create index if not exists idx_payment_audit_order
  on payment_audit_events (order_id, created_at desc);

-- ---------------------------------------------------------------------
-- Payouts (records only; no bank transfer is initiated by NIVA)
-- ---------------------------------------------------------------------
create table if not exists vendor_payouts (
  id                  uuid primary key default gen_random_uuid(),
  vendor_id           uuid not null references vendors(id) on delete restrict,
  amount              numeric(12,2) not null check (amount > 0),
  currency            text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  status              text not null default 'pending' check (
    status in ('pending', 'processing', 'paid', 'failed', 'cancelled')
  ),
  reference           text not null unique,
  notes               text,
  period_start        date,
  period_end          date,
  created_by          uuid not null references users(id) on delete restrict,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  paid_at             timestamptz
);

create index if not exists idx_vendor_payouts_vendor
  on vendor_payouts (vendor_id, created_at desc);
create index if not exists idx_vendor_payouts_status
  on vendor_payouts (status, created_at desc);

create trigger trg_vendor_payouts_updated_at before update on vendor_payouts
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------
-- Order-level financial snapshot
--
-- Commission base = merchandise subtotal after discount. Delivery and
-- installation fees are not vendor merchandise and are excluded.
-- ---------------------------------------------------------------------
create table if not exists order_financials (
  order_id          uuid primary key references orders(id) on delete restrict,
  vendor_id         uuid not null references vendors(id) on delete restrict,
  customer_id       uuid not null references users(id) on delete restrict,
  currency          text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  order_total       numeric(10,2) not null check (order_total >= 0),
  commission_base   numeric(10,2) not null check (commission_base >= 0),
  commission_rate   numeric(5,2) not null check (commission_rate >= 0 and commission_rate <= 100),
  commission_amount numeric(10,2) not null check (commission_amount >= 0),
  vendor_payable    numeric(10,2) not null check (vendor_payable >= 0),
  refunded_amount   numeric(10,2) not null default 0 check (refunded_amount >= 0),
  payment_status    text not null default 'pending' check (
    payment_status in ('pending', 'paid', 'failed', 'refunded', 'test')
  ),
  payout_status     text not null default 'pending' check (
    payout_status in ('pending', 'available', 'payout_pending', 'paid', 'void')
  ),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (commission_amount <= commission_base),
  check (vendor_payable = commission_base - commission_amount),
  check (refunded_amount <= order_total)
);

create trigger trg_order_financials_updated_at before update on order_financials
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------
-- Immutable vendor ledger
--
--   sale               + vendor payable (credit)
--   commission         - NIVA commission (debit)
--   refund             - vendor payable clawback (debit)
--   commission_refund  + commission reversal (credit)
--   adjustment         signed manual correction, always audited by the API
--
-- Rows are never deleted or financially edited. Only lifecycle status may move
-- forward (pending → available → payout_pending → paid, or → void).
-- ---------------------------------------------------------------------
create table if not exists vendor_ledger_entries (
  id          uuid primary key default gen_random_uuid(),
  vendor_id   uuid not null references vendors(id) on delete restrict,
  order_id    uuid not null references orders(id) on delete restrict,
  reference   text not null unique,
  entry_type  text not null check (
    entry_type in ('sale', 'commission', 'refund', 'commission_refund', 'adjustment')
  ),
  amount      numeric(12,2) not null,
  currency    text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  status      text not null default 'pending' check (
    status in ('pending', 'available', 'payout_pending', 'paid', 'void')
  ),
  payout_id   uuid references vendor_payouts(id) on delete restrict,
  description text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists idx_vendor_ledger_vendor
  on vendor_ledger_entries (vendor_id, created_at desc);
create index if not exists idx_vendor_ledger_order
  on vendor_ledger_entries (order_id);
create index if not exists idx_vendor_ledger_payout
  on vendor_ledger_entries (payout_id);
create index if not exists idx_vendor_ledger_available
  on vendor_ledger_entries (vendor_id, status)
  where status = 'available';

create trigger trg_vendor_ledger_updated_at before update on vendor_ledger_entries
  for each row execute function set_updated_at();

create or replace function prevent_financial_record_mutation()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Financial records are immutable and cannot be deleted';
  end if;

  if tg_table_name = 'vendor_ledger_entries' then
    if old.vendor_id is distinct from new.vendor_id
       or old.order_id is distinct from new.order_id
       or old.reference is distinct from new.reference
       or old.entry_type is distinct from new.entry_type
       or old.amount is distinct from new.amount
       or old.currency is distinct from new.currency then
      raise exception 'Financial ledger fields are immutable';
    end if;
    if old.status = 'paid' and new.status <> 'paid' then
      raise exception 'A paid ledger entry cannot leave the paid state';
    end if;
  end if;

  if tg_table_name = 'order_financials' then
    if old.order_id is distinct from new.order_id
       or old.vendor_id is distinct from new.vendor_id
       or old.customer_id is distinct from new.customer_id
       or old.currency is distinct from new.currency
       or old.order_total is distinct from new.order_total
       or old.commission_base is distinct from new.commission_base
       or old.commission_rate is distinct from new.commission_rate
       or old.commission_amount is distinct from new.commission_amount
       or old.vendor_payable is distinct from new.vendor_payable then
      raise exception 'Order financial amounts are immutable';
    end if;
  end if;

  if tg_table_name = 'payments' then
    if old.order_id is distinct from new.order_id
       or old.customer_id is distinct from new.customer_id
       or old.provider is distinct from new.provider
       or old.amount is distinct from new.amount
       or old.currency is distinct from new.currency then
      raise exception 'Payment identity and amount are immutable';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_vendor_ledger_immutable on vendor_ledger_entries;
create trigger trg_vendor_ledger_immutable
  before update or delete on vendor_ledger_entries
  for each row execute function prevent_financial_record_mutation();

drop trigger if exists trg_order_financials_immutable on order_financials;
create trigger trg_order_financials_immutable
  before update or delete on order_financials
  for each row execute function prevent_financial_record_mutation();

drop trigger if exists trg_payments_immutable on payments;
create trigger trg_payments_immutable
  before update or delete on payments
  for each row execute function prevent_financial_record_mutation();

-- Financial audit rows are append-only too.
create or replace function prevent_audit_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'Audit records are append-only';
end;
$$;

drop trigger if exists trg_payment_audit_immutable on payment_audit_events;
create trigger trg_payment_audit_immutable
  before update or delete on payment_audit_events
  for each row execute function prevent_audit_mutation();

-- ---------------------------------------------------------------------
-- Backfill existing orders
-- ---------------------------------------------------------------------
insert into order_financials
  (order_id, vendor_id, customer_id, order_total, commission_base,
   commission_rate, commission_amount, vendor_payable, payment_status, payout_status)
select
  o.id,
  o.vendor_id,
  o.customer_id,
  o.total_amount,
  base.amount,
  v.commission_rate,
  round(base.amount * v.commission_rate / 100.0, 2),
  base.amount - round(base.amount * v.commission_rate / 100.0, 2),
  o.payment_status::text,
  case
    when o.status in ('cancelled', 'declined') then 'void'
    when o.payment_status = 'test' then 'void'
    when o.payment_status = 'paid' or o.status = 'completed' then 'available'
    else 'pending'
  end
from orders o
join vendors v on v.id = o.vendor_id
cross join lateral (
  select greatest(o.subtotal - o.discount_amount, 0)::numeric(10,2) as amount
) base
on conflict (order_id) do nothing;

insert into vendor_ledger_entries
  (vendor_id, order_id, reference, entry_type, amount, currency, status, description)
select
  f.vendor_id,
  f.order_id,
  'order:' || f.order_id::text || ':sale',
  'sale',
  f.commission_base,
  f.currency,
  case
    when f.payout_status = 'void' then 'void'
    when f.payout_status in ('available', 'paid', 'payout_pending') then 'available'
    else 'pending'
  end,
  'Backfilled gross merchandise value for an order that predates migration 0015'
from order_financials f
on conflict (reference) do nothing;

insert into vendor_ledger_entries
  (vendor_id, order_id, reference, entry_type, amount, currency, status, description)
select
  f.vendor_id,
  f.order_id,
  'order:' || f.order_id::text || ':commission',
  'commission',
  -f.commission_amount,
  f.currency,
  case
    when f.payout_status = 'void' then 'void'
    when f.payout_status in ('available', 'paid', 'payout_pending') then 'available'
    else 'pending'
  end,
  'Backfilled NIVA commission for an order that predates migration 0015'
from order_financials f
on conflict (reference) do nothing;
