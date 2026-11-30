import { useState } from 'react'
import type { FormEvent } from 'react'
import { useAuth } from './useAuth'

type AuthMode = 'sign-in' | 'sign-up' | 'reset' | 'recovery'

export function AuthPage() {
  const { configured, initializationError, recovery, signIn, signUp, resetPassword, updatePassword } = useAuth()
  const [mode, setMode] = useState<AuthMode>('sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const effectiveMode = recovery ? 'recovery' : mode
  const isReset = effectiveMode === 'reset'
  const isSignUp = effectiveMode === 'sign-up'
  const isRecovery = effectiveMode === 'recovery'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setMessage(null)
    setSubmitting(true)
    try {
      if (isReset) {
        await resetPassword(email)
        setMessage('If an account exists for that email, a password-reset link is on its way.')
      } else if (isRecovery) {
        await updatePassword(password)
        setMessage('Your password has been updated.')
      } else if (isSignUp) {
        const hasSession = await signUp(email, password)
        setMessage(hasSession ? 'Your account is ready.' : 'Account created. Check your email to confirm your address before signing in.')
      } else {
        await signIn(email, password)
        setMessage('Signed in successfully.')
      }
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Authentication request failed.')
    } finally {
      setSubmitting(false)
    }
  }

  function changeMode(next: AuthMode) {
    setMode(next)
    setError(null)
    setMessage(null)
  }

  const heading = isReset ? 'Reset your password' : isRecovery ? 'Choose a new password' : isSignUp ? 'Create your account' : 'Welcome back'
  const blurb = isReset ? 'Enter your email and we will send a reset link.' : isRecovery ? 'Pick a new password for your account.' : isSignUp ? 'Track holdings, lots and FIFO sells in one private place.' : 'Sign in to see your portfolio, lots and sell simulations.'

  return (
    <section className="auth-shell">
      <aside className="auth-brand">
        <div className="auth-logo"><i aria-hidden="true" className="fa-solid fa-atom" /></div>
        <h2>NEXUS AI <span>QUANTUM</span></h2>
        <p>Market intelligence for Indian equities.</p>
        <ul>
          <li><i aria-hidden="true" className="fa-solid fa-briefcase" /> Private portfolio with FIFO lot accounting</li>
          <li><i aria-hidden="true" className="fa-solid fa-chart-line" /> 5-day volatility ranges for tracked stocks</li>
          <li><i aria-hidden="true" className="fa-solid fa-shield-halved" /> Only you can see your holdings</li>
        </ul>
      </aside>

      <div className="auth-panel">
        {!isReset && !isRecovery ? (
          <div className="auth-tabs" role="tablist">
            <button aria-selected={!isSignUp} className={isSignUp ? 'auth-tab' : 'auth-tab auth-tab--active'} onClick={() => changeMode('sign-in')} role="tab" type="button">Sign in</button>
            <button aria-selected={isSignUp} className={isSignUp ? 'auth-tab auth-tab--active' : 'auth-tab'} onClick={() => changeMode('sign-up')} role="tab" type="button">Create account</button>
          </div>
        ) : null}
        <h2 className="auth-title">{heading}</h2>
        <p className="muted">{blurb}</p>
        <p className="auth-note"><i aria-hidden="true" className="fa-solid fa-lock-open" /> Market pages stay public. Only the portfolio needs an account.</p>

        {!configured ? <p className="banner-warn" role="alert">Authentication is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the frontend deployment.</p> : null}
        {initializationError ? <p className="banner-error" role="alert">Could not restore your sign-in session: {initializationError}</p> : null}
        {error ? <p className="banner-error" role="alert">{error}</p> : null}
        {message ? <p className="banner-ok" role="status">{message}</p> : null}

        <form className="auth-form" onSubmit={(event) => void submit(event)}>
          <label>Email
            <span className="input-icon"><i aria-hidden="true" className="fa-regular fa-envelope" />
              <input autoComplete="email" disabled={!configured || submitting} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required type="email" value={email} />
            </span>
          </label>
          {!isReset ? (
            <label>{isRecovery ? 'New password' : 'Password'}
              <span className="input-icon"><i aria-hidden="true" className="fa-solid fa-key" />
                <input autoComplete={isSignUp || isRecovery ? 'new-password' : 'current-password'} disabled={!configured || submitting} minLength={8} onChange={(event) => setPassword(event.target.value)} placeholder={isSignUp || isRecovery ? 'At least 8 characters' : 'Your password'} required type={showPassword ? 'text' : 'password'} value={password} />
                <button aria-label={showPassword ? 'Hide password' : 'Show password'} className="input-toggle" onClick={() => setShowPassword((value) => !value)} type="button"><i aria-hidden="true" className={`fa-regular ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`} /></button>
              </span>
            </label>
          ) : null}
          <button className="btn btn--primary btn--block" disabled={!configured || submitting} type="submit">
            {submitting ? 'Please wait...' : isReset ? 'Send reset link' : isRecovery ? 'Save new password' : isSignUp ? 'Create account' : 'Sign in'}
          </button>
        </form>

        <div className="auth-links">
          {effectiveMode === 'sign-in' ? <button className="link-btn" onClick={() => changeMode('reset')} type="button">Forgot password?</button> : null}
          {isReset ? <button className="link-btn" onClick={() => changeMode('sign-in')} type="button">Back to sign in</button> : null}
        </div>
      </div>
    </section>
  )
}