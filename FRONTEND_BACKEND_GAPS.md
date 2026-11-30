# Frontend / backend gaps
What is still not backed by a live endpoint after the backend build-out. Items are listed by page. A widget that is not listed reads live data.
Status labels:
- `[LIVE]`: backed by a live endpoint (verified with a read-only run against the real providers on 2026-11-30, unless noted).
- `[SAMPLE]`: placeholder values with the small purple **Sample** tag. Only the items under "Still sample" use it.
- `[NOT BUILT]`: no backend and no UI.
- `[COMPUTED IN BROWSER]`: no data gap, the calculation runs client-side.

## Before it shows real data (owner steps)
1. Apply migration `supabase/migrations/20261201_user_alerts.sql` in the Supabase SQL editor **before** deploying (Alerts page).
2. Optional: set `FRED_API_KEY` on Render (free key at fred.stlouisfed.org) for the Fed, ECB, BoE and BoJ policy rates.
3. Optional: edit `backend/reference/policy_rates.json` with the current RBI repo rate, its date and trend (no free API exists for it).
4. Forecast-backed widgets (Forecast vs Reality, Vol Index sparkline, hit rate, regime) fill in as the daily workflows run. They need stored forecasts, and scored ones need 5 more trading days.

## Now live
| Widget | Endpoint |
|---|---|
| Market Indices (6 slots, with points and percent) | `/dashboard` `live_indices`, `/market/indices` |
| Top FX Pairs, Bullion & Commodities, Crypto | `/market/fx`, `/market/commodities`, `/market/crypto` |
| Interest Rates | `/market/rates` (US yields from Yahoo; policy rates from FRED and the RBI file; rows without a source are hidden, never invented) |
| Forecast vs Reality chart | `/forecasts/volatility/scorecard/history?bucket=week\|month` |
| Vol Index and Trend Divergence sparklines | `/forecasts/volatility/summary/history` (median annualised volatility and the spread between calmer and more volatile stocks) |
| Scenario Lab | `/scenarios`, `/scenarios/<id>/stress`. The multipliers are stated assumptions and the card says so |
| Macro Pressure (Predictions) | `/macro/pressure`: percentile composite of India VIX, US VIX, dollar index, Brent, USD/INR and US 10-year. Market stress only, no geopolitical feed |
| AI Model Performance across timeframes | `by_horizon` in `/forecasts/volatility/scorecard`. Only the 5-day horizon exists |
| Futures Compass | Regime mix bars and entropy are computed from live forecasts. Conviction scores were removed because direction is not modelled |
| Analytics: 28 engine cards | `/analytics/engines/<symbol>`. 19 computed or system facts; 9 model engines (RF, GB, LSTM, RL, Meta Weighter, Consensus Driver, Hyper Foresight, Hypothesis Gen, Debate Resolver) show `n/a` because no model passes `release_gate` |
| Fundamentals (modal, Portfolio tab) | `/stocks/<symbol>/fundamentals` (Yahoo). ROCE and face value are not published for Indian listings and show `n/a` |
| Technicals | `/stocks/<symbol>/technicals` (server copy; the modal still computes in the browser) |
| Correlated Assets | `/market/correlations?symbol=` (1 year of daily returns against sectors, indices, oil, gold, rupee, India VIX and peers) |
| Portfolio Capital Intelligence | `/portfolio/intelligence-suite`: portfolio volatility from stored forecasts and return correlations, zero-drift ranges for 30D, 90D and 1Y, survival score, stress by scenario, concentration governance. Falls back to samples only when no holding has a stored forecast |
| Lots: closed lots, sold qty | `/portfolio/lots?status=all` adds `sold_quantity` and `lot_status` |
| Sell journal: matched lots | `/portfolio/realized-gains` adds `matched_lots` and `sold_qty` per row |
| News sentiment, heatmap, Sector Intelligence | `/news/market` articles carry `sentiment`, `sentiment_score`, `sector`, `related_symbols`. Scoring is a keyword method over the headline (`sentiment_method`), coarse by design |
| Alerts (create, pause, delete, live evaluation) | `GET/POST /alerts`, `PUT/DELETE /alerts/<id>`. Needs sign-in and the migration above |
| Search over all NSE and BSE stocks | `/search` and `/stocks/<symbol>` use `backend/reference/stock_directory.json` (6,157 listings). Refresh with `scripts/refresh_stock_directory.py` |
| Stocks outside the tracked universe | Quote, history, fundamentals, technicals and correlations work through Yahoo. BSE-only names fall back to the scrip code (`511122.BO`). Forecasts and ranges exist only for tracked stocks |

## Still sample
| Widget | Why |
|---|---|
| Portfolio Capital Intelligence (4 cards) | Sample values appear only when the server has no stored forecast for any holding |
| Market index slots the provider did not return | Dashed border and `*` |

## Not built
| Item | Reason |
|---|---|
| Edit or delete a purchase lot, delete a position | Buys and sells are ledger events. `DELETE /portfolio/<symbol>` would bypass the ledger |
| AI Market Memory: Recall Rate | No source is defined. The card shows forecasts scored and the 80% hit rate |
| Timeframe 1D (intraday bars) | Needs an intraday endpoint |
| Profile photo in Supabase Storage | Needs a `profiles` table and an `avatars` bucket (two migrations) plus upload code. The photo stays in this browser |
| Server-rendered PDF export | The browser print dialog is used. Excel export is a client-built CSV |
| `POST /research/ask` | The AI Console is a rule-based summary in the browser |
| Edge, Entropy, Kelly %, Confidence, TP, SL, AI action columns | Intentionally omitted: no model passes `release_gate` |
| AI-TAX-OPT method | Replaced by the lowest simulated tax proxy among FIFO, LIFO and HIFO. Recorded sells are FIFO only |

## Removed from the old UI on purpose
- Standalone **Stocks** page (merged into the modal, Research and Analytics).
- Theme and accent picker, preloader and BootScreen.
- Signal Consensus table (UP/DOWN direction) and BUY/SELL/HOLD columns: direction is not modelled.
- "AI Self-Learning" and "Auto-Rebalance" sidebar cards: no such features exist.
