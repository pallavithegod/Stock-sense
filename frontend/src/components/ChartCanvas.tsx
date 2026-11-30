import { useEffect, useRef } from 'react'
import { Chart, registerables } from 'chart.js'
import type { ChartConfiguration } from 'chart.js'

Chart.register(...registerables)
// Defaults copied from the Nexus AI reference (nexus-ai.js).
Chart.defaults.color = '#888890'
Chart.defaults.font.family = 'Inter, sans-serif'
Chart.defaults.font.size = 10.5
Chart.defaults.plugins.legend.display = false
Chart.defaults.plugins.tooltip.backgroundColor = '#1c1c22'
Chart.defaults.plugins.tooltip.titleColor = '#4fd1c5'
Chart.defaults.plugins.tooltip.bodyColor = '#e2e2e4'
Chart.defaults.plugins.tooltip.borderColor = 'rgba(255,255,255,0.08)'
Chart.defaults.plugins.tooltip.borderWidth = 1
Chart.defaults.plugins.tooltip.cornerRadius = 6
Chart.defaults.plugins.tooltip.padding = 8
Chart.defaults.plugins.tooltip.displayColors = false

type ChartCanvasProps = {
  /** Must be memoised by the caller. A new function rebuilds the chart. */
  build: (ctx: CanvasRenderingContext2D) => ChartConfiguration
  label: string
  height?: number
  width?: number
  className?: string
}

/** Thin Chart.js wrapper: builds on mount, destroys on change or unmount. */
export function ChartCanvas({ build, label, height, width, className }: ChartCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return undefined
    const chart = new Chart(ctx, build(ctx))
    return () => chart.destroy()
  }, [build])
  return <canvas aria-label={label} className={className} height={height} ref={canvasRef} role="img" width={width} />
}
