import { useEffect, useRef } from 'react'
import Chart from 'chart.js/auto'
import type { ChartConfiguration } from 'chart.js'

type LegacyChartProps = {
  config: ChartConfiguration
  /** Accessible summary of what the chart shows. */
  label: string
}

/** Chart.js canvas with the lifecycle React needs: create on mount, update in place, destroy on unmount. */
export function LegacyChart({ config, label }: LegacyChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const chartRef = useRef<Chart | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const options = { ...(config.options ?? {}), ...(reduceMotion ? { animation: false as const } : {}) }
    if (chartRef.current) {
      chartRef.current.data = config.data
      chartRef.current.options = options
      chartRef.current.update(reduceMotion ? 'none' : undefined)
      return
    }
    chartRef.current = new Chart(canvas, { ...config, options } as ChartConfiguration)
  }, [config])

  useEffect(
    () => () => {
      chartRef.current?.destroy()
      chartRef.current = null
    },
    [],
  )

  return (
    <div className="nx-chart-wrap">
      <canvas aria-label={label} ref={canvasRef} role="img" />
    </div>
  )
}
