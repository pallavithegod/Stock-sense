import { ErrorBoundary } from './components/ErrorBoundary'
import { StockAnalysisModal } from './components/StockAnalysisModal'
import { AppShell } from './layouts/AppShell'
import { AlertsPage } from './pages/AlertsPage'
import { AnalyticsPage } from './pages/AnalyticsPage'
import { DashboardPage } from './pages/DashboardPage'
import { NewsPage } from './pages/NewsPage'
import { PortfolioPage } from './pages/PortfolioPage'
import { PredictionsPage } from './pages/PredictionsPage'
import { ResearchPage } from './pages/ResearchPage'
import { SettingsPage } from './pages/SettingsPage'
import { AuthPage } from './auth/AuthPage'
import { AuthProvider } from './auth/AuthProvider'
import { useAuth } from './auth/useAuth'
import { useAppRouter } from './router/useAppRouter'
import { SelectionProvider } from './state/SelectionProvider'
import { useSelection } from './state/SelectionContext'
import type { AppPage } from './types/navigation'

function PortfolioGate() {
  const { loading, recovery, user } = useAuth()
  if (loading) return <div className="empty-note" role="status">Checking your sign-in session...</div>
  if (recovery || !user) return <AuthPage />
  return <PortfolioPage key={user.id} />
}

function renderPage(page: AppPage) {
  switch (page) {
    case 'analytics':
      return <AnalyticsPage />
    case 'predictions':
      return <PredictionsPage />
    case 'portfolio':
      return <PortfolioGate />
    case 'alerts':
      return <AlertsPage />
    case 'news':
      return <NewsPage />
    case 'research':
      return <ResearchPage />
    case 'settings':
      return <SettingsPage />
    default:
      return <DashboardPage />
  }
}

function AppContent({ activePage, navigate }: { activePage: AppPage; navigate: (page: AppPage) => void }) {
  const { modalSymbol } = useSelection()
  return (
    <>
      <AppShell activePage={activePage} onPageChange={navigate}>
        <ErrorBoundary key={activePage}>{renderPage(activePage)}</ErrorBoundary>
      </AppShell>
      {modalSymbol ? <StockAnalysisModal key={modalSymbol} symbol={modalSymbol} /> : null}
    </>
  )
}

function App() {
  const { activePage, navigate } = useAppRouter()
  return (
    <AuthProvider>
      <SelectionProvider navigate={navigate}>
        <AppContent activePage={activePage} navigate={navigate} />
      </SelectionProvider>
    </AuthProvider>
  )
}

export default App
