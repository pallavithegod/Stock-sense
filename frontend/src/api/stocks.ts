import { apiClient } from './client'
import { optionalArray } from '../schemas/runtime'
import type { RequestOptions } from '../types/api'
import type { StockHistoryPayload, StockSearchResult, StockSummary } from '../types/stock'
import type { WithMeta } from '../types/provenance'
import { normalizeSearchResults } from '../utils/stockSearch'

type SearchPayload = {
  results?: StockSearchResult[]
  data?: StockSearchResult[]
  stocks?: StockSearchResult[]
}

type StocksPayload = {
  data?: StockSummary[]
  stocks?: StockSummary[]
  results?: StockSummary[]
}

function extractArray<T>(payload: T[] | Record<string, unknown> | null | undefined, keys: string[]) {
  if (Array.isArray(payload)) return optionalArray<T>(payload)
  if (!payload || typeof payload !== 'object') return []
  for (const key of keys) {
    const value = payload[key]
    if (Array.isArray(value)) return optionalArray<T>(value)
  }
  return []
}

export async function searchStocks(query: string, limit = 20, options?: RequestOptions) {
  const params = `q=${encodeURIComponent(query)}&limit=${limit}`
  const primary = await apiClient.get<SearchPayload | StockSearchResult[]>(
    `/search/comprehensive?${params}`,
    options,
  )
  const primaryResults = extractArray<StockSearchResult>(primary, ['results', 'data', 'stocks'])
  const normalizedPrimary = normalizeSearchResults(query, primaryResults, limit)
  if (normalizedPrimary.length) return normalizedPrimary

  const fallback = await apiClient.get<SearchPayload | StockSearchResult[]>(`/search?${params}`, options)
  return normalizeSearchResults(
    query,
    extractArray<StockSearchResult>(fallback, ['results', 'data', 'stocks']),
    limit,
  )
}

export async function getStocks(limit = 20, options?: RequestOptions) {
  const payload = await apiClient.get<StocksPayload | StockSummary[]>(`/stocks?limit=${limit}`, {
    timeoutMs: 20000,
    ...options,
  })
  return extractArray<StockSummary>(payload, ['stocks', 'data', 'results'])
}

export function getStock(symbol: string, options?: RequestOptions) {
  return apiClient.get<StockSummary>(`/stocks/${encodeURIComponent(symbol)}`, { timeoutMs: 20000, ...options })
}

export function getStockWithMeta(symbol: string, options?: RequestOptions): Promise<WithMeta<StockSummary>> {
  return apiClient.getWithMeta<StockSummary>(`/stocks/${encodeURIComponent(symbol)}`, {
    timeoutMs: 20000,
    ...options,
  })
}

/** One year of daily bars (`/stocks/<symbol>/history`). */
export function getStockHistory(symbol: string, options?: RequestOptions): Promise<WithMeta<StockHistoryPayload>> {
  return apiClient.getWithMeta<StockHistoryPayload>(`/stocks/${encodeURIComponent(symbol)}/history`, {
    timeoutMs: 25000,
    ...options,
  })
}

/** The whole tracked universe (names, sectors, and prices when the provider returned them). */
export async function getUniverse(options?: RequestOptions): Promise<WithMeta<StockSummary[]>> {
  const { data, meta } = await apiClient.getWithMeta<StocksPayload | StockSummary[]>('/stocks?limit=200', {
    timeoutMs: 25000,
    ...options,
  })
  return { data: extractArray<StockSummary>(data, ['stocks', 'data', 'results']), meta }
}
