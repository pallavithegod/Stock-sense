import { useAlertsQuery } from '../../query/sharedQueries'
import { statusFromProvenance } from '../../utils/dataStatus'
import { formatNumber } from '../../utils/format'
import { formatRangePct } from '../../utils/rangeFormat'
import { SourceTag } from '../SourceTag'
import { useForecastRows } from '../useForecastRows'

export function AlertsTab() {
  const alerts = useAlertsQuery()
  const { rows, status: forecastStatus, predictions } = useForecastRows()
  const items = alerts.data?.data.alerts ?? []
  const alertsStatus = items.length ? statusFromProvenance(alerts.data?.meta?.provenance) : 'unavailable'
  const watch = rows
    .filter((row) => row.forecast && row.risk?.toLowerCase().startsWith('elevated'))
    .sort((a, b) => (b.forecast?.expectedVolatilityPct ?? 0) - (a.forecast?.expectedVolatilityPct ?? 0))
    .slice(0, 15)

  return (
    <div className="tab-content active" id="alerts">
      <h2 style={{ color: 'var(--electric-red)', marginBottom: '2rem' }}>Smart Alerts</h2>
      <div id="alertsContent">
        <div className="tab-section">
          <h3>
            Active Alerts
            <SourceTag detail="The alert service exists but has no rule engine yet, so it never returns alerts." status={alertsStatus} />
          </h3>
          <div className="table-card">
            <div id="alertsTableContent">
              {alerts.loading ? (
                <p style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>Loading active alerts...</p>
              ) : alerts.error && !alerts.data ? (
                <p style={{ textAlign: 'center', color: 'var(--electric-red)', padding: '1.5rem' }}>Unable to load alerts right now.</p>
              ) : !items.length ? (
                <p style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '1.5rem' }}>
                  No active alerts. Price alerts are not available yet.
                </p>
              ) : (
                <table>
                  <caption className="nx-sr-only">Active alerts</caption>
                  <thead>
                    <tr>
                      <th>Symbol</th>
                      <th>Condition</th>
                      <th>Target</th>
                      <th>Current</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((alert, index) => (
                      <tr key={`${alert.symbol ?? 'alert'}-${index}`}>
                        <td>{alert.symbol || '-'}</td>
                        <td>{String(alert.condition || '-').toUpperCase()}</td>
                        <td>₹{Number(alert.target_value || 0).toFixed(2)}</td>
                        <td>₹{Number(alert.current_value || 0).toFixed(2)}</td>
                        <td className={alert.triggered ? 'text-danger' : 'text-success'}>{alert.triggered ? 'TRIGGERED' : 'ACTIVE'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>

        <div className="tab-section nx-current-section">
          <h3>
            Volatility Watchlist
            <SourceTag detail="Stocks in the top third of forecast 5-day volatility. A heads-up that larger moves are likely, in either direction." status={watch.length ? forecastStatus : 'unavailable'} />
          </h3>
          <div className="table-card">
            {watch.length ? (
              <table>
                <caption className="nx-sr-only">Stocks with elevated forecast volatility</caption>
                <thead>
                  <tr>
                    <th>Symbol</th>
                    <th>Expected Move</th>
                    <th>80% Range</th>
                    <th>Forecast Date</th>
                  </tr>
                </thead>
                <tbody>
                  {watch.map((row) => (
                    <tr key={row.symbol}>
                      <td>{row.symbol}</td>
                      <td>±{formatNumber(row.forecast?.expectedVolatilityPct)}%</td>
                      <td>{formatRangePct(row.forecast?.lowPct, row.forecast?.highPct)}</td>
                      <td>{row.asOf ?? '--'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '1.5rem' }}>
                {predictions.loading ? 'Loading forecasts…' : 'No elevated-volatility stocks in the latest forecasts.'}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
