-- Per-user price and volatility alerts for the Alerts page.
--
-- Read and written by the Render web service with the signed-in user's access token, so
-- row-level security enforces ownership in addition to the explicit user_id filter in code.
-- Conditions:
--   price_above / price_below : last price against target (INR)
--   vol_above / vol_below     : stored 5-day expected volatility (percent) against target
--
-- Additive and idempotent. Apply in the Supabase SQL Editor BEFORE deploying the code that
-- uses it.
create table if not exists public.user_alerts (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    symbol text not null check (symbol = upper(symbol) and length(symbol) between 1 and 20),
    condition text not null check (condition in ('price_above', 'price_below', 'vol_above', 'vol_below')),
    target double precision not null check (target > 0),
    active boolean not null default true,
    created_at timestamptz not null default now(),
    triggered_at timestamptz,
    last_value double precision
);

create index if not exists user_alerts_user_idx on public.user_alerts (user_id, created_at desc);

alter table public.user_alerts enable row level security;
grant select, insert, update, delete on public.user_alerts to authenticated;

drop policy if exists "user_alerts_select_own" on public.user_alerts;
create policy "user_alerts_select_own"
    on public.user_alerts for select to authenticated
    using ((select auth.uid()) = user_id);

drop policy if exists "user_alerts_insert_own" on public.user_alerts;
create policy "user_alerts_insert_own"
    on public.user_alerts for insert to authenticated
    with check ((select auth.uid()) = user_id);

drop policy if exists "user_alerts_update_own" on public.user_alerts;
create policy "user_alerts_update_own"
    on public.user_alerts for update to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

drop policy if exists "user_alerts_delete_own" on public.user_alerts;
create policy "user_alerts_delete_own"
    on public.user_alerts for delete to authenticated
    using ((select auth.uid()) = user_id);
