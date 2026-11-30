import { Chart } from 'chart.js'
import type { ChartConfiguration } from 'chart.js'

/** Reads a CSS custom property from the active theme. */
export function cssVar(name: string, fallback = '#888'): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

/** Points Chart.js defaults at the active theme tokens (called before every chart is built). */
export function applyChartTheme() {
  Chart.defaults.color = cssVar('--text-muted')
  Chart.defaults.borderColor = cssVar('--border')
  Chart.defaults.font.family = 'Inter, sans-serif'
  Chart.defaults.font.size = 10.5
  Chart.defaults.plugins.legend.display = false
  Chart.defaults.plugins.tooltip.backgroundColor = cssVar('--surface-2')
  Chart.defaults.plugins.tooltip.titleColor = cssVar('--teal')
  Chart.defaults.plugins.tooltip.bodyColor = cssVar('--text')
  Chart.defaults.plugins.tooltip.borderColor = cssVar('--border')
  Chart.defaults.plugins.tooltip.borderWidth = 1
  Chart.defaults.plugins.tooltip.cornerRadius = 6
  Chart.defaults.plugins.tooltip.padding = 8
  Chart.defaults.plugins.tooltip.displayColors = false
}

/** Axis-less line used for the sidebar and card sparklines. */
export function sparkConfig(data: number[], color: string, fill?: string): ChartConfiguration {
  return {
    type: 'line',
    data: {
      labels: data.map((_, index) => index),
      datasets: [
        {
          data,
          borderColor: color,
          backgroundColor: fill ?? 'transparent',
          fill: Boolean(fill),
          pointRadius: 0,
          borderWidth: 1.6,
          tension: 0.42,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 600 },
      scales: { x: { display: false }, y: { display: false } },
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
    },
  }
}

