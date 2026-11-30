import { expect, test } from '@playwright/test'

// Not run in CI by default. Needs `npx playwright install` and a running dev server (see playwright.e2e.config.ts).
const forecast = (symbol: string, vol: number) => ({
  symbol, as_of_date: '2026-11-27', horizon_days: 5, model_version: 'v1', last_close: 100, expected_volatility_pct: vol, annualized_volatility_pct: vol * 5,
  ranges: { '80': { nominal_coverage: 0.8, low_pct: -vol, high_pct: vol, low_price: 90, high_price: 110 }, '90': { nominal_coverage: 0.9, low_pct: -vol * 1.3, high_pct: vol * 1.3, low_price: 88, high_price: 112 } },
})

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/**', async (route) => {
    const url = route.request().url()
    const data = url.includes('/forecasts/volatility/scorecard')
      ? { status: 'insufficient_data' }
      : url.includes('/forecasts/volatility')
        ? { status: 'ok', as_of_date: '2026-11-27', horizon_days: 5, forecasts: [forecast('INFY', 1), forecast('RELIANCE', 4)] }
        : url.includes('/news')
          ? { articles: [{ title: 'Markets rally', source: 'Wire' }] }
          : {}
    await route.fulfill({ json: { success: true, data } })
  })
})

test('guests see the dashboard without signing in', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Market Indices')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Stocks' })).toHaveCount(0)
})

test('selecting a stock row opens the analysis modal', async ({ page }) => {
  await page.goto('/predictions')
  await page.getByRole('row', { name: /INFY/ }).first().click()
  await expect(page.getByRole('dialog', { name: 'INFY analysis' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('portfolio asks guests to sign in', async ({ page }) => {
  await page.goto('/portfolio')
  await expect(page.getByText('Sign in to StockSense')).toBeVisible()
})
