import { useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { appRoutes, labelForPage, pathForPage } from '../router/routes'
import type { AppPage } from '../types/navigation'
import type { StockSearchResult } from '../types/stock'
import { useAuth } from '../auth/useAuth'
import { DataStatus } from '../components/DataStatus'
import { GlobalSearch } from '../components/GlobalSearch'
import { ThemeControl } from '../components/ThemeControl'
import { useDashboardQuery, useForecastsQuery, useScorecardQuery } from '../query/sharedQueries'
import { normalizeDashboard } from '../utils/dashboardAdapter'
import { formatNumber, formatPercent, formatRate } from '../utils/format'
import { statusFromProvenance } from '../utils/dataStatus'
import type { DataStatus as DataStatusValue } from '../types/provenance'

type AppShellProps = {
  activePage: AppPage
  children: ReactNode
  onPageChange: (page: AppPage) => void
  onSelectStock: (stock: StockSearchResult) => void
}

function statusOf(meta: Parameters<typeof statusFromProvenance>[0], failed: boolean, loading: boolean): DataStatusValue | null {
  if (loading) return null
  return failed ? 'unavailable' : statusFromProvenance(meta)
}

export function AppShell({ activePage, children, onPageChange, onSelectStock }: AppShellProps) {
  const currentPageLabel = labelForPage(activePage)
  const { user, signOut } = useAuth()
  const [authActionError, setAuthActionError] = useState<string | null>(null)

  // Sidebar figures come from the same cached requests the pages use. Nothing here is hardcoded.
  const dashboard = useDashboardQuery()
  const forecasts = useForecastsQuery()
  const scorecard = useScorecardQuery()
  const normalized = normalizeDashboard(dashboard.data?.data)
  const index = normalized.indices[0]
  const marketStatus = statusOf(dashboard.data?.meta?.provenance, Boolean(dashboard.error) && !dashboard.data, dashboard.loading)
  const forecastList = forecasts.data?.data
  const forecastStatus = statusOf(forecasts.data?.meta?.provenance, Boolean(forecasts.error) && !forecasts.data, forecasts.loading)
  const board = scorecard.data?.data
  const boardStatus = statusOf(scorecard.data?.meta?.provenance, Boolean(scorecard.error) && !scorecard.data, scorecard.loading)

  async function handleSignOut() {
    setAuthActionError(null)
    try {
      await signOut()
    } catch (error) {
      setAuthActionError(error instanceof Error ? error.message : 'Sign out failed.')
    }
  }

  function handleNavigate(event: MouseEvent<HTMLAnchorElement>, page: AppPage) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
    event.preventDefault()
    onPageChange(page)
  }

  const navLinks = appRoutes.map((item) => (
    <a
      aria-current={activePage === item.id ? 'page' : undefined}
      className={activePage === item.id ? 'active' : ''}
      href={pathForPage(item.id)}
      key={item.id}
      onClick={(event) => handleNavigate(event, item.id)}
    >
      {item.label}
    </a>
  ))

  return (
    <div className="stocksense-app">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="stocksense-header">
        <div className="stocksense-brand">
          <span className="stocksense-atom" aria-hidden="true" />
          <span className="stocksense-brand-text">StockSense</span>
          <span className="stocksense-live">
            NSE/BSE {marketStatus ? <DataStatus status={marketStatus} /> : <span className="data-status">Checking…</span>}
          </span>
        </div>
        <nav aria-label="Primary" className="stocksense-top-nav">
          {navLinks}
        </nav>
        <div className="stocksense-header-tools">
          <GlobalSearch onSelect={onSelectStock} />
          <ThemeControl />
          {authActionError ? <span role="alert" className="text-xs text-rose-300">{authActionError}</span> : null}
          <button
            className="stocksense-avatar"
            type="button"
            aria-label={user ? 'Sign out' : 'Sign in'}
            onClick={() => {
              if (user) void handleSignOut()
              else onPageChange('portfolio')
            }}
            title={user?.email ?? 'Sign in'}
          >
            {user ? 'Out' : 'In'}
          </button>
        </div>
      </header>
      <div className="stocksense-main">
        <aside className="stocksense-sidebar" aria-label="Market summary">
          <div className="stocksense-sidebar-title">
            <span className="stocksense-atom small" aria-hidden="true" />
            <div>
              <strong>StockSense</strong>
              <span>Market intelligence desk</span>
            </div>
          </div>
          <div className="stocksense-side-card accent-yellow">
            <div className="side-card-head">
              <b>{index?.name ?? 'Market'}</b>
              {marketStatus ? <DataStatus status={marketStatus} /> : null}
            </div>
            <div className="side-row">
              <span>Level</span>
              <b>{index ? formatNumber(index.price) : '--'}</b>
            </div>
            <div className="side-row">
              <span>Change</span>
              <b className={index?.changePercent === undefined ? '' : index.changePercent >= 0 ? 'green' : 'red'}>
                {index?.changePercent === undefined ? '--' : formatPercent(index.changePercent)}
              </b>
            </div>
          </div>
          <div className="stocksense-side-section">
            <div className="side-card-head">
              <b>Volatility forecasts</b>
              {forecastStatus ? <DataStatus status={forecastStatus} /> : null}
            </div>
            <div className="side-row">
              <span>Stocks covered</span>
              <b>{forecastList?.forecasts?.length ? formatNumber(forecastList.forecasts.length) : '--'}</b>
            </div>
            <div className="side-row">
              <span>As of</span>
              <b>{forecastList?.as_of_date ?? '--'}</b>
            </div>
            <div className="side-row">
              <span>Horizon</span>
              <b>{forecastList?.horizon_days ? `${forecastList.horizon_days} trading days` : '--'}</b>
            </div>
          </div>
          <div className="stocksense-side-section">
            <div className="side-card-head">
              <b>Forecast scorecard</b>
              {boardStatus ? <DataStatus status={boardStatus} /> : null}
            </div>
            <div className="side-row">
              <span>Scored forecasts</span>
              <b>{board?.scored_forecasts === undefined ? '--' : `${board.scored_forecasts} / ${board.min_for_verdict ?? '--'}`}</b>
            </div>
            <div className="side-row">
              <span>80% range hit rate</span>
              <b>{board?.coverage ? formatRate(board.coverage.observed_80) : '--'}</b>
            </div>
          </div>
          <nav aria-label="Primary" className="stocksense-mobile-nav">
            {navLinks}
          </nav>
        </aside>
        <section className="stocksense-workspace">
          <div className="stocksense-topbar">
            <div>
              <span className="topbar-kicker">StockSense Terminal</span>
              <h1>{currentPageLabel}</h1>
            </div>
          </div>
          <main className="stocksense-content" id="main-content" tabIndex={-1}>
            {children}
          </main>
        </section>
      </div>
    </div>
  )
}
