# StockSense

StockSense is a professional stock market intelligence dashboard for tracking
markets, portfolios, predictions, news, alerts, and research from one
production-shaped application. It combines a polished React trading interface
with a modular Flask API, local persistence, background jobs, and automated
quality checks.

The project is designed to run cleanly on a developer machine while keeping the
same operational shape expected from a deployable web application: API-only
backend, Vite-powered frontend, validated configuration, health checks,
structured logs, database maintenance scripts, and repeatable tests.

## Features

- Live-style market dashboard with indices, opportunity signals, alerts, and
  news feed panels.
- Portfolio desk with buy/sell trade entry, open lots, sell simulation,
  realized gains, and tax-classification views. Holdings are derived from
  trades; aggregate positions are not edited or deleted directly.
- Prediction console with signal, price, target, expected return, confidence,
  allocation, risk, and provenance fields.
- Research and news workspaces for market reports, sentiment, symbol-focused
  coverage, emotional-state analysis, and futures scenarios.
- Stock search with NSE/BSE-aware symbol handling and direct symbol navigation.
- Responsive StockSense terminal UI built for desktop and mobile workflows.
- SQLite-backed local data with schema, backup, cleanup-report, and
  maintenance commands.
- Background worker CLI for scheduled refresh and maintenance jobs.
- CI-friendly frontend and backend test suites, including browser smoke tests.

The Supabase-backed launch path supports authenticated, per-user portfolio
trades, open tax lots, FIFO sells, FIFO/LIFO/HIFO simulation, realized gains,
and Indian financial-year STCG/LTCG classification (without tax calculation).
Daily market snapshots are collected separately. An experimental five-session
statistical forecast is hidden unless it clears a chronological out-of-sample
test against a zero-return baseline; it has no calibrated confidence and is not
an investment-grade model.

## Architecture

```text
frontend/
  React + TypeScript + Vite
  reusable UI components, typed API modules, routing, query/cache layer

mobile/
  Flutter app for Android and iOS
  Groww-style trading UI over the same Flask /api/v1 contracts

backend/
  Flask application factory
  versioned API routes, domain services, providers, workers, health checks

supabase/migrations/
  SQL for the production Postgres schema (apply in order, see docs/DEPLOYMENT.md)

data/
  local SQLite databases and runtime files (development / worker use)

tests/
  backend unit/integration tests, database hardening tests, frontend unit tests,
  Playwright browser smoke tests
```

Flask serves JSON APIs. Vite serves the browser app during development and
proxies `/api` requests to Flask.

## Tech Stack

- Frontend: React, TypeScript, Vite, Tailwind CSS, Vitest, Playwright.
- Mobile: Flutter (Android + iOS) in `mobile/`, same Flask API as the website.
  See `mobile/README.md`.
- Backend: Python, Flask, Flask-SocketIO, Pydantic contracts, SQLite for local
  development.
- Production: Supabase (Auth, Postgres, row-level security), Render (API),
  Vercel (frontend), GitHub Actions (daily market snapshot).
- Tooling: Ruff, mypy, pytest, pre-commit, GitHub Actions, Docker, Gunicorn.

## Quick Start

