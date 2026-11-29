import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { BootScreen } from '../../src/components/BootScreen'
import { DataStatus } from '../../src/components/DataStatus'
import { GlobalSearch } from '../../src/components/GlobalSearch'
import { PriceChart } from '../../src/components/PriceChart'
import { ThemeControl } from '../../src/components/ThemeControl'

vi.mock('../../src/api/stocks', () => ({
  searchStocks: vi.fn(async (query: string) => {
    const all = [
      { symbol: 'INFY', display: 'INFY.NS', name: 'Infosys Limited' },
      { symbol: 'INDUSINDBK', display: 'INDUSINDBK.NS', name: 'IndusInd Bank' },
    ]
    return all.filter((stock) => stock.symbol.startsWith(query.toUpperCase()) || stock.name.toUpperCase().includes(query.toUpperCase()))
  }),
}))

describe('DataStatus', () => {
  test.each([
    ['live', 'Live'],
    ['cached', 'Cached'],
    ['estimated', 'Estimated'],
    ['demo', 'Demo'],
    ['unavailable', 'Unavailable'],
  ] as const)('shows a text label and an explanation for %s', (status, label) => {
    render(<DataStatus status={status} />)
    const badge = screen.getByText(label)
    expect(badge).toBeVisible()
    expect(badge.closest('[data-status]')).toHaveAttribute('data-status', status)
    expect(badge.closest('[data-status]')).toHaveAttribute('title')
  })

  test('uses a specific explanation when one is given', () => {
    render(<DataStatus detail="Mean of 84 forecasts." status="estimated" />)
    expect(screen.getByText(/Mean of 84 forecasts\./, { selector: '.sr-only' })).toBeInTheDocument()
  })
})

describe('PriceChart', () => {
  const bars = [100, 102, 101, 105, 103].map((close, index) => ({ timestamp: `2026-01-0${index + 1}T00:00:00Z`, close }))

  test('describes the series for assistive technology', () => {
    render(<PriceChart bars={bars} symbol="INFY" />)
    expect(screen.getByRole('img', { name: /INFY closing price from 2026-01-01 to 2026-01-05: low 100, high 105, last 103/ })).toBeInTheDocument()
  })

  test('draws nothing for fewer than two bars rather than a fake line', () => {
    const { container } = render(<PriceChart bars={bars.slice(0, 1)} symbol="INFY" />)
    expect(container).toBeEmptyDOMElement()
  })

  test('marks the forecast range only when one is supplied', () => {
    const { container, rerender } = render(<PriceChart bars={bars} symbol="INFY" />)
    expect(container.querySelector('.price-chart-range')).toBeNull()
    rerender(<PriceChart bars={bars} rangeHigh={110} rangeLow={98} symbol="INFY" />)
    expect(container.querySelector('.price-chart-range')).not.toBeNull()
  })
})

describe('GlobalSearch', () => {
  test('finds stocks, supports the keyboard and reports the chosen stock', async () => {
    const user = userEvent.setup()
    const onSelect = vi.fn()
    render(<GlobalSearch onSelect={onSelect} />)
    const box = screen.getByRole('combobox')
    expect(box).toHaveAttribute('aria-expanded', 'false')

    await user.type(box, 'IN')
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(2))
    expect(box).toHaveAttribute('aria-expanded', 'true')

    await user.keyboard('{ArrowDown}{Enter}')
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ symbol: 'INDUSINDBK' }))
    expect(box).toHaveValue('')
  })

  test('says so when nothing matches and closes on Escape', async () => {
    const user = userEvent.setup()
    render(<GlobalSearch onSelect={vi.fn()} />)
    const box = screen.getByRole('combobox')
    await user.type(box, 'ZZ')
    expect(await screen.findByText('No matching stocks.')).toBeVisible()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(box).toHaveAttribute('aria-expanded', 'false'))
  })
})

describe('ThemeControl', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('data-accent')
    window.localStorage.clear()
  })

  test('applies and remembers the chosen accent', async () => {
    const user = userEvent.setup()
    render(<ThemeControl />)
    await user.click(screen.getByRole('button', { name: 'Theme palette' }))
    await user.click(screen.getByRole('radio', { name: 'Violet' }))
    expect(document.documentElement).toHaveAttribute('data-accent', 'violet')
    expect(window.localStorage.getItem('stocksense.accent')).toBe('violet')

    await user.click(screen.getByRole('button', { name: 'Theme palette' }))
    await user.click(screen.getByRole('radio', { name: 'Cyan' }))
    expect(document.documentElement).not.toHaveAttribute('data-accent')
  })
})

describe('BootScreen', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  test('never appears when the session check is fast', () => {
    const { rerender } = render(<BootScreen loading />)
    act(() => vi.advanceTimersByTime(100))
    rerender(<BootScreen loading={false} />)
    act(() => vi.advanceTimersByTime(5000))
    expect(screen.queryByRole('status')).toBeNull()
  })

  test('appears for a slow check, then leaves when it finishes', () => {
    const { rerender } = render(<BootScreen loading />)
    act(() => vi.advanceTimersByTime(400))
    expect(screen.getByRole('status')).toHaveTextContent('Checking your sign-in session')
    rerender(<BootScreen loading={false} />)
    act(() => vi.advanceTimersByTime(10))
    expect(screen.queryByRole('status')).toBeNull()
  })

  test('gives up after the failsafe so a stuck check cannot trap the user', () => {
    render(<BootScreen loading />)
    act(() => vi.advanceTimersByTime(400))
    expect(screen.getByRole('status')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(4000))
    expect(screen.queryByRole('status')).toBeNull()
  })
})
