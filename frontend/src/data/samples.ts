/**
 * Sample data for widgets whose backend endpoint does not exist yet (or is empty).
 * Every consumer must show the "Sample" tag. See FRONTEND_BACKEND_GAPS.md for the endpoint that replaces each block.
 */

export type SampleIndex = { key: string; label: string; aliases: string[]; value: number; pct: number }

export const SAMPLE_INDICES: SampleIndex[] = [
  { key: 'nifty', label: 'NIFTY 50', aliases: ['nifty50', 'nsei', 'niftyfifty'], value: 24315, pct: 0.62 },
  { key: 'bank', label: 'BANK NIFTY', aliases: ['banknifty', 'nsebank', 'niftybank'], value: 52148, pct: -0.34 },
  { key: 'sensex', label: 'SENSEX', aliases: ['sensex', 'bsesn'], value: 80242, pct: 0.58 },
  { key: 'spx', label: 'S&P 500', aliases: ['sp500', 'gspc', 'spx'], value: 5614, pct: 0.44 },
  { key: 'dow', label: 'DOW JONES', aliases: ['dowjones', 'dji'], value: 41985, pct: -0.12 },
  { key: 'nasdaq', label: 'NASDAQ', aliases: ['nasdaq', 'ixic', 'nasdaqcomposite'], value: 18003, pct: 0.81 },
]

export const SAMPLE_FX = [
  { pair: 'USD/INR', rate: 83.42, move: 0.12, note: 'Firm' },
  { pair: 'EUR/INR', rate: 90.86, move: -0.21, note: 'Soft' },
  { pair: 'GBP/INR', rate: 108.1, move: 0.08, note: 'Firm' },
  { pair: 'JPY/INR', rate: 0.55, move: -0.33, note: 'Soft' },
  { pair: 'AED/INR', rate: 22.71, move: 0.02, note: 'Flat' },
]

export const SAMPLE_BULLION = [
  { name: 'Gold', price: 2648.4, move: 0.41 },
  { name: 'Silver', price: 31.22, move: -0.18 },
  { name: 'Brent Crude', price: 74.9, move: 0.66 },
  { name: 'Natural Gas', price: 2.71, move: -1.12 },
  { name: 'Copper', price: 4.18, move: 0.27 },
]

export const SAMPLE_RATES = [
  { name: 'RBI Repo', rate: 6.5, trend: 'Hold' },
  { name: 'US Fed', rate: 4.75, trend: 'Cut' },
  { name: 'ECB', rate: 3.25, trend: 'Cut' },
  { name: 'BoE', rate: 4.75, trend: 'Hold' },
  { name: 'BoJ', rate: 0.25, trend: 'Tightening' },
]

export const SAMPLE_CRYPTO = [
  { symbol: 'BTC', price: 67420, move: 1.84 },
  { symbol: 'ETH', price: 2610, move: 0.92 },
  { symbol: 'SOL', price: 158.4, move: -2.1 },
  { symbol: 'XRP', price: 0.54, move: 0.3 },
  { symbol: 'BNB', price: 592, move: -0.45 },
]

export const SAMPLE_SCENARIOS = [
  { id: 'oil', name: 'Oil Shock +20%', icon: 'fa-arrow-trend-up', color: '#4ade80', multiplier: 1.3 },
  { id: 'fed', name: 'Fed Hike 25bps', icon: 'fa-wave-square', color: '#60a5fa', multiplier: 1.15 },
  { id: 'war', name: 'War Escalation', icon: 'fa-skull-crossbones', color: '#f87171', multiplier: 1.6 },
]

export const SAMPLE_CORRELATED = [
  { label: 'TECH', pct: 78 },
  { label: 'ENERGY', pct: 42 },
  { label: 'VOLATILITY', pct: -63 },
]

export const SAMPLE_FORECAST_VS_REALISED = {
  monthly: {
    labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul'],
    forecast: [1.52, 1.61, 1.74, 1.58, 1.83, 1.69, 1.77],
    realised: [1.47, 1.66, 1.69, 1.63, 1.74, 1.72, 1.71],
  },
  weekly: {
    labels: ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7'],
    forecast: [1.44, 1.51, 1.62, 1.66, 1.7, 1.64, 1.73],
    realised: [1.41, 1.55, 1.58, 1.69, 1.66, 1.68, 1.7],
  },
}

export const SAMPLE_INDEX_SPARK = [20, 22, 19, 25, 23, 27, 24, 26, 25, 25.9]
export const SAMPLE_DIVERGENCE_SPARK = [3, 5, 4, 7, 6, 8, 7, 9]

