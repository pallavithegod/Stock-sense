-- Daily volatility forecasts with calibrated return ranges, and their later scoring.
--
-- Written by the GitHub Actions job `python -m scripts.run_volatility_forecasts`
-- (service role). Read by the Render web service (service role) for the API.
-- There is no direction, price target or signal here: walk-forward tests found no
-- demonstrable directional skill, and only volatility beats its baselines.
--
-- Range columns are LOG returns over horizon_days (exp(x) - 1 for a percent change).
-- Scoring columns stay NULL until horizon_days later bars exist.
--
-- Additive and idempotent: safe to run more than once. Apply in the Supabase SQL
-- Editor BEFORE deploying code or enabling the workflow that uses it.
create table if not exists public.volatility_forecasts (
    symbol text not null,
    as_of_date date not null,
    horizon_days integer not null check (horizon_days > 0),
    model_version text not null,
    last_close double precision not null check (last_close > 0),
    vol_forecast double precision not null check (vol_forecast > 0),
    ewma_vol double precision not null check (ewma_vol > 0),
    naive_vol double precision not null check (naive_vol > 0),
    low_80 double precision not null,
    high_80 double precision not null,
    low_90 double precision not null,
    high_90 double precision not null,
    calibration_samples integer not null check (calibration_samples > 0),
    garch_fallback boolean not null default false,
    created_at timestamptz not null default now(),
    target_date date,
    realized_log_return double precision,
    realized_vol double precision,
    inside_80 boolean,
    inside_90 boolean,
    scored_at timestamptz,
    primary key (symbol, as_of_date, horizon_days, model_version),
    check (low_80 < high_80),
    check (low_90 <= low_80 and high_90 >= high_80)
);
create index if not exists volatility_forecasts_as_of_idx
    on public.volatility_forecasts (as_of_date desc);
create index if not exists volatility_forecasts_unscored_idx
    on public.volatility_forecasts (as_of_date)
    where scored_at is null;
alter table public.volatility_forecasts enable row level security;
revoke all on public.volatility_forecasts from anon, authenticated;
grant all on public.volatility_forecasts to service_role;
