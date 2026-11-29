import { useEffect, useId, useRef, useState } from 'react'
import { ACCENTS, applyAccent, readStoredAccent, storeAccent } from '../theme/accent'
import type { AccentId } from '../theme/accent'

/** Accent palette picker. Persists the choice and sets `data-accent` on the document element. */
export function ThemeControl() {
  const menuId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [accent, setAccent] = useState<AccentId>(() => readStoredAccent())

  useEffect(() => {
    applyAccent(accent)
  }, [accent])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div className="theme-control" ref={rootRef}>
      <button
        aria-controls={menuId}
        aria-expanded={open}
        aria-label="Theme palette"
        className="stocksense-icon-btn"
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        <span aria-hidden="true" className="theme-swatch" data-accent-preview={accent} />
      </button>
      {open ? (
        <div className="theme-menu" id={menuId} role="radiogroup" aria-label="Accent colour">
          {ACCENTS.map((option) => (
            <button
              aria-checked={option.id === accent}
              className={option.id === accent ? 'active' : ''}
              key={option.id}
              onClick={() => {
                setAccent(option.id)
                storeAccent(option.id)
                setOpen(false)
              }}
              role="radio"
              type="button"
            >
              <span aria-hidden="true" className="theme-swatch" data-accent-preview={option.id} />
              {option.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
