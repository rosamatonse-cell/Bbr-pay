-- Bbr Pay demo-only schema proposal.
-- NOT applied. Review current Supabase schema and RLS before any migration.
-- This schema models fictional test events only; it is not a wallet or payment ledger.

create table if not exists public.demo_orders (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references auth.users(id) on delete restrict,
  product_id uuid not null,
  amount_minor bigint not null check (amount_minor >= 0),
  currency text not null default 'MZN' check (currency = 'MZN'),
  status text not null default 'pending_demo'
    check (status in ('pending_demo', 'demo_paid', 'demo_failed', 'demo_delivered')),
  idempotency_key text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists demo_orders_buyer_created_idx
  on public.demo_orders (buyer_id, created_at desc);

create table if not exists public.demo_referral_clicks (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references auth.users(id) on delete restrict,
  product_id uuid not null,
  referral_token text not null,
  created_at timestamptz not null default now()
);

create index if not exists demo_referral_clicks_affiliate_created_idx
  on public.demo_referral_clicks (affiliate_id, created_at desc);

create table if not exists public.demo_commissions (
  id uuid primary key default gen_random_uuid(),
  demo_order_id uuid not null references public.demo_orders(id) on delete restrict,
  affiliate_id uuid not null references auth.users(id) on delete restrict,
  amount_minor bigint not null check (amount_minor >= 0),
  currency text not null default 'MZN' check (currency = 'MZN'),
  status text not null default 'simulated'
    check (status in ('simulated', 'voided')),
  created_at timestamptz not null default now(),
  unique (demo_order_id, affiliate_id)
);

create index if not exists demo_commissions_affiliate_created_idx
  on public.demo_commissions (affiliate_id, created_at desc);

create table if not exists public.demo_event_log (
  id uuid primary key default gen_random_uuid(),
  demo_order_id uuid references public.demo_orders(id) on delete restrict,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists demo_event_log_order_created_idx
  on public.demo_event_log (demo_order_id, created_at);

-- RLS policies intentionally omitted pending review of existing role helpers
-- and the actual products table. Do not enable these tables until policies
-- have been designed and tested against the current Supabase schema.
