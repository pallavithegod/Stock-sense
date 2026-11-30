import { useEffect, useRef } from 'react'
import { Chart, registerables } from 'chart.js'
import type { ChartConfiguration } from 'chart.js'
import { applyChartTheme } from '../data/charts'
import { useTheme } from '../state/theme'

Chart.register(...registerables)

type ChartCanvasProps = {
  /** Must be memoised by the caller. A new function rebuilds the chart. */
  build: (ctx: CanvasRenderingContext2D) => ChartConfiguration
  label: string
  height?: number
  width?: number
  className?: string
}

/** Thin Chart.js wrapper: builds on mount, rebuilds when the theme changes, destroys on unmount. */
export function ChartCanvas({ build, label, height, width, className }: ChartCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const theme = useTheme()
  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return undefined
    applyChartTheme()
    const chart = new Chart(ctx, build(ctx))
    return () => chart.destroy()
  }, [build, theme])
  return <canvas aria-label={label} className={className} height={height} ref={canvasRef} role="img" width={width} />
}