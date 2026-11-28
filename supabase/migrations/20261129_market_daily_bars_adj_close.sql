-- Store the provider's adjusted close next to the as-traded close.
--
--   close      as-traded price (split-adjusted by the provider, NOT dividend-adjusted)
--   adj_close  split- and dividend-adjusted close as of the fetch that wrote the row
--
-- Why: the previous collector stored dividend-adjusted prices in `close`. Adjusted
-- prices change retroactively at every dividend, so rows refreshed on different days
-- sat on different adjustment bases. The collector now refetches the whole 10-year
-- window on each run, so close and adj_close are always written together.
--
-- Rows written before this migration have adj_close = NULL and hold adjusted prices
-- in `close`. They are overwritten by the next full-history run; until then the
-- forecast code falls back to `close` for the whole series, never a mix.
--
-- Additive and idempotent: safe to run more than once. RLS and grants are unchanged
-- (market_daily_bars stays readable and writable by service_role only).

alter table public.market_daily_bars
    add column if not exists adj_close double precision;

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'market_daily_bars_adj_close_positive'
          and conrelid = 'public.market_daily_bars'::regclass
    ) then
        alter table public.market_daily_bars
            add constraint market_daily_bars_adj_close_positive
            check (adj_close is null or adj_close > 0);
    end if;
end;
$$;
