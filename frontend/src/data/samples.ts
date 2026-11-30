/**
 * Placeholder values for the few widgets that still have no live source. Every consumer must show the "Sample" tag.
 * See FRONTEND_BACKEND_GAPS.md. All other widgets read their numbers from the backend.
 */
export type SampleIndex = { key: string; label: string; aliases: string[]; value: number; pct: number }

/** Shown, with a dashed border and `*`, only for an index the provider did not return. */
export const SAMPLE_INDICES: SampleIndex[] = [
  { key: 'nifty', label: 'NIFTY 50', aliases: ['nifty50', 'nsei', 'niftyfifty'], value: 24315, pct: 0.62 },
  { key: 'bank', label: 'BANK NIFTY', aliases: ['banknifty', 'nsebank', 'niftybank'], value: 52148, pct: -0.34 },
  { key: 'sensex', label: 'SENSEX', aliases: ['sensex', 'bsesn'], value: 80242, pct: 0.58 },
  { key: 'spx', label: 'S&P 500', aliases: ['sp500', 'gspc', 'spx'], value: 5614, pct: 0.44 },
  { key: 'dow', label: 'DOW JONES', aliases: ['dowjones', 'dji'], value: 41985, pct: -0.12 },
  { key: 'nasdaq', label: 'NASDAQ', aliases: ['nasdaq', 'ixic', 'nasdaqcomposite'], value: 18003, pct: 0.81 },
]

/** Portfolio Capital Intelligence cards, used only while the server has no stored forecast for the holdings. */
export const SAMPLE_INTELLIGENCE = {
  forecast: { expectedMove90: 2.4, p05_30: -6.1, p95_30: 7.3, p05_1y: -18.5, p95_1y: 31.2, survival90: 96.8, drawdownRisk: 12.4 },
  survival: { score: 82, depletion: 0.6, drift: 'Low', highDrift: 0, moderateDrift: 2, worstScenario: 'Market -20%', worstDrawdown: -17.8, governance: 'PASS' },
  scorecard: [
    { module: 'Volatility', cal: 0.91, drift: 'Low', status: 'OK' },
    { module: 'Allocation', cal: 0.84, drift: 'Low', status: 'OK' },
    { module: 'Drawdown', cal: 0.78, drift: 'Moderate', status: 'WATCH' },
  ],
  explainability: { stance: 'Balanced', reasons: ['Holdings are spread across sectors.', 'Most positions sit in low or moderate volatility regimes.', 'No single holding dominates portfolio value.'], alerts: ['None'] },
}
