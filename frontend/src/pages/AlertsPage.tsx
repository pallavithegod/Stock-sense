import { useMemo } from 'react'
import { CardTitle, Loading, PageHeader, SampleTag, Stat } from '../components/ui'
import { SAMPLE_ALERTS } from '../data/samples'
import { useAlertsQuery } from '../query/sharedQueries'
import { useSelection } from '../state/SelectionContext'
import { cx, formatNumber } from '../utils/format'

type Row = { symbol: string; condition: string; target?: number; current?: number; triggered: boolean }

export function AlertsPage() {
  const alerts = useAlertsQuery()
  const { openAnalysis } = useSelection()
  const payload = alerts.data?.data
  const live = useMemo<Row[]>(
    () =>
      (payload?.alerts ?? []).map((item) => ({
        symbol: String(item.symbol ?? '--'),
        condition: String(item.condition ?? item.message ?? '--'),
        target: typeof item.target_value === 'number' ? item.target_value : undefined,
        current: typeof item.current_value === 'number' ? item.current_value : undefined,
        triggered: Boolean(item.triggered),
      })),
    [payload],
  )
  const sample = !live.length && !alerts.loading
  const rows: Row[] = sample ? SAMPLE_ALERTS : live
  const triggered = rows.filter((row) => row.triggered).length

  return (
    <>
      <PageHeader title="Smart Alerts" subtitle="Price and volatility conditions you are watching." actions={sample ? <SampleTag detail="No alerts are stored for this account yet, so sample rows are shown." /> : undefined} />
      <div className="metric-trio">
        <div className="card"><Stat label="Active alerts" value={rows.length - triggered} /></div>
        <div className="card"><Stat label="Triggered" tone={triggered ? 'warn' : undefined} value={triggered} /></div>
        <div className="card"><Stat label="Watching" value={new Set(rows.map((row) => row.symbol)).size} sub="symbols" /></div>
      </div>
      <div className="card">
        <CardTitle icon="fa-bolt" color="#f0c040">Active Alerts</CardTitle>
        {alerts.loading && !rows.length ? <Loading>Loading alerts...</Loading> : (
          <div className="table-wrap">
            <table className="data-table data-table--wide">
              <caption className="sr-only">Active alerts</caption>
              <thead><tr><th>Symbol</th><th>Condition</th><th>Target</th><th>Current</th><th>Status</th></tr></thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr className="row-click" key={`${row.symbol}-${index}`} onClick={() => openAnalysis(row.symbol)}>
                    <td className="sym sym-t">{row.symbol}</td>
                    <td>{row.condition}</td>
                    <td>{row.target === undefined ? '--' : formatNumber(row.target)}</td>
                    <td>{row.current === undefined ? '--' : formatNumber(row.current)}</td>
                    <td><span className={cx('sbadge', row.triggered ? 'sbadge-s' : 'sbadge-b')}>{row.triggered ? 'TRIGGERED' : 'ACTIVE'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )
}
