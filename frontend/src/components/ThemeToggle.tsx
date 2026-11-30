import { toggleTheme, useTheme } from '../state/theme'

/** Switches between the dark and light Nexus themes. */
export function ThemeToggle() {
  const theme = useTheme()
  const next = theme === 'dark' ? 'light' : 'dark'
  return (
    <button aria-label={`Switch to ${next} mode`} aria-pressed={theme === 'light'} className="theme-toggle" onClick={toggleTheme} title={`Switch to ${next} mode`} type="button">
      <i aria-hidden="true" className={`fa-solid ${theme === 'dark' ? 'fa-sun' : 'fa-moon'}`} />
      <span className="theme-toggle-label">{theme === 'dark' ? 'Light' : 'Dark'}</span>
    </button>
  )
}