Create and activate the Python environment from the repository root:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
```

If your environment already has the required build tools and isolated builds
cannot reach PyPI, use:

```powershell
.\.venv\Scripts\python.exe -m pip install -e ".[dev]" --no-build-isolation
```

Install frontend dependencies:

```powershell
cd frontend
npm install
```

## Run Locally

Start the Flask API from the repository root:

```powershell
.\.venv\Scripts\python.exe app.py
```

Start the React frontend in a second terminal:

```powershell
cd frontend
npm run dev
```

Open:

```text
http://localhost:5173/
```

Vite proxies `/api` to:

```text
http://127.0.0.1:5000
```

Run scheduled jobs manually when needed:

```powershell
.\.venv\Scripts\python.exe -m backend.workers.scheduler_cli --once
```

Collect daily market history after the market closes:

```powershell
.\.venv\Scripts\python.exe -m backend.workers.scheduler_cli --once --job daily_market_snapshot
```

For production, use `.github/workflows/daily-market-snapshot.yml` to run the
one-shot command after the relevant exchange closes. The tracked universe is 50
large-cap NSE stocks (`backend/domain/market/universe.py`). Each run refetches
the full 10-year daily history for every symbol and upserts it by symbol/date,
so retries do not create duplicate days. The whole window is rewritten each time
on purpose: adjusted prices change retroactively at every dividend, and
refreshing only recent bars would leave older rows on a different basis. If any
symbol yields no valid bars, the valid ones are still saved but the job exits
non-zero and names the failed symbols.

Each row stores the as-traded `close` and the dividend/split-adjusted
`adj_close`. Models use `adj_close`; users see the as-traded price. Apply
`supabase/migrations/20261129_market_daily_bars_adj_close.sql` **before**
deploying the backend that writes it, then run the backfill once:
```powershell
.\.venv\Scripts\python.exe -m scripts.check_universe          # read-only, no database
.\.venv\Scripts\python.exe -m scripts.backfill_market_history --all-universe --period 10y
```
Forecasts stay hidden until a symbol has at least 400 daily bars and passes the
validation gate against a zero-return baseline. Storage is small: 50 symbols x
10 years is about 125,000 rows, far inside the 500 MB Supabase free tier.

### Forecast evaluation

`backend/ml/evaluation.py` is the harness every model must pass before users see it
(numpy only, safe to import anywhere):

- expanding-window walk-forward folds, purged by the forecast horizon so no training
  label reaches into the test period; `assert_causal` proves a model never peeks ahead;
- baselines: persistence (tomorrow = today), drift, moving-average reversion, and the
  original 20-day momentum rule;
- Diebold-Mariano tests with an autocorrelation-robust variance (20 lags, calibrated by
  simulation: with slow-moving forecasts a naive test rejects 20% of the time at a
  nominal 5%), block-bootstrap intervals, and Benjamini-Hochberg correction across the
  50 symbols;
- a release gate requiring a material, significant, fold-consistent win over BOTH
  persistence and drift.

```powershell
.\.venv\Scripts\python.exe -m scripts.evaluate_walk_forward                 # return forecasts, live provider data, no database
.\.venv\Scripts\python.exe -m scripts.evaluate_walk_forward --source supabase
.\.venv\Scripts\python.exe -m scripts.evaluate_volatility                   # volatility models + range calibration (needs ".[train]")
```

Pooled return-quantile models (`backend/ml/panel.py`, `backend/ml/quantile.py`) train
one model on all 50 stocks together (about 120,000 rows) to predict the 10th, 50th and
90th percentile of the 5-day return as a multiple of EWMA volatility, using 19 causal
features (returns, volatility, RSI, distance from moving averages, drawdown,
cross-sectional ranks, market-wide state). The challengers (ridge and gradient
boosting) must beat two feature-free baselines (plain volatility scaling, and
volatility scaling with empirically measured tails) on date-averaged pinball loss:

```powershell
.\.venv\Scripts\python.exe -m scripts.evaluate_quantiles                    # needs ".[train]" for gradient boosting, or --no-gbm
```

Volatility forecasting (`backend/ml/volatility.py`) compares HAR-RV (a regression on
daily, weekly and monthly realised volatility) and GARCH(1,1) against the industry
baselines (last-week realised volatility and RiskMetrics EWMA) using the QLIKE loss.
`scripts/evaluate_volatility.py` also reports whether the "likely range" a forecast
implies actually contains the outcome as often as it claims.

Result of those tests: the pooled return-quantile models and 19 features add no
demonstrable skill (no feature or model passes a multiple-testing-adjusted rank-IC
threshold), so StockSense publishes **no direction, price target or buy/sell signal**.
Only volatility beats its baselines, so that is what the product shows.

### Volatility forecasts (published daily)

The GitHub Actions workflow `daily-volatility-forecasts.yml` runs after the market snapshot:

```powershell
pip install ".[train]"
python -m scripts.run_volatility_forecasts        # publish today's forecasts, then score matured ones
```

For every symbol it fits the EWMA + HAR-RV + GARCH ensemble on stored daily bars and writes
the 5-day expected volatility and 80% / 90% return ranges to the `volatility_forecasts`
table (apply `supabase/migrations/20261130_volatility_forecasts.sql` first). Range widths
come from a rolling empirical calibration over the last 250 trading days. Once five later
bars exist, the job scores each forecast (did the range contain the outcome, and QLIKE
against the EWMA and naive baselines). The Render service only reads the table:

| Endpoint | Returns |
| --- | --- |
| `GET /api/v1/forecasts/volatility` | Latest forecasts for all symbols |
| `GET /api/v1/forecasts/volatility/<symbol>` | Latest forecast plus recent history with outcomes |
| `GET /api/v1/forecasts/volatility/scorecard` | Live coverage and QLIKE of scored forecasts |

The existing prediction endpoints (`/api/v1/predictions`, `/predictions/intelligence`,
`/predictions/live/<symbol>`, `/research`) serve the same forecasts in the prediction-row
shape. `signal` is always `"NEUTRAL"`, and `confidence`, `target_price` and
`expected_return` are `null`. `risk` is Low, Moderate or Elevated by rank of forecast
volatility among the tracked stocks. The new fields `expected_volatility_pct`,
`range_low` / `range_high` (80% range, in prices) and `range_90_low` / `range_90_high`
carry the forecast. If forecasts are missing, the payload has `status: "unavailable"` and
an empty list; nothing is invented.

Each payload has an explicit `status` (`ok`, `stale`, `no_data`, `unavailable`; the
scorecard uses `available` or `insufficient_data` until 60 forecasts are scored).
`unavailable` returns HTTP 503.

Training-only libraries (scikit-learn, scipy, arch) live in the `train` extra
(`pip install ".[train]"`), used by the scheduled GitHub Actions job. They are never
installed on Render, and `tests/test_ml_isolation.py` fails if the web app imports one.

## Configuration

Copy `.env.example` to `.env` and adjust local values:

```env
APP_ENV=development
FLASK_SECRET_KEY=replace_with_a_long_random_secret
FLASK_HOST=127.0.0.1
FLASK_PORT=5000
OPEN_BROWSER=False
DISABLE_STARTUP_NETWORK=True

