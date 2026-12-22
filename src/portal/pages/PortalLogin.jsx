import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { api, isApiConfigured, resetTokenFromUrl } from '../lib/apiClient'
import { useAuth } from '../context/auth-context'
import { BrandLogo } from '../components/BrandMark'
import './portal.css'

// Network failures (service down or misconfigured) surface as "Failed to fetch";
// show something a client can act on instead.
function friendlyError(error) {
  const message = error?.message || ''
  if (/failed to fetch|networkerror|load failed/i.test(message)) {
    return 'The portal is temporarily unreachable. Please try again shortly, or contact Metlamarc directly.'
  }
  if (/invalid login credentials/i.test(message)) return 'That email and password combination is not recognised.'
  if (/email not confirmed/i.test(message)) return 'Please confirm your email address using the link we sent you, then sign in.'
  return message
}

const highlights = [
  'Follow project delivery and milestones',
  'View and download quotes and invoices',
  'Raise and track support requests',
  'Two-factor authentication for administrator accounts',
]

const TITLES = {
  signin: { heading: 'Sign in', sub: 'Access your Metlamarc Group account.' },
  signup: { heading: 'Create a client account', sub: 'For existing Metlamarc clients. Use the email address we have on file.' },
  reset: { heading: 'Reset your password', sub: 'We will email you a secure link to choose a new password.' },
  recover: { heading: 'Choose a new password', sub: 'Use at least 10 characters. Avoid passwords you use elsewhere.' },
}

// Result of the email confirmation link (/portal/login/?verified=1 or 0).
const verifiedParam = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('verified') : null
const initialFeedback =
  verifiedParam === '1'
    ? { type: 'success', text: 'Email confirmed. Sign in to continue.' }
    : verifiedParam === '0'
      ? { type: 'error', text: 'That confirmation link is invalid or has expired.' }
      : null

