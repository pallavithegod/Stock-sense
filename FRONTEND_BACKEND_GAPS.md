# Frontend / backend gaps

Widgets in the Nexus AI redesign that show sample, fallback or locally computed data instead of a complete live endpoint.
Every sample-backed widget carries a small purple **Sample** tag in the UI. Sources: `frontend/src/data/samples.ts` (all sample numbers live there).

Status labels:
- `[MOCKED / HARDCODED]`: no endpoint exists; values are fixed samples.
- `[PARTIAL BACKEND - FALLBACK ACTIVE]`: a live endpoint feeds the widget when it has data; a sample (or a reduced view) fills the gap.
- `[COMPUTED IN BROWSER]`: no gap in data, but the calculation runs client-side and may move to the backend later.

## Dashboard (`src/pages/DashboardPage.tsx`)

| Widget | Status | Endpoint or data needed |
|---|---|---|
| Market Indices (6 slots) | `[PARTIAL BACKEND - FALLBACK ACTIVE]` | `/dashboard` `live_indices` must return NIFTY 50, BANK NIFTY, SENSEX, S&P 500, DOW JONES, NASDAQ with `price` and `change_percent`. Missing slots show a dashed border and `*`. |
| Forecast vs Reality chart | `[MOCKED / HARDCODED]` | Time series of mean forecast vs realised 5-day volatility, e.g. `/forecasts/volatility/scorecard/history?bucket=month\|week`. Scorecard needs >= 60 scored rows first. |
| Signal Quality: 80% hit rate | `[PARTIAL BACKEND - FALLBACK ACTIVE]` | Live from `/forecasts/volatility/scorecard` `coverage.observed_80` once available; shows "Pending" until then. |
| News & Event Impact | live | `/news/market` only. No sample headlines are ever shown: if the feed is unreachable or empty the card says so, with a Retry button. Sentiment and "why it matters" need a scoring step in the news service (GNews returns headlines only), so articles show as Unrated. |
| Scenario Lab | `[MOCKED / HARDCODED]` | Scenario multipliers (1.15x to 1.6x) are assumptions. Needs `GET /scenarios` plus a stress endpoint on the vol model. |
| Top FX Pairs | `[MOCKED / HARDCODED]` | `/market/fx` (pair, change %, bias). |
| Bullion & Commodities | `[MOCKED / HARDCODED]` | `/market/commodities`. |
| Interest Rates | `[MOCKED / HARDCODED]` | `/market/rates`. |
| Crypto Markets | `[MOCKED / HARDCODED]` | `/market/crypto`. |
| Top Stocks, Risk Alerts, regime gauge, ticker card | live | From `/forecasts/volatility` plus `/stocks`. No gap. |

## Shell (sidebar and top bar) (`src/layouts/AppShell.tsx`)

| Widget | Status | Needed |
|---|---|---|
| Vol Index sparkline | `[MOCKED / HARDCODED]` | Daily history of the median annualised volatility, e.g. `/forecasts/volatility/summary/history`. The level next to it is live. |
| Trend Divergence sparkline | `[MOCKED / HARDCODED]` | Same history endpoint, or a breadth series. |
| Forecast Health (scored forecasts, hit rate) | `[PARTIAL BACKEND - FALLBACK ACTIVE]` | Live from the scorecard; "Pending" until scored rows exist. |

## Analytics (`src/pages/AnalyticsPage.tsx`)

| Widget | Status | Needed |
|---|---|---|
| 28 engine cards | `[PARTIAL BACKEND - FALLBACK ACTIVE]` | 6 are computed from live data (Regime Detector, Vol Cluster, Momentum Pulse, Volume Profile, Drift Monitor, Anomaly Shield). The other 22 are sample values (marked per card). Needs `GET /analytics/engines/<symbol>`. Model-confidence engines (RF, GB, LSTM, RL) stay `n/a` until a model passes `release_gate`. |
| Probability cone | `[COMPUTED IN BROWSER]` | Built from the stored 5-day 80%/90% ranges, scaled by sqrt(time). A native intraday-path endpoint would replace the scaling. |
| AI Reasoning and verdict | `[COMPUTED IN BROWSER]` | Text is generated from forecast numbers. Verdict is fixed NEUTRAL by design. |

