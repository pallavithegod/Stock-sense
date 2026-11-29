import { useEffect, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { useAuth } from '../auth/useAuth'
import { useDashboardQuery, useForecastsQuery, useMarketNewsQuery, useScorecardQuery } from '../query/sharedQueries'
import { appRoutes, pathForPage } from '../router/routes'
import { statusFromProvenance } from '../utils/dataStatus'
import { formatNumber, formatRate } from '../utils/format'
import type { AppPage } from '../types/navigation'
import type { StockSearchResult } from '../types/stock'
import { LegacySearch } from './LegacySearch'
import { marketSession } from './marketClock'
import { NO_BACKEND_DETAIL, SourceTag } from './SourceTag'

type NexusShellProps = {
  activePage: AppPage
  children: ReactNode
  onPageChange: (page: AppPage) => void
  onSelectStock: (stock: StockSearchResult) => void
}

type IndexRow = { symbol?: string; name?: string; display?: string; price?: number; current_price?: number; change_percent?: number }

const THEME_KEY = 'nexus.theme'

function readTheme(): 'dark' | 'light' {
  try {
    return window.localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

function findIndex(rows: IndexRow[], symbol: string, name: string) {
  return rows.find((row) => row.symbol === symbol || String(row.name ?? row.display ?? '').toUpperCase() === name)
}

function IndexItem({ label, row, status }: { label: string; row?: IndexRow; status: ReturnType<typeof statusFromProvenance> }) {
  const price = row?.price ?? row?.current_price
  const change = row?.change_percent
  return (
    <div className="index-item">
      <div className="index-name">
        {label}
        {row ? null : <SourceTag detail="The market data provider does not return this index yet." status="unavailable" />}
      </div>
      <div className="index-value">{price === undefined ? '--' : formatNumber(price)}</div>
      <div className={change === undefined ? 'index-change' : change >= 0 ? 'index-change positive' : 'index-change negative'}>
        {change === undefined ? '--' : `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`}
      </div>
      {row && status !== 'live' ? <SourceTag status={status} /> : null}
    </div>
  )
}

export function NexusShell({ activePage, children, onPageChange, onSelectStock }: NexusShellProps) {
  const { user, signOut } = useAuth()
  const [theme, setTheme] = useState<'dark' | 'light'>(readTheme)
  const [now, setNow] = useState(() => new Date())
  const [authError, setAuthError] = useState<string | null>(null)

  const dashboard = useDashboardQuery()
  const forecasts = useForecastsQuery()
  const scorecard = useScorecardQuery()
  const news = useMarketNewsQuery()

  useEffect(() => {
    document.body.classList.toggle('light-theme', theme === 'light')
    try {
      window.localStorage.setItem(THEME_KEY, theme)
    } catch {
      // Storage blocked: the theme lasts for this visit only.
    }
  }, [theme])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  const dashboardData = (dashboard.data?.data ?? {}) as Record<string, unknown>
  const indices = (Array.isArray(dashboardData.live_indices) ? dashboardData.live_indices : []) as IndexRow[]
  const marketStatus = dashboard.data ? statusFromProvenance(dashboard.data.meta?.provenance) : 'unavailable'
  const session = marketSession(now)
  const board = scorecard.data?.data
  const forecastList = forecasts.data?.data
  const newsStatus = news.data
    ? (news.data.data.articles?.length ? statusFromProvenance(news.data.meta?.provenance) : 'unavailable')
    : 'unavailable'
  const apiOnline = Boolean(dashboard.data) && !(dashboard.error && !dashboard.isStale)

  function navigate(event: MouseEvent<HTMLAnchorElement>, page: AppPage) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
    event.preventDefault()
    onPageChange(page)
  }

  async function handleProfile() {
    setAuthError(null)
    if (!user) {
      onPageChange('portfolio')
      return
    }
    try {
      await signOut()
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Sign out failed.')
    }
  }

  return (
    <>
      <a className="nx-skip-link" href="#nexus-main">
        Skip to content
      </a>
      <header className="header">
        <div className="header-content">
          <div className="logo-section">
            <div className="logo">
              <i aria-hidden="true" className="fas fa-atom" />
              NEXUS AI QUANTUM
            </div>
            <div className="live-indicator" title={`Market data status: ${marketStatus}`}>
              <div className="pulse" />
              <span>{marketStatus === 'live' ? 'LIVE NSE/BSE' : 'NSE/BSE'}</span>
              {marketStatus === 'live' ? null : <SourceTag status={marketStatus} />}
            </div>
          </div>

          <nav aria-label="Primary" className="nav">
            {appRoutes.map((route) => (
              <a
                aria-current={activePage === route.id ? 'page' : undefined}
                className={activePage === route.id ? 'nav-link active' : 'nav-link'}
                data-tab={route.id}
                href={pathForPage(route.id)}
                key={route.id}
                onClick={(event) => navigate(event, route.id)}
              >
                {route.label}
              </a>
            ))}
          </nav>

          <div className="header-controls">
            <LegacySearch onSelect={onSelectStock} />
            <button
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              aria-pressed={theme === 'light'}
              className="theme-toggle"
              id="themeToggle"
              onClick={() => setTheme((value) => (value === 'dark' ? 'light' : 'dark'))}
              type="button"
            >
              <i aria-hidden="true" className="fas fa-palette" />
            </button>
            <button
              aria-label={user ? `Sign out ${user.email ?? ''}`.trim() : 'Sign in'}
              className="user-profile"
              onClick={() => void handleProfile()}
              title={user?.email ?? 'Sign in'}
              type="button"
            >
              <i aria-hidden="true" className={user ? 'fas fa-sign-out-alt' : 'fas fa-user'} />
            </button>
            {authError ? (
              <span role="alert" style={{ color: 'var(--electric-red)', fontSize: '11px' }}>
                {authError}
              </span>
            ) : null}
          </div>
        </div>
      </header>

      <div className="main-content">
        <aside className="sidebar" aria-label="Market summary">
          <section className="sidebar-section indices-section">
            <h3>Key Indices</h3>
            <IndexItem label="NIFTY 50" row={findIndex(indices, '^NSEI', 'NIFTY 50')} status={marketStatus} />
            <IndexItem label="SENSEX" row={findIndex(indices, '^BSESN', 'SENSEX')} status={marketStatus} />
            <IndexItem label="BANK NIFTY" row={findIndex(indices, '^NSEBANK', 'BANK NIFTY')} status={marketStatus} />
          </section>

          <section className="sidebar-section">
            <h3>
              Market Status
              <SourceTag detail="Worked out from the NSE timetable (09:15 to 15:30 IST, Monday to Friday). Exchange holidays are not known." status="estimated" />
            </h3>
            <div className="market-status">
              <div className="status-item">
                <div className={session.open ? 'status-indicator success' : 'status-indicator'} id="marketStatus" />
                <span id="marketStatusText">{session.status}</span>
              </div>
              <div className="metric-small">
                <span className="label">Session</span>
                <span className="value" id="marketSession">{session.session}</span>
              </div>
              <div className="metric-small">
                <span className="label">Next Open</span>
                <span className="value" id="nextOpen">{session.nextOpen}</span>
              </div>
            </div>
          </section>

          <section className="sidebar-section">
            <h3>AI Performance</h3>
            <div className="metric-small">
              <span className="label">
                Prediction Accuracy
                {board?.coverage ? (
                  <SourceTag detail="Share of scored forecasts whose 5-day outcome fell inside the 80% range." status="estimated" />
                ) : (
                  <SourceTag detail={`Needs ${board?.min_for_verdict ?? 60} scored forecasts; ${board?.scored_forecasts ?? 0} so far.`} status="unavailable" />
                )}
              </span>
              <span className="value success" id="predictionAccuracy">
                {board?.coverage ? formatRate(board.coverage.observed_80) : '--'}
              </span>
            </div>
            <div className="metric-small">
              <span className="label">Models Active</span>
              <span className="value" id="modelsActive" title={forecastList?.model_version ?? undefined}>
                {forecastList?.model_version ? '3' : '--'}
              </span>
            </div>
            <div className="metric-small">
              <span className="label">
                Data Points/Min
                <SourceTag detail={NO_BACKEND_DETAIL} status="unavailable" />
              </span>
              <span className="value" id="dataPoints">--</span>
            </div>
          </section>

          <section className="sidebar-section">
            <h3>System Health</h3>
            <div className="metric-small">
              <span className="label">API Status</span>
              <span className={apiOnline ? 'value success' : 'value'} id="apiStatus" style={apiOnline ? undefined : { color: 'var(--electric-red)' }}>
                {dashboard.loading ? '--' : apiOnline ? 'ONLINE' : 'OFFLINE'}
              </span>
            </div>
            <div className="metric-small">
              <span className="label">News Feed</span>
              <span className={newsStatus === 'live' ? 'value success' : 'value'} id="newsFeed">
                {news.loading ? '--' : newsStatus === 'live' ? 'LIVE' : newsStatus === 'cached' ? 'CACHED' : 'OFFLINE'}
              </span>
            </div>
            <div className="metric-small">
              <span className="label">Response Time</span>
              <span className="value" id="responseTime">
                {dashboard.data?.elapsedMs === undefined ? '--' : `${dashboard.data.elapsedMs}ms`}
              </span>
            </div>
          </section>

          <section className="sidebar-section" aria-label="What the small tags mean">
            <h3>Data Tags</h3>
            <div className="nx-tag-legend">
              <div><SourceTag status="live" /> From the market data provider</div>
              <div><SourceTag status="cached" /> Last known value, may be out of date</div>
              <div><SourceTag status="estimated" /> Calculated from real data</div>
              <div><SourceTag status="demo" /> Old-UI placeholder, not a result</div>
              <div><SourceTag status="unavailable" /> No backend support yet</div>
            </div>
          </section>
        </aside>

        <main className="dashboard-area" id="nexus-main" tabIndex={-1}>
          {children}
        </main>
      </div>
    </>
  )
}
