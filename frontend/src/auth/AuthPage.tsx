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

  return (
    <section className="card auth-card">
      <p className="auth-kicker">Personal portfolio</p>
      <h2 className="auth-title">{isReset || isRecovery ? 'Reset your password' : isSignUp ? 'Create your account' : 'Sign in to StockSense'}</h2>
      <p className="muted">Market pages stay public. Sign in to view and manage your own portfolio.</p>
      {!configured ? <p className="banner-warn" role="alert">Authentication is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the frontend deployment.</p> : null}
      {initializationError ? <p className="banner-error" role="alert">Could not restore your sign-in session: {initializationError}</p> : null}
      {error ? <p className="banner-error" role="alert">{error}</p> : null}
      {message ? <p className="banner-ok" role="status">{message}</p> : null}
      <form className="auth-form" onSubmit={(event) => void submit(event)}>
        <label>Email
          <input autoComplete="email" disabled={!configured || submitting} onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
        </label>
        {!isReset ? (
          <label>{isRecovery ? 'New password' : 'Password'}
            <input autoComplete={isSignUp || isRecovery ? 'new-password' : 'current-password'} disabled={!configured || submitting} minLength={8} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
          </label>
        ) : null}
        <button className="btn btn--primary" disabled={!configured || submitting} type="submit">
          {submitting ? 'Please wait...' : isReset ? 'Send reset link' : isRecovery ? 'Save new password' : isSignUp ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <div className="auth-links">
        {effectiveMode !== 'sign-in' && !isRecovery ? (
          <button className="link-btn" onClick={() => changeMode('sign-in')} type="button">Back to sign in</button>
        ) : effectiveMode === 'sign-in' ? (
          <>
            <button className="link-btn" onClick={() => changeMode('sign-up')} type="button">Create an account</button>
            <button className="link-btn" onClick={() => changeMode('reset')} type="button">Forgot password?</button>
          </>
        ) : null}
      </div>
    </section>
  )
}