## Predictions (`src/pages/PredictionsPage.tsx`)

| Widget | Status | Needed |
|---|---|---|
| World State: Geo-Macro Pressure | `[MOCKED / HARDCODED]` | `/macro/pressure`. Other 7 cards are live or computed. |
| Futures Compass convictions, Entropy, Geo chips | `[MOCKED / HARDCODED]` | Multi-horizon conviction endpoint. Posture is computed from the live regime mix. |
| AI Model Performance Across Timeframes chart | `[MOCKED / HARDCODED]` | `/forecasts/volatility/scorecard` broken down by horizon (1D to 6M). |
| Top Predictions table | live | Per-horizon targets (15D, 3M, 6M, 1Y) are not shown: only a 5-day range model exists. |

## Portfolio (`src/pages/PortfolioPage.tsx`, `src/pages/portfolio/PortfolioSections.tsx`)

| Widget | Status | Needed |
|---|---|---|
| Capital Intelligence (4 cards) | `[PARTIAL BACKEND - FALLBACK ACTIVE]` | `/portfolio/intelligence-suite` is used when it returns `forecast.horizons`, `survival.score`, `scorecard[]`, `explainability`. Each card falls back to samples independently. |
| Fundamental tab (P/E, P/B, ROCE, ...) | `[MOCKED / HARDCODED]` | `/stocks/<symbol>/fundamentals`. |
| Export PDF | `[COMPUTED IN BROWSER]` | Uses the browser print dialog. A server-rendered report endpoint would replace it. Export Excel is a client-built CSV. |
| Modify purchase lots: edit, delete per lot | not built | The backend models buys and sells as transaction events (no lot edit or delete endpoint). The modal lists lots and records a new buy as "Add Lot". |
| Delete position | not built | Same reason. `DELETE /portfolio/<symbol>` exists but would bypass the ledger. |
| Closed lots in the ledger | not built | `/portfolio/lots` returns open lots only. A `status=all` option would show PARTIAL/CLOSED lots. |
| Sold quantity per lot, matched lots in the sell journal | not built | Expose `matched_lots` and `sold_qty` in `/portfolio/realized-gains`. |
| AI-TAX-OPT method | replaced | Sell modal shows the lowest simulated tax proxy among FIFO/LIFO/HIFO. Recorded sells are FIFO only (locked decision). |
| Edge, Entropy, Kelly %, Confidence, TP, SL, AI action columns | intentionally omitted | No model passes `release_gate`, so the UI shows volatility regime and 5-day range instead. |

## Research (`src/pages/ResearchPage.tsx`)

| Widget | Status | Needed |
|---|---|---|
| Correlated Assets | `[MOCKED / HARDCODED]` | `/market/correlations?symbol=` |
| AI Market Memory: Recall Rate | `[MOCKED / HARDCODED]` | No source defined. Success Rate uses the live scorecard when available, else a sample. |
| AI Console | `[COMPUTED IN BROWSER]` | Rule-based summary of stored forecasts, not a language model. A `POST /research/ask` endpoint would replace it. |
| Timeframe 1D | not built | Needs an intraday bars endpoint. Buttons start at 1W (daily bars). |
| Microphone, search-in-header icons | not built | Not part of any defined feature. |
| Regime Shift Timeline | `[COMPUTED IN BROWSER]` | Derived from daily bars (10-day vol quartiles and 20-day move). |

## News (`src/pages/NewsPage.tsx`)

| Widget | Status | Needed |
|---|---|---|
| Sentiment bar, mood, heatmap | `[PARTIAL BACKEND - FALLBACK ACTIVE]` | Live when articles carry `sentiment` or `sentiment_score`; otherwise articles show "Unrated". |
| Sector Intelligence | `[PARTIAL BACKEND - FALLBACK ACTIVE]` | Shown when articles carry a `sector` field. Needs sector tagging in `news_service`. |

