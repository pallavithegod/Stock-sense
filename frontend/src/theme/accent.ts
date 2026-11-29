export type AccentId = 'cyan' | 'green' | 'amber' | 'violet'

export const ACCENTS: Array<{ id: AccentId; label: string }> = [
  { id: 'cyan', label: 'Cyan' },
  { id: 'green', label: 'Green' },
  { id: 'amber', label: 'Amber' },
  { id: 'violet', label: 'Violet' },
]

const STORAGE_KEY = 'stocksense.accent'

function isAccent(value: unknown): value is AccentId {
  return ACCENTS.some((accent) => accent.id === value)
}

export function readStoredAccent(): AccentId {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    return isAccent(stored) ? stored : 'cyan'
  } catch {
    return 'cyan'
  }
}

export function storeAccent(accent: AccentId) {
  try {
    window.localStorage.setItem(STORAGE_KEY, accent)
  } catch {
    // Storage can be blocked (private mode); the choice then lasts for this session only.
  }
}

export function applyAccent(accent: AccentId) {
  if (accent === 'cyan') document.documentElement.removeAttribute('data-accent')
  else document.documentElement.setAttribute('data-accent', accent)
}
