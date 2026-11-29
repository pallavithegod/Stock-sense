import { useEffect, useState } from 'react'

export type BootStep = { label: string; done: boolean }

// The loader never blocks the app for longer than this, even if a request hangs.
const FAILSAFE_MS = 8000

/**
 * The legacy full-screen loader, driven by real start-up work.
 *
 * Progress is 10% for the shell plus an equal share for each finished step (sign-in session,
 * market data, forecasts). A step counts as finished when its request succeeds or fails, so a
 * backend outage still lets the user in; the pages then show their own error states.
 */
export function Preloader({ steps }: { steps: BootStep[] }) {
  const [expired, setExpired] = useState(false)
  const [gone, setGone] = useState(false)
  const completed = steps.filter((step) => step.done).length
  const allDone = completed === steps.length
  const visible = !allDone && !expired

  useEffect(() => {
    const timer = window.setTimeout(() => setExpired(true), FAILSAFE_MS)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (visible) return
    // Let the fade-out finish, then remove the overlay from the page entirely.
    const timer = window.setTimeout(() => setGone(true), 450)
    return () => window.clearTimeout(timer)
  }, [visible])

  if (gone) return null
  const progress = 10 + (90 * completed) / Math.max(steps.length, 1)
  const current = steps.find((step) => !step.done)
  const status = completed === 0 ? 'Syncing Neural Interface...' : current ? `${current.label}...` : 'Neural Interface Ready'

  return (
    <div
      aria-hidden={!visible}
      className={visible ? undefined : 'nx-preloader-hidden'}
      id="globalLoader"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        background: '#0a0b0d',
        zIndex: 99999,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div className="loader-content" style={{ textAlign: 'center' }}>
        <i aria-hidden="true" className="fas fa-atom fa-spin" style={{ fontSize: '80px', color: '#00ffff', marginBottom: '25px' }} />
        <h1 style={{ color: 'white', fontFamily: 'sans-serif', letterSpacing: '8px', fontWeight: 200, marginBottom: '30px' }}>
          NEXUS AI QUANTUM
        </h1>
        <div
          aria-label="Start-up progress"
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={Math.round(progress)}
          role="progressbar"
          style={{
            width: '320px',
            height: '6px',
            background: 'rgba(255,255,255,0.05)',
            position: 'relative',
            overflow: 'hidden',
            borderRadius: '3px',
            boxShadow: '0 0 15px rgba(0,255,255,0.2)',
            margin: '0 auto',
          }}
        >
          <div
            id="globalLoaderProgress"
            style={{
              width: `${progress}%`,
              height: '100%',
              background: 'linear-gradient(90deg, #ff0055, #ffcc00, #39ff14, #00ffff)',
              position: 'absolute',
              top: 0,
              left: 0,
              transition: 'width 0.5s ease',
              boxShadow: '0 0 10px #00ffff',
            }}
          />
        </div>
        <p
          aria-live="polite"
          id="globalLoaderStatus"
          role="status"
          style={{ color: '#6e7681', marginTop: '15px', fontSize: '10px', textTransform: 'uppercase', letterSpacing: '2px' }}
        >
          {status}
        </p>
        <div style={{ marginTop: '40px', color: 'rgba(255,255,255,0.3)', fontSize: '11px', fontFamily: "'Courier New', monospace", letterSpacing: '1px' }}>
          DEVELOPED BY <span style={{ color: '#00ffff', fontWeight: 'bold' }}>AVINASH JAIN</span>
        </div>
      </div>
    </div>
  )
}