function PortalLogin() {
  const { session, role, loading } = useAuth()
  const [mode, setMode] = useState(resetTokenFromUrl ? 'recover' : 'signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [feedback, setFeedback] = useState(initialFeedback)
  const [submitting, setSubmitting] = useState(false)

  if (!isApiConfigured) return null
  if (mode !== 'recover' && !loading && session && role === 'admin') return <Navigate to="/admin" replace />
  if (mode !== 'recover' && !loading && session && role === 'client') return <Navigate to="/client" replace />

  const switchModeKeepFeedback = (next) => {
    setMode(next)
    setPassword('')
  }

  const switchMode = (next) => {
    setMode(next)
    setFeedback(null)
    setPassword('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setFeedback(null)
    setSubmitting(true)

    if (mode === 'signin') {
      const { error } = await api.auth.signInWithPassword({ email, password })
      if (error) setFeedback({ type: 'error', text: friendlyError(error) })
    } else if (mode === 'signup') {
      const { data, error } = await api.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName } },
      })
      if (error) setFeedback({ type: 'error', text: friendlyError(error) })
      else {
        setFeedback({
          type: 'success',
          text: data?.emailSent
            ? 'Account created. Check your inbox and confirm your email address to link it to your company, then sign in.'
            : 'Account created. You can sign in now. Metlamarc will link it to your company’s records shortly.',
        })
        switchModeKeepFeedback('signin')
      }
    } else if (mode === 'reset') {
      const { data, error } = await api.auth.resetPasswordForEmail(email)
      // Same message either way, so the form does not reveal which emails have accounts.
      if (error) setFeedback({ type: 'error', text: friendlyError(error) })
      else if (data?.emailConfigured === false)
        setFeedback({ type: 'error', text: 'Password reset by email is not available yet. Contact Metlamarc and an administrator will reset it for you.' })
      else setFeedback({ type: 'success', text: 'If an account exists for that email, a reset link is on its way. The link expires in 1 hour.' })
    } else if (mode === 'recover') {
      const { error } = await api.auth.confirmPasswordReset(resetTokenFromUrl, password)
      if (error) setFeedback({ type: 'error', text: friendlyError(error) })
      else {
        window.history.replaceState(null, '', window.location.pathname)
        setFeedback({ type: 'success', text: 'Password updated. Sign in with your new password.' })
        switchModeKeepFeedback('signin')
      }
    }

    setSubmitting(false)
  }

  const { heading, sub } = TITLES[mode]
  const needsPassword = mode !== 'reset'
  const needsEmail = mode !== 'recover'
  const submitLabel = { signin: 'Sign in', signup: 'Create account', reset: 'Send reset link', recover: 'Save new password' }[mode]

  return (
    <div className="auth-shell">
      <aside className="auth-aside">
        <div className="auth-aside-grid" aria-hidden="true" />
        <div className="auth-aside-glow" aria-hidden="true" />
        <a href="/" className="auth-aside-logo" aria-label="Metlamarc Group home">
          <BrandLogo tone="dark" />
        </a>
        <div className="auth-aside-body">
          <p className="auth-eyebrow">Client &amp; Admin Portal</p>
          <h1>Your projects, billing and support in one secure place.</h1>
          <ul className="auth-highlights">
            {highlights.map((h) => (
              <li key={h}>
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M7.6 13.2 4.4 10l-1.1 1.1 4.3 4.3 9.1-9.1-1.1-1.1z" fill="currentColor" />
                </svg>
                {h}
              </li>
            ))}
          </ul>
        </div>
        <p className="auth-aside-foot">Engineering Technology. Securing Possibilities.</p>
      </aside>

      <main className="auth-panel">
        <div className="auth-form-wrap">
          <div className="auth-mobile-logo">
            <BrandLogo tone="light" />
          </div>

          <h2>{heading}</h2>
          <p className="auth-sub">{sub}</p>

          {mode === 'signin' || mode === 'signup' ? (
            <div className="login-mode-switch" role="tablist" aria-label="Account access">
              <button type="button" role="tab" aria-selected={mode === 'signin'} className={mode === 'signin' ? 'is-active' : ''} onClick={() => switchMode('signin')}>
                Sign in
              </button>
              <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'is-active' : ''} onClick={() => switchMode('signup')}>
                New client account
              </button>
            </div>
          ) : null}

          <form className="login-form" onSubmit={handleSubmit}>
            {mode === 'signup' ? (
              <label>
                Full name
                <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} required autoComplete="name" />
              </label>
            ) : null}

            {needsEmail ? (
              <label>
                Work email
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" required autoComplete="email" />
              </label>
            ) : null}

            {needsPassword ? (
              <label>
                <span className="auth-label-row">
                  {mode === 'recover' ? 'New password' : 'Password'}
                  {mode === 'signin' ? (
                    <button type="button" className="auth-link" onClick={() => switchMode('reset')}>
                      Forgot password?
                    </button>
                  ) : null}
                </span>
                <span className="auth-password">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={mode === 'signin' ? undefined : 10}
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  />
                  <button type="button" className="auth-reveal" onClick={() => setShowPassword((v) => !v)} aria-pressed={showPassword}>
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </span>
              </label>
            ) : null}

            {feedback ? (
              <p className={`login-feedback is-${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
                {feedback.text}
              </p>
            ) : null}

            <button className="btn btn-primary auth-submit" type="submit" disabled={submitting}>
              {submitting ? 'Please wait…' : submitLabel}
            </button>

            {mode === 'signup' ? (
              <p className="form-note">
                Your account links to your company automatically when this email matches the contact on file. If your projects don’t appear, contact us and we
                will link it for you.
              </p>
            ) : null}

            {mode === 'reset' ? (
              <button type="button" className="auth-link auth-link-center" onClick={() => switchMode('signin')}>
                Back to sign in
              </button>
            ) : null}
          </form>

          <div className="auth-footer">
            <span className="auth-secure">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M10 1.7 3.3 4.2v5c0 4.2 2.9 8 6.7 9.1 3.8-1.1 6.7-4.9 6.7-9.1v-5z" fill="none" stroke="currentColor" strokeWidth="1.6" />
              </svg>
              Encrypted connection
            </span>
            <a href="/">Back to the Metlamarc website</a>
          </div>
        </div>
      </main>
    </div>
  )
}

export default PortalLogin
