import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/apiClient'
import { useAuth } from '../context/auth-context'
import { BrandLogo } from './BrandMark'

// Two-step verification: authenticator apps (TOTP), optional email codes, and one-time recovery codes.
//
// - Admins MUST enrol a factor and verify it on every sign-in (aal2).
// - Clients may opt in from the Security tab; once enrolled they are
//   challenged at sign-in too.

/** Returns { loading, current, next, refresh } for the session's assurance level. */
export function useAssurance() {
  const [state, setState] = useState({ loading: true, current: null, next: null })

  const refresh = useCallback(async () => {
    const { data, error } = await api.auth.mfa.getAuthenticatorAssuranceLevel()
    if (error) {
      setState({ loading: false, current: null, next: null, error: error.message })
      return
    }
    setState({ loading: false, current: data.currentLevel, next: data.nextLevel, methods: data.methods || null })
  }, [])

  useEffect(() => {
    // Defer to a microtask so the state update never runs synchronously in the effect body.
    Promise.resolve().then(refresh)
  }, [refresh])

  return { ...state, refresh }
}

async function authCall(action, payload = {}) {
  const res = await fetch(`/api/auth/${action}/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), credentials: 'same-origin' })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body?.error?.message || 'Something went wrong')
  return body
}

/** Six boxes for a six-digit code. Typing, pasting and backspace all work; a full code submits itself. */
export function CodeBoxes({ onComplete, disabled, autoFocus = true }) {
  const [digits, setDigits] = useState(['', '', '', '', '', ''])
  const refs = useRef([])
  const setAt = (i, value) => {
    const clean = value.replace(/\D/g, '')
    if (!clean) {
      setDigits((d) => d.map((x, j) => (j === i ? '' : x)))
      return
    }
    const next = [...digits]
    for (let k = 0; k < clean.length && i + k < 6; k++) next[i + k] = clean[k]
    setDigits(next)
    const focusAt = Math.min(i + clean.length, 5)
    refs.current[focusAt]?.focus()
    if (next.every(Boolean)) onComplete(next.join(''), () => setDigits(['', '', '', '', '', '']))
  }
  return (
    <div className="code-boxes" role="group" aria-label="Six-digit code">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => (refs.current[i] = el)}
          value={d}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          maxLength={6}
          aria-label={`Digit ${i + 1}`}
          autoFocus={autoFocus && i === 0}
          onChange={(e) => setAt(i, e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !digits[i] && i > 0) refs.current[i - 1]?.focus()
            if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus()
            if (e.key === 'ArrowRight' && i < 5) refs.current[i + 1]?.focus()
          }}
          onFocus={(e) => e.target.select()}
        />
      ))}
    </div>
  )
}

function useCopy() {
  const [copied, setCopied] = useState(false)
  const copy = (text) =>
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    })
  return [copied, copy]
}

/** One-time recovery codes, shown once after set-up or when a new set is made. */
export function RecoveryCodes({ codes, onDone, doneLabel = 'Continue' }) {
  const [saved, setSaved] = useState(false)
  const [copied, copy] = useCopy()
  const text = `Metlamarc Group portal recovery codes\nEach code works once. Keep them somewhere safe.\n\n${codes.join('\n')}\n`
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    a.download = 'metlamarc-recovery-codes.txt'
    a.click()
    URL.revokeObjectURL(a.href)
  }
  return (
    <div className="mfa-recovery">
      <div className="mfa-callout">
        <strong>Save your recovery codes</strong>
        <span>If you lose your phone, each code lets you sign in once. They are shown only now.</span>
      </div>
      <ol className="recovery-grid">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ol>
      <div className="mfa-actions-row">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => copy(codes.join('\n'))}>
          {copied ? 'Copied' : 'Copy all'}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={download}>
          Download
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => window.print()}>
          Print
        </button>
      </div>
      <label className="mfa-confirm">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />I have saved these codes somewhere safe
      </label>
      <button type="button" className="btn btn-primary mfa-submit" disabled={!saved} onClick={onDone}>
        {doneLabel}
      </button>
    </div>
  )
}

/** Enrol a new authenticator app: scan, confirm a code, then save recovery codes. */
export function MfaEnroll({ onDone, onCancel }) {
  const [factor, setFactor] = useState(null)
  const [error, setError] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [codes, setCodes] = useState(null)
  const [copied, copy] = useCopy()

  useEffect(() => {
    let active = true
    ;(async () => {
      const { data: list } = await api.auth.mfa.listFactors()
      for (const f of list?.all ?? []) {
        if (f.status === 'unverified') await api.auth.mfa.unenroll({ factorId: f.id })
      }
      const { data, error: enrollError } = await api.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}` })
      if (!active) return
      if (enrollError) return setError(enrollError.message)
      setFactor(data)
    })()
    return () => {
      active = false
    }
  }, [])

  const verify = async (code, clear) => {
    setSubmitting(true)
    setError(null)
    const { error: verifyError } = await api.auth.mfa.challengeAndVerify({ factorId: factor.id, code })
    if (verifyError) {
      setSubmitting(false)
      clear()
      return setError(verifyError.message)
    }
    try {
      const r = await authCall('recovery-codes')
      setCodes(r.codes)
    } catch {
      onDone?.()
    }
    setSubmitting(false)
  }

  if (codes) return <RecoveryCodes codes={codes} onDone={onDone} doneLabel="Done, take me in" />

  const key = factor?.totp.secret || ''
  return (
    <div className="mfa-enroll">
      {error ? <p className="form-error">{error}</p> : null}
      {factor ? (
        <>
          <div className="mfa-step">
            <span className="mfa-step-no">1</span>
            <div>
              <strong>Scan with your authenticator app</strong>
              <span>Google Authenticator, Microsoft Authenticator, 1Password or Authy.</span>
            </div>
          </div>
          <div className="mfa-qr">
            <img src={factor.totp.qr_code} alt="QR code for your authenticator app" width="168" height="168" />
            <div className="mfa-key">
              <span>Can't scan? Enter this key</span>
              <code>{key.match(/.{1,4}/g)?.join(' ')}</code>
              <button type="button" className="mfa-copy" onClick={() => copy(key)}>
                {copied ? 'Copied' : 'Copy key'}
              </button>
            </div>
          </div>
          <div className="mfa-step">
            <span className="mfa-step-no">2</span>
            <div>
              <strong>Enter the 6-digit code it shows</strong>
              <span>The code changes every 30 seconds.</span>
            </div>
          </div>
          <CodeBoxes onComplete={verify} disabled={submitting} />
          <p className="mfa-status" aria-live="polite">
            {submitting ? 'Checking…' : '\u00a0'}
          </p>
        </>
      ) : !error ? (
        <p className="mfa-status">Preparing your QR code…</p>
      ) : null}
      {onCancel ? (
        <button className="btn btn-ghost btn-sm" type="button" onClick={onCancel}>
          Cancel
        </button>
      ) : null}
    </div>
  )
}

