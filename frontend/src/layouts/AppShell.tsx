import { useCallback, useEffect, useMemo, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import { ChartCanvas } from '../components/ChartCanvas'
import { sparkConfig } from '../data/charts'
import { GlobalSearch } from '../components/GlobalSearch'
import { median } from '../data/intel'
import { useIntel } from '../data/useIntel'
import { useSummaryHistoryQuery } from '../data/useMarket'
import { useAuth } from '../auth/useAuth'
import { invalidateQueries } from '../query/useQuery'
import { appRoutes, labelForPage, pathForPage } from '../router/routes'
import type { AppPage } from '../types/navigation'
import { useSelection } from '../state/SelectionContext'
import { formatNumber, formatPercent, formatRate } from '../utils/format'
import { marketSession } from '../utils/marketClock'
import { Avatar } from '../components/Avatar'
import { ThemeToggle } from '../components/ThemeToggle'
import { displayName } from '../state/profile'

const NAV_ICONS: Record<AppPage, string> = {
  dashboard: 'fa-gauge-high',
  analytics: 'fa-microchip',
  predictions: 'fa-chart-line',
  portfolio: 'fa-briefcase',
  alerts: 'fa-bolt',
  news: 'fa-newspaper',
  research: 'fa-flask',
  settings: 'fa-gear',
}

function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return now
}

