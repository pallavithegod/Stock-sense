import { useCallback, useState } from 'react'
import { ErrorBoundary } from './components/ErrorBoundary'
import { NexusShell } from './legacy/NexusShell'
import { Preloader } from './legacy/Preloader'
import { AlertsTab } from './legacy/tabs/AlertsTab'
import { AnalyticsCockpit } from './legacy/tabs/AnalyticsCockpit'
import { DashboardTab } from './legacy/tabs/DashboardTab'
import { NewsTab } from './legacy/tabs/NewsTab'
import { PredictionsTab } from './legacy/tabs/PredictionsTab'
import { ResearchDesk } from './legacy/tabs/ResearchDesk'
import { PortfolioPage } from './pages/PortfolioPage'
import { StocksPage } from './pages/StocksPage'
import type { StockFocus } from './pages/StocksPage'
import { useDashboardQuery, useForecastsQuery } from './query/sharedQueries'
import { useAppRouter } from './router/useAppRouter'
import { AuthPage } from './auth/AuthPage'
import { AuthProvider } from './auth/AuthProvider'
import { useAuth } from './auth/useAuth'
import type { StockSearchResult } from './types/stock'

function AppContent() {
  const { activePage, navigate } = useAppRouter()
  const { loading, recovery, user } = useAuth()
  const [focus, setFocus] = useState<StockFocus | null>(null)
  const dashboard = useDashboardQuery()
  const forecasts = useForecastsQuery()

  const selectStock = useCallback(
    (stock: StockSearchResult) => {
      setFocus((current) => ({ stock, nonce: (current?.nonce ?? 0) + 1 }))
      navigate('stocks')
    },
    [navigate],
  )
  const focusSearch = useCallback(() => document.getElementById('globalSearch')?.focus(), [])
  const closeCockpit = useCallback(() => navigate('dashboard'), [navigate])

  // Each step is "done" once its request has settled, successfully or not.
  const bootSteps = [
    { label: 'Verifying secure session', done: !loading },
    { label: 'Loading live market data', done: !dashboard.loading },
    { label: 'Loading volatility forecasts', done: !forecasts.loading },
  ]

  const page = (() => {
    switch (activePage) {
      case 'dashboard':
        return <DashboardTab onAnalyze={selectStock} />
      case 'analytics':
        return <AnalyticsCockpit onClose={closeCockpit} onSearch={focusSearch} />
      case 'predictions':
        return <PredictionsTab onAnalyze={selectStock} />
      case 'portfolio':
        return loading ? (
          <div className="tab-content active" id="portfolio">
            <div className="loading">Checking your sign-in session...</div>
          </div>
        ) : recovery || !user ? (
          <div className="tab-content active" id="portfolio">
            <h2 style={{ color: 'var(--electric-green)', margin: '0 0 0.8rem' }}>Portfolio Management</h2>
            <AuthPage />
          </div>
        ) : (
          <PortfolioPage key={user.id} legacy />
        )
      case 'alerts':
        return <AlertsTab />
      case 'news':
        return <NewsTab />
      case 'research':
        return <ResearchDesk />
      case 'stocks':
        return (
          <div className="tab-content active" id="stocks">
            <StocksPage focus={focus} />
          </div>
        )
      default:
        return <DashboardTab onAnalyze={selectStock} />
    }
  })()

  return (
    <>
      <Preloader steps={bootSteps} />
      <NexusShell activePage={activePage} onPageChange={navigate} onSelectStock={selectStock}>
        <ErrorBoundary key={activePage}>{page}</ErrorBoundary>
      </NexusShell>
    </>
  )
}

function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  )
}

export default App