export const SAMPLE_HIT_RATE_BY_HORIZON = {
  labels: ['1D', '5D', '15D', '1M', '3M', '6M'],
  hitRate: [79.2, 80.6, 78.4, 77.9, 76.1, 74.8],
  count: [1240, 1180, 960, 720, 410, 220],
}

export const SAMPLE_ALERTS = [
  { symbol: 'RELIANCE', condition: 'Price above', target: 3000, current: 2912.4, triggered: false },
  { symbol: 'INFY', condition: 'Price below', target: 1500, current: 1534.1, triggered: false },
  { symbol: 'HDFCBANK', condition: '5D expected vol above', target: 2.5, current: 2.7, triggered: true },
  { symbol: 'TCS', condition: 'Price above', target: 4200, current: 4088.8, triggered: false },
]

export const SAMPLE_NEWS = [
  { title: 'Banking stocks lead the session as credit growth data surprises on the upside', source: 'Market Wire', sentiment: 'positive', score: 0.72, sector: 'Banking', why: 'Credit growth feeds loan-book expansion and margins for large lenders.' },
  { title: 'IT majors hold steady ahead of quarterly guidance updates', source: 'Market Wire', sentiment: 'neutral', score: 0.05, sector: 'IT', why: 'Guidance changes tend to move the whole sector at once.' },
  { title: 'Crude oil edges higher on supply concerns, energy names firm', source: 'Market Wire', sentiment: 'positive', score: 0.38, sector: 'Energy', why: 'Higher crude lifts upstream earnings but raises input costs elsewhere.' },
  { title: 'FMCG volumes soften as rural demand stays uneven', source: 'Market Wire', sentiment: 'negative', score: -0.41, sector: 'FMCG', why: 'Volume softness limits operating leverage for staples makers.' },
]

/** The 28 engine cards on the Analytics cockpit. `live` ones are overwritten with computed values. */
export type EngineSample = { name: string; value: string; status: 'NOMINAL' | 'OK' | 'SAFE' | 'CAUTION' | 'WARNING' | 'UNKNOWN'; live?: string }

export const ENGINE_SAMPLES: EngineSample[] = [
  { name: 'Fear Index', value: '34', status: 'OK' },
  { name: 'Greed Index', value: '61', status: 'NOMINAL' },
  { name: 'Fatigue Engine', value: 'Low', status: 'SAFE' },
  { name: 'Panic Monitor', value: 'Stable', status: 'SAFE' },
  { name: 'Euphoria Scan', value: '0.42', status: 'OK' },
  { name: 'Complacency Shield', value: 'Active', status: 'NOMINAL' },
  { name: 'Caution Radar', value: '0.38', status: 'CAUTION' },
  { name: 'RF Ensemble', value: 'n/a', status: 'UNKNOWN' },
  { name: 'GB Booster', value: 'n/a', status: 'UNKNOWN' },
  { name: 'LSTM Neural', value: 'n/a', status: 'UNKNOWN' },
  { name: 'Risk Agent', value: 'Resilient', status: 'OK' },
  { name: 'RL Optimizer', value: 'n/a', status: 'UNKNOWN' },
  { name: 'Meta Weighter', value: '0.71', status: 'NOMINAL' },
  { name: 'Consensus Driver', value: 'Neutral', status: 'OK' },
  { name: 'Regime Detector', value: '--', status: 'UNKNOWN', live: 'regime' },
  { name: 'Vol Cluster', value: '--', status: 'UNKNOWN', live: 'volcluster' },
  { name: 'Momentum Pulse', value: '--', status: 'UNKNOWN', live: 'momentum' },
  { name: 'Volume Profile', value: '--', status: 'UNKNOWN', live: 'volume' },
  { name: 'Liquidity Stress', value: 'Risk-on', status: 'OK' },
  { name: 'Drift Monitor', value: '--', status: 'UNKNOWN', live: 'drift' },
  { name: 'Anomaly Shield', value: '--', status: 'UNKNOWN', live: 'anomaly' },
  { name: 'Hyper Foresight', value: 'n/a', status: 'UNKNOWN' },
  { name: 'World Simulator', value: 'Idle', status: 'NOMINAL' },
  { name: 'Governance Hub', value: 'Pass', status: 'OK' },
  { name: 'Asset Memory', value: 'Stored', status: 'NOMINAL' },
  { name: 'Macro Pressure', value: '0.44', status: 'CAUTION' },
  { name: 'Hypothesis Gen', value: 'Idle', status: 'NOMINAL' },
  { name: 'Debate Resolver', value: '0.18', status: 'OK' },
]

export const SAMPLE_FUNDAMENTALS = { pe: 24.8, pb: 3.6, roce: 18.2, de: 0.42, dividend: 12.5, yield: 1.1, faceValue: 10, marketCap: '₹ 4.2 L Cr', roe: 16.4, eps: 112.4 }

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
