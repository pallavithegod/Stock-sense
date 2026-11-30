import { useState } from 'react'
import type { FormEvent } from 'react'
import { createAlert, deleteAlert, setAlertActive } from '../api/market'
import type { NewAlert } from '../api/market'
import { useAuth } from '../auth/useAuth'
import { GlobalSearch } from '../components/GlobalSearch'
import { CardTitle, Loading, PageHeader, Stat } from '../components/ui'
import { useUserAlertsQuery } from '../data/useMarket'
import { invalidateQueries } from '../query/useQuery'
import { useSelection } from '../state/SelectionContext'
import { cx, formatNumber } from '../utils/format'

const CONDITIONS: Array<{ code: NewAlert['condition']; label: string; unit: string }> = [
  { code: 'price_above', label: 'Price above', unit: '₹' },
  { code: 'price_below', label: 'Price below', unit: '₹' },
  { code: 'vol_above', label: '5D expected vol above', unit: '%' },
  { code: 'vol_below', label: '5D expected vol below', unit: '%' },
]

export function AlertsPage() {
  const { user } = useAuth()
  const alerts = useUserAlertsQuery(user?.id)
  const { openAnalysis, navigate } = useSelection()
  const [symbol, setSymbol] = useState('')
  const [condition, setCondition] = useState<NewAlert['condition']>('price_above')
  const [target, setTarget] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const payload = alerts.data?.data
  const rows = payload?.alerts ?? []
  const triggered = rows.filter((row) => row.triggered).length
  const signedOut = !user || payload?.status === 'signin_required'
  const unit = CONDITIONS.find((item) => item.code === condition)?.unit ?? ''

  const refresh = () => {
    invalidateQueries(['alerts'])
    alerts.refetch()
  }
  async function run(action: () => Promise<unknown>) {
    setFormError(null)
    try {
      await action()
      refresh()
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'The request failed.')
    }
  }
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = Number(target)
    if (!symbol) return setFormError('Pick a stock first.')
    if (!Number.isFinite(value) || value <= 0) return setFormError('Enter a target greater than zero.')
    setSaving(true)
    await run(async () => {
      await createAlert({ symbol, condition, target: value })
      setTarget('')
    })
    setSaving(false)
  }

  return (
    <>
      <PageHeader title="Smart Alerts" subtitle="Price and volatility conditions you are watching. Checked each time this page loads." />
      <div className="metric-trio">
        <div className="card"><Stat label="Active alerts" value={signedOut ? '--' : rows.filter((row) => row.active && !row.triggered).length} /></div>
        <div className="card"><Stat label="Triggered" tone={triggered ? 'warn' : undefined} value={signedOut ? '--' : triggered} /></div>
        <div className="card"><Stat label="Watching" value={signedOut ? '--' : new Set(rows.map((row) => row.symbol)).size} sub="symbols" /></div>
      </div>

      {signedOut ? (
        <div className="card">
          <CardTitle icon="fa-bolt" color="#f0c040">Active Alerts</CardTitle>
          <Loading>Sign in to create and see your alerts.</Loading>
          <button className="btn btn--primary" onClick={() => navigate('portfolio')} type="button">Sign in</button>
        </div>
      ) : (
        <>
          <div className="card">
            <CardTitle icon="fa-plus" color="#4fd1c5">New alert</CardTitle>
            <form className="form-grid" onSubmit={onSubmit}>
              <label>Stock
                <GlobalSearch onSelect={(stock) => setSymbol(stock.symbol.replace(/\.(NS|BO)$/i, '').toUpperCase())} placeholder={symbol || 'Search a tracked stock...'} />
              </label>
              <label>Condition
                <select onChange={(event) => setCondition(event.target.value as NewAlert['condition'])} value={condition}>
                  {CONDITIONS.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
                </select>
              </label>
              <label>Target ({unit})
                <input min="0" onChange={(event) => setTarget(event.target.value)} required step="any" type="number" value={target} />
              </label>
              <div className="form-actions"><button className="btn btn--primary" disabled={saving} type="submit">{saving ? 'Saving...' : 'Add alert'}</button></div>
            </form>
            {symbol ? <p className="panel-note">Selected: {symbol}. Alerts work for the tracked stocks that have stored forecasts.</p> : null}
            {formError ? <p className="form-error" role="alert">{formError}</p> : null}
          </div>

          <div className="card">
            <CardTitle icon="fa-bolt" color="#f0c040">Active Alerts</CardTitle>
            {alerts.loading && !rows.length ? <Loading>Loading alerts...</Loading> : payload?.status === 'unavailable' || alerts.error ? (
              <Loading>{payload?.reason ?? alerts.error} <button className="btn btn--xs" onClick={() => alerts.refetch()} type="button">Retry</button></Loading>
            ) : !rows.length ? <Loading>No alerts yet. Add one above.</Loading> : (
              <div className="table-wrap">
                <table className="data-table data-table--wide">
                  <caption className="sr-only">Active alerts</caption>
                  <thead><tr><th>Symbol</th><th>Condition</th><th>Target</th><th>Current</th><th>Status</th><th>Actions</th></tr></thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.id}>
                        <td className="sym sym-t row-click" onClick={() => openAnalysis(row.symbol)}>{row.symbol}</td>
                        <td>{row.condition}</td>
                        <td>{formatNumber(row.target_value)}</td>
                        <td>{row.current_value === null ? '--' : formatNumber(row.current_value)}</td>
                        <td><span className={cx('sbadge', row.triggered ? 'sbadge-s' : row.active ? 'sbadge-b' : 'sbadge-h')}>{row.triggered ? 'TRIGGERED' : row.active ? 'ACTIVE' : 'PAUSED'}</span></td>
                        <td>
                          <button className="btn btn--xs" onClick={() => run(() => setAlertActive(row.id, !row.active))} type="button">{row.active ? 'Pause' : 'Resume'}</button>{' '}
                          <button aria-label={`Delete alert for ${row.symbol}`} className="btn btn--xs" onClick={() => run(() => deleteAlert(row.id))} type="button">Delete</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </>
  )
}
