import { useSyncExternalStore } from 'react'

export type Theme = 'dark' | 'light'

const KEY = 'stocksense.theme'
const listeners = new Set<() => void>()

function stored(): Theme | null {
  try {
    const value = window.localStorage.getItem(KEY)
    return value === 'dark' || value === 'light' ? value : null
  } catch {
    return null
  }
}

function systemTheme(): Theme {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

/** The theme in effect: the saved choice, else the operating system preference. */
export function currentTheme(): Theme {
  return stored() ?? systemTheme()
}

export function applyTheme(theme: Theme = currentTheme()) {
  document.documentElement.setAttribute('data-theme', theme)
  document.documentElement.style.colorScheme = theme
}

export function setTheme(theme: Theme) {
  try {
    window.localStorage.setItem(KEY, theme)
  } catch {
    // Storage can be blocked (private mode); the choice then lasts for this visit only.
  }
  applyTheme(theme)
  for (const listener of listeners) listener()
}

export function toggleTheme() {
  setTheme(currentTheme() === 'dark' ? 'light' : 'dark')
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const media = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: light)') : null
  const onSystem = () => {
    if (!stored()) {
      applyTheme()
      listener()
    }
  }
  media?.addEventListener('change', onSystem)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    media?.removeEventListener('change', onSystem)
    window.removeEventListener('storage', listener)
  }
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme, () => 'dark')
}
