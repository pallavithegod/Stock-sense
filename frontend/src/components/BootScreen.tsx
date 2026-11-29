import { useEffect, useState } from 'react'

// Show the screen only if the session check is genuinely slow, so a fast load never flashes it,
// and never keep it up longer than the failsafe so a stuck check cannot trap the user.
const SHOW_AFTER_MS = 300
const FAILSAFE_MS = 4000

/** Initialisation overlay. It reflects one real thing: the sign-in session check (`loading`). */
export function BootScreen({ loading }: { loading: boolean }) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!loading) {
      const hide = window.setTimeout(() => setVisible(false), 0)
      return () => window.clearTimeout(hide)
    }
    const show = window.setTimeout(() => setVisible(true), SHOW_AFTER_MS)
    const failsafe = window.setTimeout(() => setVisible(false), FAILSAFE_MS)
    return () => {
      window.clearTimeout(show)
      window.clearTimeout(failsafe)
    }
  }, [loading])

  if (!visible) return null
  return (
    <div className="boot-screen" role="status">
      <span aria-hidden="true" className="stocksense-atom boot-atom" />
      <strong>StockSense</strong>
      <span>Checking your sign-in session…</span>
    </div>
  )
}
