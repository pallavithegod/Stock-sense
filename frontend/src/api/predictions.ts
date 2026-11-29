import { apiClient } from './client'
import { optionalArray } from '../schemas/runtime'
import type { RequestOptions } from '../types/api'
import type { LivePrediction, PredictionRow } from '../types/prediction'
import type { WithMeta } from '../types/provenance'

type PredictionsPayload = {
  data?: PredictionsPayload | PredictionRow[]
  rows?: PredictionRow[]
  predictions?: PredictionRow[]
  stocks?: PredictionRow[]
  opportunities?: PredictionRow[]
}

function extractPredictions(payload: PredictionsPayload | PredictionRow[]) {
  if (Array.isArray(payload)) return optionalArray<PredictionRow>(payload)
  if (payload.data) return extractPredictions(payload.data)
  return optionalArray<PredictionRow>(payload.rows ?? payload.predictions ?? payload.stocks ?? payload.opportunities)
}

export async function getPredictions(options?: RequestOptions) {
  const payload = await apiClient.get<PredictionsPayload | PredictionRow[]>('/predictions', {
    timeoutMs: 20000,
    ...options,
  })
  return extractPredictions(payload)
}

export async function getPredictionIntelligence(options?: RequestOptions) {
  const payload = await apiClient.get<PredictionsPayload>(
    '/predictions/intelligence?top_n=100',
    { timeoutMs: 25000, ...options },
  )
  return extractPredictions(payload)
}

export function getLivePrediction(symbol: string, options?: RequestOptions) {
  return apiClient.get<LivePrediction>(`/predictions/live/${encodeURIComponent(symbol)}`, {
    timeoutMs: 25000,
    ...options,
  })
}

/** Prediction rows with response provenance and the backend `status` ("ok", "stale", "no_data", "unavailable"). */
export type PredictionsWithStatus = {
  rows: PredictionRow[]
  status?: string
  reason?: string
  asOfDate?: string
  disclaimer?: string
}

export async function getPredictionIntelligenceWithMeta(options?: RequestOptions): Promise<WithMeta<PredictionsWithStatus>> {
  const { data, meta } = await apiClient.getWithMeta<PredictionsPayload & Record<string, unknown>>(
    '/predictions/intelligence?top_n=100',
    { timeoutMs: 25000, ...options },
  )
  const record = data as Record<string, unknown>
  return {
    meta,
    data: {
      rows: extractPredictions(data),
      status: typeof record.status === 'string' ? record.status : undefined,
      reason: typeof record.reason === 'string' ? record.reason : undefined,
      asOfDate: typeof record.as_of_date === 'string' ? record.as_of_date : undefined,
      disclaimer: typeof record.disclaimer === 'string' ? record.disclaimer : undefined,
    },
  }
}

export function getLivePredictionWithMeta(symbol: string, options?: RequestOptions) {
  return apiClient.getWithMeta<LivePrediction>(`/predictions/live/${encodeURIComponent(symbol)}`, {
    timeoutMs: 25000,
    ...options,
  })
}