/** Raise the session to aal2 with the app, an emailed code, or a recovery code. */
export function MfaChallenge({ onDone, methods }) {
  const hasApp = (methods?.totp ?? 1) > 0
  const [mode, setMode] = useState(hasApp ? 'app' : 'email')
  const [error, setError] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [sentTo, setSentTo] = useState(null)
  const [recovery, setRecovery] = useState('')

  const verifyApp = async (code, clear) => {
    setSubmitting(true)
    setError(null)
    const { data: list, error: listError } = await api.auth.mfa.listFactors()
    const factor = list?.totp?.[0]
    if (listError || !factor) {
      setSubmitting(false)
      return setError(listError?.message || 'No authenticator found on this account.')
    }
    const { error: verifyError } = await api.auth.mfa.challengeAndVerify({ factorId: factor.id, code })
    setSubmitting(false)
    if (verifyError) {
      clear()
      return setError(verifyError.message)
    }
    onDone?.()
  }

  const sendEmail = async () => {
    setError(null)
    setSubmitting(true)
    try {
      const r = await authCall('email-code-send')
      setSentTo(r.to)
    } catch (err) {
      setError(err.message)
    }
    setSubmitting(false)
  }

  const verifyEmail = async (code, clear) => {
    setSubmitting(true)
    setError(null)
    try {
      await authCall('email-code-verify', { code })
      onDone?.()
    } catch (err) {
      clear()
      setError(err.message)
    }
    setSubmitting(false)
  }

  const submitRecovery = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const r = await authCall('mfa-recover', { code: recovery })
      if (r.remaining <= 3) alert(`Signed in. You have ${r.remaining} recovery code${r.remaining === 1 ? '' : 's'} left. Make a new set on your Security page.`)
      onDone?.()
    } catch (err) {
      setError(err.message)
    }
    setSubmitting(false)
  }

  const switchTo = (m) => {
    setMode(m)
    setError(null)
  }

  return (
    <div className="mfa-challenge">
      {error ? <p className="form-error">{error}</p> : null}
      {mode === 'app' ? (
        <>
          <p className="mfa-lead">Open your authenticator app and enter the 6-digit code for Metlamarc Group.</p>
          <CodeBoxes key="app" onComplete={verifyApp} disabled={submitting} />
        </>
      ) : null}
      {mode === 'email' ? (
        sentTo ? (
          <>
            <p className="mfa-lead">We emailed a 6-digit code to {sentTo}. It expires in 10 minutes.</p>
            <CodeBoxes key="email" onComplete={verifyEmail} disabled={submitting} />
            <button type="button" className="link-btn mfa-resend" onClick={sendEmail} disabled={submitting}>
              Send a new code
            </button>
          </>
        ) : (
          <>
            <p className="mfa-lead">We will email a 6-digit code to the address you sign in with.</p>
            <button type="button" className="btn btn-primary mfa-submit" onClick={sendEmail} disabled={submitting}>
              {submitting ? 'Sending…' : 'Email me a code'}
            </button>
          </>
        )
      ) : null}
      {mode === 'recovery' ? (
        <form onSubmit={submitRecovery} className="mfa-recover-form">
          <p className="mfa-lead">Enter one of the recovery codes you saved when you set up two-step verification.</p>
          <input value={recovery} onChange={(e) => setRecovery(e.target.value)} placeholder="ABCDE-12345" autoComplete="off" autoFocus maxLength={20} />
          <button type="submit" className="btn btn-primary mfa-submit" disabled={submitting || recovery.replace(/[^a-z0-9]/gi, '').length < 10}>
            {submitting ? 'Checking…' : 'Use recovery code'}
          </button>
        </form>
      ) : null}
      <p className="mfa-status" aria-live="polite">
        {submitting && mode !== 'recovery' ? 'Checking…' : '\u00a0'}
      </p>
      <div className="mfa-alt">
        <span>Other ways to sign in</span>
        {mode !== 'app' && hasApp ? (
          <button type="button" onClick={() => switchTo('app')}>
            Authenticator app
          </button>
        ) : null}
        {mode !== 'email' && methods?.email ? (
          <button type="button" onClick={() => switchTo('email')}>
            Email me a code
          </button>
        ) : null}
        {mode !== 'recovery' ? (
          <button type="button" onClick={() => switchTo('recovery')}>
            Use a recovery code
          </button>
        ) : null}
      </div>
      <p className="mfa-help">Lost your phone and your recovery codes? Contact Metlamarc support; an administrator can reset two-step verification after confirming who you are.</p>
    </div>
  )
}

