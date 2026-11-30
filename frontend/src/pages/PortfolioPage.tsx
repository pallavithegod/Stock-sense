import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { createPortfolioPosition, recordPortfolioSell, simulatePortfolioSell } from '../api/portfolio'
import { PageHeader } from '../components/ui'
import { useAuth } from '../auth/useAuth'
import { useIntel } from '../data/useIntel'
import { invalidateQueries } from '../query/useQuery'
import { useSelection } from '../state/SelectionContext'
import { marketSession } from '../utils/marketClock'
import { AddPositionCard, AllocationCard, ExecutionCard, HoldingDetail, HoldingsTable, IntelligenceCards, LotsModal, SellModal, SummaryCards } from './portfolio/PortfolioSections'
import {
  emptyPositionForm,
  emptySellForm,
  firstNumber,
  payloadFromForm,
  positionAverage,
  positionPnl,
  positionQuantity,
  positionValue,
  sellPayloadFromForm,
} from './portfolio/portfolioView'
import type { FieldErrors, PositionForm, SellForm } from './portfolio/portfolioView'
import { usePortfolioQueries } from './portfolio/usePortfolioQueries'
import type { PortfolioPosition } from '../types/portfolio'

function newKey() {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

const norm = (symbol: string) => symbol.toUpperCase().replace(/\.(NS|BO)$/, '')

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

export function PortfolioPage() {
  const intel = useIntel()
  const { user } = useAuth()
  const { openAnalysis } = useSelection()
  const [expanded, setExpanded] = useState('')
  const [modal, setModal] = useState<{ type: 'sell' | 'lots'; symbol: string } | null>(null)
  const [buyKey, setBuyKey] = useState(newKey)
  const [sellKey, setSellKey] = useState(newKey)
  const [lotKey, setLotKey] = useState(newKey)
  const [positionForm, setPositionForm] = useState<PositionForm>(emptyPositionForm)
  const [lotForm, setLotForm] = useState<PositionForm>(emptyPositionForm)
  const [sellForm, setSellForm] = useState<SellForm>(emptySellForm)
  const [positionErrors, setPositionErrors] = useState<FieldErrors<keyof PositionForm>>({})
  const [sellErrors, setSellErrors] = useState<FieldErrors<keyof SellForm>>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [sellResult, setSellResult] = useState<Record<string, unknown> | null>(null)

  const queries = usePortfolioQueries(expanded || (modal?.symbol ?? ''))
  const { portfolio, lots, realized, taxSummary, intelligence } = queries
  const positions = useMemo(() => portfolio.data?.positions ?? [], [portfolio.data])
  const metrics = portfolio.data?.account_metrics ?? {}
  const rowMap = useMemo(() => new Map(intel.rows.map((row) => [row.symbol, row])), [intel.rows])
  const sectorOf = (symbol: string) => intel.directory.get(norm(symbol))?.sector ?? 'Other'

  const totalValue = firstNumber(metrics, ['total_value', 'portfolio_value', 'current_value']) ?? positions.reduce((sum, p) => sum + (positionValue(p) ?? 0), 0)
  const totalPnl = firstNumber(metrics, ['total_pnl', 'unrealized_pnl', 'pnl']) ?? positions.reduce((sum, p) => sum + (positionPnl(p) ?? 0), 0)
  const totalCost = firstNumber(metrics, ['total_cost', 'invested_value', 'total_invested']) ?? positions.reduce((sum, p) => sum + (positionAverage(p) ?? 0) * (positionQuantity(p) ?? 0), 0)
  const pnlPercent = totalCost ? (totalPnl / totalCost) * 100 : undefined

  const options = useMemo(() => {
    const list = (intel.universe.data?.data ?? []).map((stock) => ({ symbol: stock.symbol, name: stock.name, sector: stock.sector }))
    for (const position of positions) if (!list.some((item) => item.symbol === norm(position.symbol))) list.push({ symbol: norm(position.symbol), name: undefined, sector: 'Other' })
    return list
  }, [intel.universe.data, positions])

  function validate<T extends string>(values: Record<T, number | string>, labels: Record<T, string>) {
    const errors: FieldErrors<T> = {}
    for (const key of Object.keys(labels) as T[]) {
      const value = values[key]
      if (key === 'symbol' ? !value : !Number.isFinite(Number(value)) || Number(value) <= 0) errors[key] = key === 'symbol' ? 'Choose a stock.' : `${labels[key]} must be greater than zero.`
    }
    return errors
  }

  async function submitBuy(form: PositionForm, key: string, onDone: () => void, setErrors?: (e: FieldErrors<keyof PositionForm>) => void) {
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      const payload = payloadFromForm(form)
      const errors = validate({ symbol: payload.symbol, quantity: payload.quantity, avgPrice: payload.avg_price }, { symbol: 'Symbol', quantity: 'Quantity', avgPrice: 'Average price' })
      setErrors?.(errors)
      if (Object.keys(errors).length) throw new Error('Choose a stock, then enter quantity and buy price.')
      await createPortfolioPosition({ ...payload, idempotency_key: key })
      setMessage(`BUY recorded for ${payload.symbol}.`)
      onDone()
      invalidateQueries(['portfolio'])
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Portfolio save failed.')
    } finally {
      setSaving(false)
    }
  }

  function onAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void submitBuy(positionForm, buyKey, () => { setBuyKey(newKey()); setPositionForm(emptyPositionForm) }, setPositionErrors)
  }

  function onAddLot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void submitBuy({ ...lotForm, symbol: modal?.symbol ?? '' }, lotKey, () => { setLotKey(newKey()); setLotForm(emptyPositionForm) })
  }

  function sellChecked() {
    const payload = sellPayloadFromForm(sellForm)
    const errors = validate({ symbol: payload.symbol, quantity: payload.quantity, sellPrice: payload.sell_price }, { symbol: 'Symbol', quantity: 'Quantity', sellPrice: 'Sell price' })
    setSellErrors(errors)
    if (Object.keys(errors).length) throw new Error('Choose a holding, then enter quantity and sell price.')
    return payload
  }

  async function onSimulate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    setSellResult(null)
    try {
      setSellResult(await simulatePortfolioSell(sellChecked()))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Sell simulation failed.')
    } finally {
      setSaving(false)
    }
  }

  async function onRecordSale() {
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      const payload = sellChecked()
      await recordPortfolioSell({ ...payload, idempotency_key: sellKey })
      setMessage(`FIFO SELL recorded for ${payload.symbol}.`)
      setSellKey(newKey())
      setSellResult(null)
      setModal(null)
      invalidateQueries(['portfolio'])
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Sell could not be recorded.')
    } finally {
      setSaving(false)
    }
  }

  function openSell(position: PortfolioPosition) {
    setSellForm({ ...emptySellForm, symbol: position.symbol, quantity: String(positionQuantity(position) ?? ''), sellPrice: String(position.current_price ?? positionAverage(position) ?? '') })
    setSellResult(null)
    setSellErrors({})
    setModal({ type: 'sell', symbol: position.symbol })
  }

  function exportCsv() {
    const header = ['Symbol', 'Quantity', 'Average price', 'Current price', 'Current value', 'P&L']
    const body = positions.map((p) => [p.symbol, positionQuantity(p), positionAverage(p), p.current_price, positionValue(p), positionPnl(p)].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
    download('portfolio.csv', [header.join(','), ...body].join('\n'))
  }

  return (
    <>
      <PageHeader
        title="Portfolio Management"
        subtitle="Your holdings, purchase lots and FIFO sells. Only you can see this page."
        actions={
          <>
            <button className="btn btn--sm" onClick={() => invalidateQueries(['portfolio'])} type="button">{portfolio.loading || portfolio.refreshing ? 'Syncing...' : 'Refresh'}</button>
            <button className="btn btn--sm" disabled={!positions.length} onClick={exportCsv} type="button">Export Excel (CSV)</button>
            <button className="btn btn--sm" onClick={() => window.print()} type="button">Export PDF (Print)</button>
          </>
        }
      />
      {user && portfolio.data?.provider === 'local_sqlite_portfolio' ? (
        <div className="banner-warn" role="alert">
          This API is running without sign-in enforcement (REQUIRE_AUTH is off), so it is showing its local database, not the portfolio saved under your account ({user.email}). Run the API with REQUIRE_AUTH=True and your Supabase keys, or point VITE_API_BASE_URL at the deployed API.
        </div>
      ) : null}
      {error ? <div className="banner-error" role="alert">{error}</div> : null}
      {message ? <div className="banner-ok" role="status">{message}</div> : null}

      <SummaryCards pnlPercent={pnlPercent} positions={positions} rows={rowMap} totalPnl={totalPnl} totalValue={totalValue} />
      <AddPositionCard errors={positionErrors} form={positionForm} onChange={setPositionForm} onSubmit={onAdd} options={options} saving={saving} />
      <div className="two-col">
        <AllocationCard positions={positions} rows={rowMap} sectorOf={sectorOf} />
        <ExecutionCard positions={positions} rows={rowMap} session={marketSession().session} />
      </div>
      <IntelligenceCards data={intelligence.data} />
      <HoldingsTable
        error={portfolio.error && !portfolio.data ? portfolio.error : null}
        expanded={expanded}
        loading={portfolio.loading}
        onExpand={setExpanded}
        onRetry={() => invalidateQueries(['portfolio'])}
        onLots={(symbol) => setModal({ type: 'lots', symbol })}
        onSell={openSell}
        onView={openAnalysis}
        positions={positions}
        rows={rowMap}
        total={{ invested: totalCost, value: totalValue, pnl: totalPnl, pct: pnlPercent }}
      >
        {(symbol) => {
          const position = positions.find((item) => item.symbol === symbol)
          if (!position) return null
          const entry = intel.directory.get(norm(symbol))
          return <HoldingDetail lots={lots} name={entry?.name} position={position} realized={realized} row={rowMap.get(norm(symbol))} sector={entry?.sector} taxSummary={{ data: taxSummary.data, error: taxSummary.error, loading: taxSummary.loading }} />
        }}
      </HoldingsTable>

      {modal?.type === 'sell' ? (
        <SellModal errors={sellErrors} form={sellForm} onChange={setSellForm} onClose={() => setModal(null)} onRecord={() => void onRecordSale()} onSimulate={(event) => void onSimulate(event)} result={sellResult} saving={saving} symbols={positions.map((p) => p.symbol)} />
      ) : null}
      {modal?.type === 'lots' ? <LotsModal form={lotForm} lots={lots} onChange={setLotForm} onClose={() => setModal(null)} onSubmit={onAddLot} saving={saving} symbol={modal.symbol} /> : null}
    </>
  )
}
