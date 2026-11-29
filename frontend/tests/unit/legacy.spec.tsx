import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { cockpitGeometry } from '../../src/legacy/cockpitGeometry'
import { marketSession } from '../../src/legacy/marketClock'
import { Preloader } from '../../src/legacy/Preloader'
import { SourceTag } from '../../src/legacy/SourceTag'

// IST is UTC+05:30. 2026-11-25 is a Wednesday, 2026-11-28 a Saturday.
const ist = (iso: string) => new Date(`${iso}+05:30`)

describe('marketSession (NSE timetable)', () => {
  test('is open during regular hours on a weekday', () => {
    expect(marketSession(ist('2026-11-25T10:00:00'))).toMatchObject({ open: true, status: 'OPEN', session: 'Regular', nextOpen: 'Now' })
  })

  test('reports pre-open, closed and weekend states with the next opening', () => {
    expect(marketSession(ist('2026-11-25T09:05:00'))).toMatchObject({ open: false, session: 'Pre-open', nextOpen: 'Today 09:15' })
    const evening = marketSession(ist('2026-11-25T16:00:00'))
    expect(evening).toMatchObject({ open: false, session: 'Closed' })
    expect(evening.nextOpen).toMatch(/Thu.*09:15/)
    const weekend = marketSession(ist('2026-11-28T11:00:00'))
    expect(weekend).toMatchObject({ open: false, session: 'Weekend' })
    expect(weekend.nextOpen).toMatch(/Mon.*09:15/)
  })

  test('closes exactly at 15:30', () => {
    expect(marketSession(ist('2026-11-25T15:29:00')).open).toBe(true)
    expect(marketSession(ist('2026-11-25T15:30:00')).open).toBe(false)
  })
})

describe('cockpitGeometry', () => {
  const bars = [100, 102, 101, 104].map((close, index) => ({ timestamp: `2026-01-0${index + 1}T00:00:00Z`, close, volume: (index + 1) * 10 }))

  test('draws nothing for fewer than two bars', () => {
    expect(cockpitGeometry(bars.slice(0, 1))).toBeNull()
  })

  test('scales prices and volume and adds the forecast cone only when a range exists', () => {
    const plain = cockpitGeometry(bars)
    expect(plain?.upper).toBeNull()
    expect(plain?.line.split(' ')).toHaveLength(4)
    expect(plain?.hasVolume).toBe(true)
    expect(plain?.volume[3].up).toBe(true)
    expect(plain?.volume[2].up).toBe(false)

    const cone = cockpitGeometry(bars, { low: 95, high: 110 })
    expect(cone?.upper).not.toBeNull()
    expect(cone?.lower).not.toBeNull()
    expect(cone?.min).toBe(95)
    expect(cone?.max).toBe(110)
  })
})

describe('SourceTag', () => {
  test('renders a small labelled tag with an explanation', () => {
    render(<SourceTag detail="Old-UI placeholder." status="demo" />)
    const tag = screen.getByText('Demo').closest('[data-status]')
    expect(tag).toHaveAttribute('data-status', 'demo')
    expect(tag).toHaveClass('nx-tag')
    expect(tag).toHaveAttribute('title', 'Old-UI placeholder.')
  })
})

describe('Preloader', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const steps = (done: boolean[]) => ['Verifying secure session', 'Loading live market data', 'Loading volatility forecasts'].map((label, index) => ({ label, done: done[index] }))

  test('shows the legacy loader with progress that follows real steps', () => {
    const { rerender } = render(<Preloader steps={steps([false, false, false])} />)
    expect(screen.getByText('NEXUS AI QUANTUM')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Syncing Neural Interface...')
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '10')

    rerender(<Preloader steps={steps([true, false, false])} />)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40')
    expect(screen.getByRole('status')).toHaveTextContent('Loading live market data...')
  })

  test('leaves once every step has settled', () => {
    const { rerender } = render(<Preloader steps={steps([true, true, false])} />)
    rerender(<Preloader steps={steps([true, true, true])} />)
    act(() => vi.advanceTimersByTime(500))
    expect(screen.queryByText('NEXUS AI QUANTUM')).toBeNull()
  })

  test('never traps the user: it leaves after the failsafe even if a step hangs', () => {
    render(<Preloader steps={steps([true, false, false])} />)
    act(() => vi.advanceTimersByTime(8000))
    act(() => vi.advanceTimersByTime(500))
    expect(screen.queryByText('NEXUS AI QUANTUM')).toBeNull()
  })
})