STOCKSENSE_DB_PATH=data/stocksense.db
```

External provider keys are optional for local development. Add them only when
you want live provider-backed market, news, or model integrations:

```env
ALPHA_VANTAGE_API_KEY=
GNEWS_API_KEY=
FINNHUB_API_KEY=
```

Market history is fetched from yfinance first (no key needed), trying NSE
(`.NS`) and then BSE (`.BO`) listings. A bare ticker is never used, because
Yahoo resolves names such as `INFY` to US-listed USD securities, and any
listing whose reported currency is not INR is rejected. Alpha Vantage and
Finnhub are optional fallbacks, in that order. Set their `*_API_KEY`
variables locally and as GitHub Actions repository secrets; local `.env` also
accepts `FINNHUB_KEY` and `ALPHA_VANTAGE_KEY`.

The API news service uses `GNEWS_API_KEY` for live market and symbol articles.
It serves cached articles when available, or an explicit empty/unavailable
state when the key is missing or GNews cannot be reached. The reason for each
fallback (`KEY_MISSING`, `KEY_REJECTED`, `RATE_LIMITED`, `HTTP_<status>`,
`MALFORMED_RESPONSE`, or a request error) is logged as
`news_provider_fallback error_code=...`. To check GNews live without printing
any secret, run `.\.venv\Scripts\python.exe -m scripts.check_news_provider`.

For Supabase-backed portfolio authentication and daily market snapshots, apply
`supabase/migrations/20261125_market_data_and_portfolios.sql` in the Supabase SQL
Editor. Configure these values on the API and worker servers only:

```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
REQUIRE_AUTH=True
```

Set the public Supabase URL and publishable key in the frontend as
`VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Never put
`SUPABASE_SECRET_KEY` in Vercel or any frontend environment variables. The
worker stores one upserted OHLCV row per symbol and trading date. Set
`DISABLE_STARTUP_NETWORK=False` in the worker environment so its market-data
provider is enabled; `True` disables provider requests, not just startup calls.

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the Supabase, Render, and
Vercel launch sequence, including required environment variables and account
isolation checks.