/** Full-screen card used by MfaGate. */
function GateCard({ icon = 'shield', title, text, children }) {
  const { signOut, user } = useAuth()
  return (
    <div className="login-shell">
      <div className="login-card mfa-card">
        <div className="mfa-card-top">
          <BrandLogo tone="light" />
          <span className="mfa-badge" aria-hidden="true">
            {icon === 'shield' ? (
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6l-8-3Z" />
                <path d="m8.5 12 2.5 2.5 4.5-5" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="6" y="2" width="12" height="20" rx="2.5" />
                <path d="M11 18h2" />
              </svg>
            )}
          </span>
        </div>
        <div className="login-card-header">
          <h2>{title}</h2>
          <p>{text}</p>
        </div>
        {children}
        <div className="mfa-card-foot">
          <span>{user?.email}</span>
          <button className="login-back-link" type="button" onClick={signOut}>
            Sign out
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Wraps protected content.
 * required = true  → user must have an authenticator app (admins).
 * required = false → only users who turned two-step on are asked (clients).
 */
export function MfaGate({ required, children }) {
  const { loading, current, next, methods, refresh } = useAssurance()

  if (loading) return <div className="portal-loading"><p>Checking sign-in security…</p></div>

  if (next === 'aal2' && current !== 'aal2') {
    return (
      <GateCard icon="phone" title="Confirm it's you" text="Your account uses two-step verification.">
        <MfaChallenge onDone={refresh} methods={methods} />
      </GateCard>
    )
  }

  if (required && !(methods?.totp > 0)) {
    return (
      <GateCard title="Set up two-step verification" text="Administrator accounts must use an authenticator app. It protects client data and billing.">
        <MfaEnroll onDone={refresh} />
      </GateCard>
    )
  }

  return children
}

/** Password strength, 0 to 4, from length and character variety. */
function passwordScore(pw) {
  if (!pw) return 0
  let score = 0
  if (pw.length >= 10) score++
  if (pw.length >= 14) score++
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++
  return Math.min(score, 4)
}
const SCORE_LABEL = ['Too short', 'Weak', 'Fair', 'Good', 'Strong']

async function authPost(action) {
  const res = await fetch(`/api/auth/${action}/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', credentials: 'same-origin' })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body?.error?.message || 'Something went wrong')
  return body
}

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Never')
const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Never')

function SettingsRow({ title, text, children }) {
  return (
    <section className="settings-row">
      <div className="settings-row-head">
        <h2>{title}</h2>
        <p>{text}</p>
      </div>
      <div className="settings-row-body">{children}</div>
    </section>
  )
}

/** Security settings: account, two-step verification, password and sessions. */
export function SecuritySettings({ isAdmin }) {
  const { user, profile } = useAuth()
  const [factors, setFactors] = useState([])
  const [enrolling, setEnrolling] = useState(false)
  const [message, setMessage] = useState(null)
  const [password, setPassword] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)
  const [sessions, setSessions] = useState(null)

  const [extras, setExtras] = useState(null)
  const [newCodes, setNewCodes] = useState(null)
  const [emailStep, setEmailStep] = useState(null)

  const load = useCallback(async () => {
    const { data } = await api.auth.mfa.listFactors()
    setFactors(data?.totp ?? [])
    authPost('sessions').then(setSessions).catch(() => setSessions(null))
    authPost('mfa-factors').then(setExtras).catch(() => setExtras(null))
  }, [])

  const makeCodes = async () => {
    if (extras?.recovery_left && !confirm('Make a new set of recovery codes? Your old codes stop working.')) return
    try {
      setNewCodes((await authCall('recovery-codes')).codes)
    } catch (err) {
      setMessage({ type: 'error', text: err.message })
    }
  }

  const startEmailCodes = async () => {
    try {
      const r = await authCall('email-code-send', { purpose: 'enable' })
      setEmailStep({ to: r.to })
    } catch (err) {
      setMessage({ type: 'error', text: err.message })
    }
  }

  const confirmEmailCodes = async (code, clear) => {
    try {
      await authCall('email-code-verify', { code, purpose: 'enable' })
      setEmailStep(null)
      setMessage({ type: 'success', text: 'Email codes are on. You can use them when you sign in.' })
      load()
    } catch (err) {
      clear()
      setMessage({ type: 'error', text: err.message })
    }
  }

  const stopEmailCodes = async () => {
    if (!confirm('Turn off email codes?')) return
    try {
      await authCall('email-code-off')
      setMessage({ type: 'success', text: 'Email codes are off.' })
      load()
    } catch (err) {
      setMessage({ type: 'error', text: err.message })
    }
  }

  useEffect(() => {
    Promise.resolve().then(load)
  }, [load])

  const remove = async (factor) => {
    if (isAdmin && factors.length <= 1) {
      setMessage({ type: 'error', text: 'Administrators must keep at least one authenticator. Add a new one before removing this.' })
      return
    }
    if (!confirm('Remove this authenticator? You will no longer be asked for its codes.')) return
    const { error } = await api.auth.mfa.unenroll({ factorId: factor.id })
    setMessage(error ? { type: 'error', text: error.message } : { type: 'success', text: 'Authenticator removed.' })
    load()
  }

  const score = passwordScore(password)
  const rules = [
    { ok: password.length >= 10, text: 'At least 10 characters' },
    { ok: /[a-z]/.test(password) && /[A-Z]/.test(password), text: 'Upper and lower case letters' },
    { ok: /\d/.test(password), text: 'A number' },
    { ok: /[^A-Za-z0-9]/.test(password), text: 'A symbol' },
  ]

  const changePassword = async (e) => {
    e.preventDefault()
    if (password.length < 10) return setMessage({ type: 'error', text: 'Use at least 10 characters.' })
    if (password !== confirmPw) return setMessage({ type: 'error', text: 'The two passwords do not match.' })
    setSavingPassword(true)
    const { error } = await api.auth.updateUser({ password })
    setSavingPassword(false)
    if (!error) {
      setPassword('')
      setConfirmPw('')
    }
    setMessage(error ? { type: 'error', text: error.message } : { type: 'success', text: 'Password updated. Other devices have been signed out.' })
    load()
  }

  const signOutOthers = async () => {
    try {
      await authPost('signout-others')
      setMessage({ type: 'success', text: 'All other devices have been signed out.' })
      load()
    } catch (err) {
      setMessage({ type: 'error', text: err.message })
    }
  }

  const mfaOn = factors.length > 0 || Boolean(extras?.email_codes?.enabled)
  const others = sessions ? Math.max(sessions.active - 1, 0) : 0

  return (
    <div className="settings-page">
      {message ? (
        <p className={`settings-toast is-${message.type}`} role="status">
          {message.text}
          <button type="button" onClick={() => setMessage(null)} aria-label="Dismiss">
            ×
          </button>
        </p>
      ) : null}

      <div className="security-summary">
        <div className={`security-score ${mfaOn ? 'is-good' : 'is-warn'}`}>
          <span className="security-score-icon" aria-hidden="true">
            {mfaOn ? '✓' : '!'}
          </span>
          <div>
            <strong>{mfaOn ? 'Your account is well protected' : 'Turn on two-step verification'}</strong>
            <span>{mfaOn ? 'Password and authenticator app are both required to sign in.' : 'Anyone with your password could sign in. Add an authenticator app.'}</span>
          </div>
        </div>
        <dl className="security-facts">
          <div>
            <dt>Signed in as</dt>
            <dd>{user?.email}</dd>
          </div>
          <div>
            <dt>Role</dt>
            <dd>{profile?.superadmin ? 'Super admin' : profile?.role === 'admin' ? 'Administrator' : 'Client'}</dd>
          </div>
          <div>
            <dt>Two-step</dt>
            <dd>
              <span className={`pill ${mfaOn ? 'pill-good' : 'pill-warn'}`}>{mfaOn ? 'On' : 'Off'}</span>
            </dd>
          </div>
          <div>
            <dt>Last sign in</dt>
            <dd>{fmtDateTime(sessions?.last_sign_in_at)}</dd>
          </div>
        </dl>
      </div>

      <SettingsRow
        title="Two-step verification"
        text="A six-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password or Authy) is required after your password."
      >
        <div className="settings-card">
          {factors.length ? (
            <ul className="factor-list">
              {factors.map((f) => (
                <li key={f.id}>
                  <span className="factor-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="6" y="2" width="12" height="20" rx="2.5" />
                      <path d="M11 18h2" />
                    </svg>
                  </span>
                  <div className="factor-text">
                    <strong>{f.friendly_name || 'Authenticator app'}</strong>
                    <span>Added {fmtDate(f.created_at)}</span>
                  </div>
                  <button className="btn-link-danger" type="button" onClick={() => remove(f)}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="settings-empty">No authenticator added yet.</p>
          )}
          {enrolling ? (
            <div className="settings-enroll">
              <MfaEnroll
                onDone={() => {
                  setEnrolling(false)
                  setMessage({ type: 'success', text: 'Two-step verification is now on.' })
                  load()
                }}
                onCancel={() => setEnrolling(false)}
              />
            </div>
          ) : (
            <div className="settings-card-foot">
              <button className={`btn ${mfaOn ? 'btn-ghost' : 'btn-primary'} btn-sm`} type="button" onClick={() => setEnrolling(true)}>
                {mfaOn ? 'Add a backup authenticator' : 'Set up authenticator'}
              </button>
              {mfaOn ? <span className="settings-hint">Tip: add a second device so you are not locked out if you lose your phone.</span> : null}
            </div>
          )}
        </div>
      </SettingsRow>

      <SettingsRow title="Recovery codes" text="One-time codes for signing in if you lose your phone. Keep them somewhere safe, away from your phone.">
        <div className="settings-card">
          {newCodes ? (
            <div className="settings-enroll">
              <RecoveryCodes codes={newCodes} onDone={() => {
                  setNewCodes(null)
                  load()
                }} doneLabel="Done" />
            </div>
          ) : (
            <>
              <p className="settings-empty">
                {!mfaOn && !extras?.email_codes?.enabled
                  ? 'Turn on two-step verification first.'
                  : extras?.recovery_left
                    ? `${extras.recovery_left} unused code${extras.recovery_left === 1 ? '' : 's'} left.`
                    : 'You have no recovery codes. Make a set now so you are never locked out.'}
              </p>
              {mfaOn ? (
                <div className="settings-card-foot">
                  <button className={`btn ${extras?.recovery_left ? 'btn-ghost' : 'btn-primary'} btn-sm`} type="button" onClick={makeCodes}>
                    {extras?.recovery_left ? 'Make new codes' : 'Make recovery codes'}
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      </SettingsRow>

      <SettingsRow title="Email codes" text="Optional. Get a six-digit code by email when you sign in, as a backup to your authenticator app.">
        <div className="settings-card">
          {emailStep ? (
            <div className="settings-enroll">
              <p className="mfa-lead">We emailed a code to {emailStep.to}. Enter it to turn email codes on.</p>
              <CodeBoxes onComplete={confirmEmailCodes} />
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEmailStep(null)}>
                Cancel
              </button>
            </div>
          ) : (
            <>
              <p className="settings-empty">
                {extras?.email_codes?.enabled
                  ? `On. Codes go to ${extras.email_codes.to}.`
                  : extras && !extras.email_codes?.available
                    ? 'Not available yet: email sending is not set up on the server.'
                    : 'Off.'}
              </p>
              <div className="settings-card-foot">
                {extras?.email_codes?.enabled ? (
                  <button className="btn-link-danger" type="button" onClick={stopEmailCodes}>
                    Turn off
                  </button>
                ) : (
                  <button className="btn btn-ghost btn-sm" type="button" onClick={startEmailCodes} disabled={!extras?.email_codes?.available}>
                    Turn on email codes
                  </button>
                )}
                <span className="settings-hint">Text message (SMS) codes need an SMS provider and are not available yet.</span>
              </div>
            </>
          )}
        </div>
      </SettingsRow>

      <SettingsRow title="Password" text="Use a long, unique password that you do not use anywhere else. Changing it signs out your other devices.">
        <form className="settings-card" onSubmit={changePassword}>
          <div className="settings-fields">
            <label>
              New password
              <span className="pw-field">
                <input type={showPw ? 'text' : 'password'} autoComplete="new-password" minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} required />
                <button type="button" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? 'Hide password' : 'Show password'}>
                  {showPw ? 'Hide' : 'Show'}
                </button>
              </span>
            </label>
            <label>
              Confirm new password
              <input type={showPw ? 'text' : 'password'} autoComplete="new-password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} required />
            </label>
          </div>
          {password ? (
            <div className="pw-strength" aria-live="polite">
              <div className="pw-meter" data-score={score}>
                {[1, 2, 3, 4].map((n) => (
                  <span key={n} className={n <= score ? 'on' : ''} />
                ))}
              </div>
              <span>{SCORE_LABEL[score]}</span>
            </div>
          ) : null}
          <ul className="pw-rules">
            {rules.map((r) => (
              <li key={r.text} className={r.ok ? 'ok' : ''}>
                {r.ok ? '✓' : '○'} {r.text}
              </li>
            ))}
          </ul>
          <div className="settings-card-foot">
            <button className="btn btn-primary btn-sm" type="submit" disabled={savingPassword || password.length < 10 || password !== confirmPw}>
              {savingPassword ? 'Saving…' : 'Update password'}
            </button>
          </div>
        </form>
      </SettingsRow>

      <SettingsRow title="Sessions" text="Devices currently signed in to your account. Sessions end automatically after 7 days.">
        <div className="settings-card">
          <ul className="factor-list">
            <li>
              <span className="factor-icon is-current" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="4" width="18" height="12" rx="2" />
                  <path d="M8 20h8M12 16v4" />
                </svg>
              </span>
              <div className="factor-text">
                <strong>This device</strong>
                <span>
                  Signed in {fmtDateTime(sessions?.current?.created_at)} · {sessions?.current?.aal === 'aal2' ? 'verified with authenticator' : 'password only'}
                </span>
              </div>
              <span className="pill pill-good">Active</span>
            </li>
            <li>
              <span className="factor-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
                </svg>
              </span>
              <div className="factor-text">
                <strong>
                  {others} other {others === 1 ? 'session' : 'sessions'}
                </strong>
                <span>{others ? 'Signed in on other browsers or devices.' : 'No other devices are signed in.'}</span>
              </div>
              {others ? (
                <button className="btn-link-danger" type="button" onClick={signOutOthers}>
                  Sign out all
                </button>
              ) : null}
            </li>
          </ul>
        </div>
      </SettingsRow>
    </div>
  )
}