export function AppShell({ activePage, children, onPageChange }: { activePage: AppPage; children: ReactNode; onPageChange: (page: AppPage) => void }) {
  const { user, signOut } = useAuth()
  const { openAnalysis } = useSelection()
  const intel = useIntel()
  const now = useClock()
  const [authError, setAuthError] = useState<string | null>(null)
  const session = marketSession(now)

  const nifty = intel.indices[0]
  const medianAnn = median(intel.rows.map((row) => row.annVol))
  const scoreboard = intel.scorecard.data?.data
  const hitRate = scoreboard?.coverage?.observed_80
  const upCount = intel.indices.filter((slot) => slot.pct >= 0).length
  const elevated = intel.rows.filter((row) => row.regime === 'Elevated').length
  const syncPct = intel.forecasts.loading ? 35 : intel.forecastPayload?.status === 'ok' ? 100 : intel.forecastPayload ? 70 : 20

  const summary = useSummaryHistoryQuery()
  const summaryPoints = useMemo(() => (summary.data?.data.points ?? []).slice(-30), [summary.data])
  const hasTrend = summaryPoints.length >= 2
  const indexSpark = useCallback(() => sparkConfig(summaryPoints.map((point) => point.median_annualized_vol_pct), '#4ade80', 'rgba(74,222,128,0.2)'), [summaryPoints])
  const divergenceSpark = useCallback(() => sparkConfig(summaryPoints.map((point) => point.spread_pct), '#4fd1c5'), [summaryPoints])

  const clock = useMemo(
    () =>
      now.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }),
    [now],
  )

  function handleNavigate(event: MouseEvent<HTMLAnchorElement>, page: AppPage) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
    event.preventDefault()
    onPageChange(page)
  }

  async function handleAuth() {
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

  const navItems = appRoutes.filter((route) => route.nav !== false).map((route) => (
    <a
      aria-current={activePage === route.id ? 'page' : undefined}
      className={activePage === route.id ? 'sb-nav-item sb-nav-item--active' : 'sb-nav-item'}
      href={pathForPage(route.id)}
      key={route.id}
      onClick={(event) => handleNavigate(event, route.id)}
    >
      <i aria-hidden="true" className={`fa-solid ${NAV_ICONS[route.id]}`} />
      <span>{route.label}</span>
    </a>
  ))

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <aside aria-label="Market summary" className="sidebar">
        <div className="sidebar-header">
          <div className="logo-mark">
            <i aria-hidden="true" className="fa-solid fa-atom" />
          </div>
          <div className="logo-text">
            <span className="logo-name">
              NEXUS AI<span className="logo-quantum">QUANTUM</span>
            </span>
          </div>
          <button className="logo-bell" onClick={() => onPageChange('alerts')} title="Alerts" type="button" aria-label="Open alerts">
            <i aria-hidden="true" className="fa-solid fa-bell" style={{ fontSize: 13 }} />
          </button>
        </div>

        <nav aria-label="Primary" className="sb-card sb-nav">
          {navItems}
        </nav>

        <div className="sb-card sb-card--dashboard">
          <div className="sb-card-header">
            <div className="sb-card-icon sb-card-icon--yellow">
              <i aria-hidden="true" className="fa-solid fa-earth-asia" style={{ fontSize: 13 }} />
            </div>
            <span className="sb-card-title">Market Pulse</span>
            <span className="sb-stat-green">{formatNumber(nifty.value)}</span>
            <span className={nifty.pct >= 0 ? 'sb-badge-green' : 'sb-badge-red'}>{formatPercent(nifty.pct)}</span>
          </div>
          <div className="sb-row">
            <div className="sb-row-icon"><i aria-hidden="true" className="fa-solid fa-chart-line" style={{ fontSize: 11 }} /></div>
            <span className="sb-row-label">Stocks Tracked</span>
            <span className="sb-row-val">{intel.rows.length || '--'}</span>
          </div>
          <div className="sb-row">
            <div className="sb-row-icon"><i aria-hidden="true" className="fa-solid fa-wave-square" style={{ fontSize: 11 }} /></div>
            <span className="sb-row-label">Forecast Feed</span>
            <div className="sb-row-right">
              <span className="sb-tag">{intel.forecastPayload?.status === 'ok' ? 'Live' : (intel.forecastPayload?.status ?? '...').toUpperCase()}</span>
            </div>
          </div>
        </div>

        <div className="sb-card sb-card--chart">
          <div className="sb-chart-header">
            <div className="sb-chart-badge">Vol Index</div>
            <div className="sb-chart-stats">
              <span className="sb-chart-pct">Annualised</span>
              {hasTrend ? null : <span className="muted" title="The trend line needs at least two days of stored forecasts.">building history</span>}
            </div>
          </div>
          <div className="sb-chart-wrap">{hasTrend ? <ChartCanvas build={indexSpark} label="Volatility index trend" /> : null}</div>
          <div className="sb-chart-footer">
            <span className="sb-chart-price">{medianAnn === undefined ? '--' : `${medianAnn.toFixed(1)}%`}</span>
            <div className="sb-chart-tags">
              <span className="sb-tag-sm">{intel.horizon}D</span>
              <span className="sb-stat-green-sm">{elevated} elevated</span>
            </div>
          </div>
        </div>

        <div className="sb-section">
          <div className="sb-section-header">
            <div className="sb-section-icon"><i aria-hidden="true" className="fa-solid fa-brain" style={{ fontSize: 13, color: '#4fd1c5' }} /></div>
            <span className="sb-section-title">Forecast Health</span>
          </div>
          <div className="sb-section-row">
            <div className="sb-row-icon-colored"><i aria-hidden="true" className="fa-solid fa-circle-dot" style={{ fontSize: 10, color: '#a78bfa' }} /></div>
            <span className="sb-section-label">Scored Forecasts</span>
            <strong className="sb-row-val">{scoreboard?.scored_forecasts ?? '--'}</strong>
          </div>
          <div className="sb-section-row">
            <div className="sb-row-icon-colored"><i aria-hidden="true" className="fa-solid fa-bullseye" style={{ fontSize: 10, color: '#4fd1c5' }} /></div>
            <span className="sb-section-label">80% Range Hit</span>
            <span className="sb-val-cyan">{hitRate === undefined ? 'Pending' : formatRate(hitRate)}</span>
          </div>
          <div className="sb-section-row">
            <div className="sb-row-icon-colored"><i aria-hidden="true" className="fa-solid fa-layer-group" style={{ fontSize: 10, color: '#f0c040' }} /></div>
            <span className="sb-section-label">Model</span>
            <span className="sb-val-green">{intel.modelVersion ? 'Ensemble' : '--'}</span>
          </div>
        </div>

        <div className="sb-section">
          <div className="sb-section-header">
            <div className="sb-section-icon"><i aria-hidden="true" className="fa-solid fa-satellite-dish" style={{ fontSize: 13, color: '#4fd1c5' }} /></div>
            <span className="sb-section-title">Market Snapshot</span>
            <span className="sb-btn-how">{session.status}</span>
          </div>
          <div className="sb-section-row">
            <div className="sb-row-icon-colored"><i aria-hidden="true" className="fa-solid fa-arrow-trend-up" style={{ fontSize: 10, color: '#4ade80' }} /></div>
            <span className="sb-section-label">Index Breadth</span>
            <span className="sb-val-green-dot">● {upCount}/{intel.indices.length}</span>
          </div>
          <div className="sb-section-row">
            <div className="sb-row-icon-colored"><i aria-hidden="true" className="fa-solid fa-code-branch" style={{ fontSize: 10, color: '#4fd1c5' }} /></div>
            <span className="sb-section-label" title="Spread between the calmer and the more volatile quarter of tracked stocks">Trend Divergence</span>
            {hasTrend ? <div className="spark-box"><ChartCanvas build={divergenceSpark} label="Trend divergence" /></div> : <span className="muted">--</span>}
          </div>
          <div className="sb-section-row">
            <div className="sb-row-icon-colored"><i aria-hidden="true" className="fa-solid fa-clock" style={{ fontSize: 10, color: '#a78bfa' }} /></div>
            <span className="sb-section-label">Next Open</span>
            <span className="sb-badge-cyan">{session.nextOpen}</span>
          </div>
        </div>

        <div className="sb-card sb-card--sync">
          <div className="sb-sync-row">
            <div className="sb-sync-icon"><i aria-hidden="true" className="fa-solid fa-rotate" style={{ fontSize: 11 }} /></div>
            <span className="sb-sync-label">Data Sync</span>
            <div className="sb-sync-bar"><div className="sb-sync-fill" style={{ width: `${syncPct}%` }} /></div>
            <div className="sb-sync-check"><i aria-hidden="true" className="fa-solid fa-circle-check" style={{ fontSize: 11 }} /></div>
          </div>
          <div className="sb-sync-note">As of {intel.asOf ?? '--'}</div>
        </div>

        <div className="sb-bottom-btns">
          <button className="sb-bottom-btn sb-bottom-btn--active" onClick={() => invalidateQueries()} type="button">
            <i aria-hidden="true" className="fa-solid fa-rotate" style={{ fontSize: 9 }} /> Refresh Data
          </button>
          <button className="sb-bottom-btn" onClick={() => void handleAuth()} type="button">
            <i aria-hidden="true" className={`fa-solid ${user ? 'fa-right-from-bracket' : 'fa-right-to-bracket'}`} style={{ fontSize: 9 }} /> {user ? 'Sign Out' : 'Sign In'}
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <div className="tb-ip-badge" title={`NSE session: ${session.session}`}>
              <i aria-hidden="true" className="fa-solid fa-circle" style={{ fontSize: 8, color: session.open ? '#4ade80' : '#f0c040' }} />
              <span className="tb-ip">NSE</span>
              <span className="tb-port">{session.status}</span>
            </div>
            <div className="tb-sep" />
            <h1 className="tb-page">{labelForPage(activePage)}</h1>
          </div>
          <div className="topbar-right">
            <GlobalSearch onSelect={(stock) => openAnalysis(stock.symbol)} />
            <button className="tb-notif" onClick={() => onPageChange('alerts')} type="button">
              <i aria-hidden="true" className="fa-solid fa-circle" style={{ fontSize: 8, color: elevated ? '#fb923c' : '#4fd1c5' }} />
              <span className="tb-notif-text">{elevated ? `${elevated} Elevated` : 'No Alerts'}</span>
            </button>
            <div className="tb-date-chip">{clock}</div>
            <ThemeToggle />
            {user ? (
              <div className="profile-menu">
                <button aria-haspopup="menu" aria-label="Profile menu" className="tb-avatar" onClick={() => onPageChange('settings')} type="button">
                  <Avatar size={28} user={user} />
                </button>
                <div className="profile-pop" role="menu">
                  <div className="profile-pop-head">
                    <Avatar size={40} user={user} />
                    <div><strong>{displayName(user)}</strong><span>{user.email}</span></div>
                  </div>
                  <button className="profile-pop-item" onClick={() => onPageChange('settings')} role="menuitem" type="button"><i aria-hidden="true" className="fa-solid fa-gear" /> Settings</button>
                  <button className="profile-pop-item profile-pop-item--danger" onClick={() => void handleAuth()} role="menuitem" type="button"><i aria-hidden="true" className="fa-solid fa-right-from-bracket" /> Sign out</button>
                </div>
              </div>
            ) : (
              <button aria-label="Sign in" className="tb-signin" onClick={() => void handleAuth()} type="button"><i aria-hidden="true" className="fa-solid fa-right-to-bracket" /> Sign in</button>
            )}
          </div>
        </header>
        <nav aria-label="Primary mobile" className="mobile-nav">
          {navItems}
        </nav>
        {authError ? <div className="banner-error" role="alert">{authError}</div> : null}
        <div className="content-grid" id="main-content" tabIndex={-1}>
          {children}
        </div>
      </main>
    </div>
  )
}
