import { describe, expect, test } from 'vitest'
import { statusFromPayload, statusFromProvenance } from '../../src/utils/dataStatus'

describe('statusFromProvenance', () => {
  test('only an explicit live quality is shown as live, whatever the stale default says', () => {
    expect(statusFromProvenance({ quality_status: 'live', stale: true })).toBe('live')
    expect(statusFromProvenance({ quality_status: 'live', stale: false })).toBe('live')
  })

  test('cached and stale provider data is labelled cached', () => {
    expect(statusFromProvenance({ quality_status: 'cached_stale', stale: true })).toBe('cached')
    expect(statusFromProvenance({ quality_status: 'stale' })).toBe('cached')
  })

  test('stored forecasts are estimates, and cached once flagged stale', () => {
    expect(statusFromProvenance({ quality_status: 'stored_forecast', stale: false })).toBe('estimated')
    expect(statusFromProvenance({ quality_status: 'stored_forecast', stale: true })).toBe('cached')
  })

  test('demo and synthetic data can never be live', () => {
    expect(statusFromProvenance({ quality_status: 'live', demo: true })).toBe('demo')
    expect(statusFromProvenance({ quality_status: 'live', synthetic: true })).toBe('demo')
    expect(statusFromProvenance({ quality_status: 'demo' })).toBe('demo')
  })

  test('missing or unknown provenance is unavailable, not live', () => {
    expect(statusFromProvenance(undefined)).toBe('unavailable')
    expect(statusFromProvenance(null)).toBe('unavailable')
    expect(statusFromProvenance({})).toBe('unavailable')
    expect(statusFromProvenance({ quality_status: 'unavailable' })).toBe('unavailable')
    expect(statusFromProvenance({ quality_status: 'portfolio_only' })).toBe('unavailable')
    expect(statusFromProvenance({ quality_status: 'something_new' })).toBe('unavailable')
  })
})

describe('statusFromPayload', () => {
  test('reads data_quality and flags from a history payload', () => {
    expect(statusFromPayload({ data_quality: 'live', stale: false })).toBe('live')
    expect(statusFromPayload({ data_quality: 'cached_stale', stale: true })).toBe('cached')
    expect(statusFromPayload({ data_quality: 'live', demo: true })).toBe('demo')
    expect(statusFromPayload(null)).toBe('unavailable')
    expect(statusFromPayload({})).toBe('unavailable')
  })
})