## Alerts (`src/pages/AlertsPage.tsx`)

| Widget | Status | Needed |
|---|---|---|
| Active Alerts table | `[PARTIAL BACKEND - FALLBACK ACTIVE]` | `/alerts` is read. Sample rows appear when it returns none. No create, edit or delete endpoints exist. |

## Stock Analysis modal (`src/components/StockAnalysisModal.tsx`)

| Widget | Status | Needed |
|---|---|---|
| Fundamentals (P/E, EPS, market cap) | `[MOCKED / HARDCODED]` | `/stocks/<symbol>/fundamentals`. |
| Technical indicators, 52W range, volume ratio, key factors | `[COMPUTED IN BROWSER]` | Computed from `/stocks/<symbol>/history`. A server-side `/stocks/<symbol>/technicals` would remove the 1-year download per open. |
| Signal, target, upside, confidence | intentionally omitted | Signal shows NEUTRAL; confidence `n/a`; no target (architecture rule). |

## Stock search (all pages) (`src/components/GlobalSearch.tsx`, `src/data/stockDirectory.ts`)

| Widget | Status | Needed |
|---|---|---|
| Suggestions over all NSE-listed stocks | `[PARTIAL BACKEND - FALLBACK ACTIVE]` | The backend `/search` only covers the 84-stock tracked universe and fetches quotes per row. The UI instead matches against a bundled snapshot (`src/data/stockDirectory.json`): 2,650 NSE equities (`EQUITY_L.csv`) plus BSE equities from the Zerodha instruments dump, 6,157 symbols in total, including about 3,500 BSE-only names. BSE debt, mutual-fund and T-bill rows were filtered out by name, so a few non-equity entries may remain. Search also accepts a BSE scrip code. Needs a backend `/search` over the full NSE and BSE listing so the snapshot can be dropped and refreshed automatically. |
| BSE-only stocks |  not available | Price, history and forecasts exist only for the 84 tracked NSE stocks. A BSE-only pick opens the modal with the empty states. Needs BSE (`.BO`) history in the market-data provider chain. |
| Data for stocks outside the tracked universe | not available | Picking such a stock opens the modal with only what the history endpoint returns. Forecasts and ranges exist only for tracked stocks. |

## Profile and settings (`src/pages/SettingsPage.tsx`, `src/state/profile.ts`)

| Widget | Status | Needed |
|---|---|---|
| Profile photo | `[PARTIAL BACKEND - FALLBACK ACTIVE]` | Stored in this browser only (localStorage, per user id), so it does not follow the user to another device. Putting it in Supabase `user_metadata` would add it to every access token. Needs a Supabase Storage bucket (`avatars`, RLS by user id) and a `profiles` table; both are migrations. |
| Full name and phone | live | Saved in Supabase `user_metadata` through `auth.updateUser`. |

## Dashboard amounts (added)

| Widget | Status | Needed |
|---|---|---|
| Index points change | `[PARTIAL BACKEND - FALLBACK ACTIVE]` | Live `change`/`change_points` from `/dashboard` `live_indices` when present; otherwise derived from the percent change. |
| FX, bullion and crypto amounts | `[MOCKED / HARDCODED]` | Same endpoints as their cards (`/market/fx`, `/market/commodities`, `/market/crypto`) must return rate or price plus absolute change. |
| Top Stocks price and change | `[PARTIAL BACKEND - FALLBACK ACTIVE]` | From `/stocks`; shown only when the provider returned `current_price` and `change_percent`, else the last stored close is used with no change line. |

## Removed from the old UI on purpose

- Standalone **Stocks** page (merged into the modal, Research and Analytics).
- Theme and accent picker (the reference is a single dark theme).
- Preloader and BootScreen (the shell renders immediately; each widget shows its own loading state).
- Signal Consensus table (UP/DOWN direction) and BUY/SELL/HOLD columns: direction is not modelled.
- "AI Self-Learning" and "Auto-Rebalance" sidebar cards: no such features exist.
