export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

type RawInsight = Record<string, unknown>

/** The backend sends insights as `{ title, summary }`; older payloads used `{ insight, description }`. */
export function normalizeInsight(raw: RawInsight): RawInsight {
  return {
    ...raw,
    insight: raw.insight ?? raw.title,
    description: raw.description ?? raw.summary,
  }
}
