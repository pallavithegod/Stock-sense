import type { AppPage } from '../types/navigation'

export type AppRoute = {
  id: AppPage
  label: string
  path: string
}

export const appRoutes: AppRoute[] = [
  // Order and labels follow the legacy NEXUS AI Quantum navigation. Stocks is a newer page, kept at the end.
  { id: 'dashboard', label: 'Dashboard', path: '/' },
  { id: 'analytics', label: 'Analytics', path: '/analytics' },
  { id: 'predictions', label: 'Predictions', path: '/predictions' },
  { id: 'portfolio', label: 'Portfolio', path: '/portfolio' },
  { id: 'alerts', label: 'Alerts', path: '/alerts' },
  { id: 'news', label: 'News', path: '/news' },
  { id: 'research', label: 'Research AI', path: '/research' },
  { id: 'stocks', label: 'Stocks', path: '/stocks' },
]

const routeByPath = new Map(appRoutes.map((route) => [route.path, route]))
const routeByPage = new Map(appRoutes.map((route) => [route.id, route]))

export function pageFromPath(pathname: string): AppPage {
  return routeByPath.get(normalizePath(pathname))?.id ?? 'dashboard'
}

export function pathForPage(page: AppPage): string {
  return routeByPage.get(page)?.path ?? '/'
}

export function labelForPage(page: AppPage): string {
  return routeByPage.get(page)?.label ?? 'Dashboard'
}

function normalizePath(pathname: string) {
  const normalized = pathname.replace(/\/+$/g, '')
  return normalized || '/'
}