For an anonymous demo that does not use Supabase Auth, write endpoints can use
the legacy demo token:

```env
REQUIRE_MUTATION_TOKEN=True
DEMO_WRITE_TOKEN=replace_with_a_private_demo_token
```

Clients can provide the token with either `X-Demo-Token` or
`Authorization: Bearer <token>`.
Do not enable this demo-token mode alongside the Supabase-authenticated launch.

## Validation

Backend checks:

```powershell
.\.venv\Scripts\python.exe -m compileall -q app.py backend scripts
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m pytest tests\integration\db -q
```

Frontend checks:

```powershell
cd frontend
npm run lint
npm run build
npm run test
npm run test:e2e
```

Quality tooling:

```powershell
.\.venv\Scripts\python.exe -m ruff check app.py backend tests scripts
.\.venv\Scripts\python.exe -m mypy app.py backend scripts
.\.venv\Scripts\pre-commit.exe run --all-files
```

## Database Maintenance

Check the local schema:

```powershell
.\.venv\Scripts\python.exe scripts\sqlite_maintenance.py check
```

Create a backup:

```powershell
.\.venv\Scripts\python.exe scripts\sqlite_maintenance.py backup
```

Generate a cleanup report:

```powershell
.\.venv\Scripts\python.exe scripts\sqlite_maintenance.py cleanup-report
```

Cleanup commands are confirmation-gated and produce a backup path before
modifying the active database.

## Demo Data

Seed deterministic local data:

```powershell
.\.venv\Scripts\python.exe scripts\seed_demo_data.py --db data\stocksense.db
```

Playwright browser checks can also capture workflow screenshots under:

```text
.dev-runtime/screenshots/
```

## Production Entry Points

Gunicorn:

```powershell
gunicorn -c gunicorn.conf.py backend.wsgi:app
```

Gunicorn binds `PORT` (set by Render), else `FLASK_PORT`, else 5000, and uses
`GUNICORN_WORKERS`, else `WEB_CONCURRENCY`, for the worker count.

Docker:

```powershell
docker build -t stocksense .
docker run --env-file .env -p 5000:5000 stocksense
```

Operational details for Docker, health checks, worker execution, backups,
logging, CSP, and graceful shutdown are documented in `docs/DEPLOYMENT.md`.

Health endpoints:

```text
/health/live
/health/ready
```

## Project Layout

```text
app.py             compatibility launcher for the Flask app
gunicorn.conf.py   production server settings
backend/
  app/             application factory, config, extensions, contracts
  db/              local SQLite schema, migrations, retention helpers
  domain/          dashboard, market, portfolio, prediction, and system services
  routes/          HTTP route modules and health checks
  services/        market-data providers, daily collection, news, auth, security
  workers/         scheduler and background job runtime (CLI entry point)

supabase/
  migrations/      production Postgres schema, RLS, and trade/lot RPCs

docs/
  DEPLOYMENT.md    Supabase + Render + Vercel launch runbook

.github/workflows/ CI and the scheduled daily market snapshot

frontend/
  src/api/         typed endpoint modules
  src/components/  reusable UI primitives
  src/layouts/     StockSense shell and navigation
  src/pages/       dashboard, stocks, portfolio, predictions, news, research
  src/query/       lightweight query/cache layer
  tests/           unit and browser workflow tests

scripts/
  market-history backfill, forecast evaluation, GNews check, SQLite
  maintenance, and deterministic demo seeding

tests/
  backend smoke, contract, security, worker, and database checks
```

## Dependency Files

- `pyproject.toml` defines the Python runtime and development dependencies.
  Runtime dependencies are limited to what the app imports, plus packages
  that yfinance and pandas require.
- `requirements.txt` and `requirements-dev.txt` are compatibility installers
  for those groups.
- `frontend/package-lock.json` locks the frontend dependency tree.
