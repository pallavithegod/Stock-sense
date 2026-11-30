import type { ChartConfiguration } from 'chart.js'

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

