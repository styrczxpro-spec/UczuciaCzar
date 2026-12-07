create table if not exists public.orders (
  id uuid primary key,
  stripe_session_id text not null unique,
  stripe_payment_intent_id text,
  customer_email text not null,
  customer_name text,
  shipping_address jsonb,
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  amount_total bigint not null check (amount_total >= 0),
  currency text not null check (currency = 'pln'),
  payment_status text not null default 'pending'
    check (payment_status in ('pending', 'paid', 'failed', 'expired')),
  fulfillment_status text not null default 'unfulfilled'
    check (fulfillment_status in ('unfulfilled', 'processing', 'shipped', 'cancelled')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create index if not exists orders_created_at_idx on public.orders (created_at desc);
create index if not exists orders_payment_status_idx on public.orders (payment_status);

alter table public.orders enable row level security;
revoke all on table public.orders from public, anon, authenticated;
grant select, insert, update on table public.orders to service_role;