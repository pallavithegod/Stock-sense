import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { DataStatus } from '../../src/components/DataStatus'
import { GlobalSearch } from '../../src/components/GlobalSearch'
import { ThemeToggle } from '../../src/components/ThemeToggle'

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

describe('GlobalSearch', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: { status: 'ok', forecasts: [] } }) })))
  })
  afterEach(() => vi.unstubAllGlobals())

  test('suggests matching NSE stocks from the whole directory as you type', async () => {
    const user = userEvent.setup()
    render(<GlobalSearch onSelect={vi.fn()} />)
    const box = screen.getByRole('combobox')
    expect(box).toHaveAttribute('aria-expanded', 'false')
    await user.type(box, 'infosys')
    await waitFor(() => expect(screen.getAllByRole('option').length).toBeGreaterThan(0))
    expect(screen.getAllByRole('option')[0]).toHaveTextContent(/INFY/)
    expect(box).toHaveAttribute('aria-expanded', 'true')
  })

  test('keyboard selection reports the stock and clears the box', async () => {
    const user = userEvent.setup()
    const onSelect = vi.fn()
    render(<GlobalSearch onSelect={onSelect} />)
    const box = screen.getByRole('combobox')
    await user.type(box, 'tcs')
    await waitFor(() => expect(screen.getAllByRole('option').length).toBeGreaterThan(0))
    await user.keyboard('{Enter}')
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ symbol: 'TCS' }))
    expect(box).toHaveValue('')
  })

  test('says so when nothing matches and closes on Escape', async () => {
    const user = userEvent.setup()
    render(<GlobalSearch onSelect={vi.fn()} />)
    const box = screen.getByRole('combobox')
    await user.type(box, 'qqzzxx')
    expect(await screen.findByText('No matching NSE or BSE stocks.')).toBeVisible()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(box).toHaveAttribute('aria-expanded', 'false'))
  })
})

describe('ThemeToggle', () => {
  afterEach(() => {
    window.localStorage.clear()
    document.documentElement.setAttribute('data-theme', 'dark')
  })

  test('switches between dark and light, applies it to the page and remembers it', async () => {
    const user = userEvent.setup()
    document.documentElement.setAttribute('data-theme', 'dark')
    window.localStorage.setItem('stocksense.theme', 'dark')
    render(<ThemeToggle />)
    await user.click(screen.getByRole('button', { name: 'Switch to light mode' }))
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')
    expect(window.localStorage.getItem('stocksense.theme')).toBe('light')
    await user.click(screen.getByRole('button', { name: 'Switch to dark mode' }))
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
  })
})