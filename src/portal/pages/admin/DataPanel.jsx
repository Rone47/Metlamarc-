import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../context/auth-context'
import { formatDateTime } from '../../lib/billing'
import { SettingsRow, Tag, notify } from '../../components/AdminUi'

// Settings > Data: clear records from the database (super admin, with password),
// and restore or download the automatic backup taken before every clear.

async function call(path, body) {
  const res = await fetch(`/api/admin/data/${path}/`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error?.message || 'Request failed')
  return data
}

function DataPanel() {
  const { isSuperadmin } = useAuth()
  const [summary, setSummary] = useState(null)
  const [picked, setPicked] = useState(() => new Set())
  const [password, setPassword] = useState('')
  const [confirmText, setConfirmText] = useState('')
  const [busy, setBusy] = useState(false)
  const [restoring, setRestoring] = useState(null)
  const [restorePassword, setRestorePassword] = useState('')

  const load = useCallback(async () => {
    try {
      setSummary(await call('summary'))
    } catch (err) {
      notify(err.message, 'bad')
    }
  }, [])

  useEffect(() => {
    Promise.resolve().then(load)
  }, [load])

  const toggle = (key) =>
    setPicked((cur) => {
      const next = new Set(cur)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const chosen = summary?.groups.filter((g) => picked.has(g.key)) || []
  const total = chosen.reduce((s, g) => s + g.count, 0)
  const canClear = isSuperadmin && chosen.length && password && confirmText === 'DELETE' && !busy

  const clear = async (e) => {
    e.preventDefault()
    if (!canClear) return
    if (!confirm(`Clear ${total} record(s) from: ${chosen.map((g) => g.label).join(', ')}? A backup is kept for 30 days.`)) return
    setBusy(true)
    try {
      const res = await call('purge', { groups: [...picked], password, confirm: confirmText })
      const n = Object.values(res.deleted).reduce((s, v) => s + v, 0)
      notify(`Cleared ${n} record(s). Backup saved.`)
      setPicked(new Set())
      setPassword('')
      setConfirmText('')
      load()
    } catch (err) {
      notify(err.message, 'bad')
    } finally {
      setBusy(false)
    }
  }

  const restore = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const res = await call('restore', { batch: restoring.id, password: restorePassword })
      const n = Object.values(res.restored).reduce((s, v) => s + v, 0)
      notify(`Restored ${n} record(s). Reload the page to see them everywhere.`)
      setRestoring(null)
      setRestorePassword('')
      load()
    } catch (err) {
      notify(err.message, 'bad')
    } finally {
      setBusy(false)
    }
  }

  const labelOf = (key) => summary?.groups.find((g) => g.key === key)?.label || key

  return (
    <>
      <SettingsRow title="Clear data" text="Remove records from the database, for example test data before going live. Login accounts are never removed here, and files in storage are kept.">
        <div className="settings-card">
          {!isSuperadmin ? <p className="form-note">Only a super admin can clear data.</p> : null}
          {!summary ? (
            <p className="muted-sm">Loading…</p>
          ) : (
            <form onSubmit={clear}>
              <div className="data-groups">
                {summary.groups.map((g) => (
                  <label key={g.key} className={`data-group ${picked.has(g.key) ? 'is-checked' : ''}`}>
                    <input type="checkbox" checked={picked.has(g.key)} onChange={() => toggle(g.key)} disabled={!isSuperadmin} />
                    <span>
                      <strong>
                        {g.label} <span className="muted-sm">{g.count}</span>
                        {g.sensitive ? <Tag tone="warn">Business records</Tag> : null}
                      </strong>
                      <p>{g.text}</p>
                    </span>
                  </label>
                ))}
              </div>

              {chosen.length ? (
                <div className="danger-box" style={{ marginTop: 14 }}>
                  <h3>
                    Clear {total} record{total === 1 ? '' : 's'}
                  </h3>
                  <p className="muted-sm" style={{ margin: '0 0 12px' }}>
                    {chosen.map((g) => g.label).join(', ')}. A backup is taken first and kept for 30 days, so you can restore it below.
                    {chosen.some((g) => g.sensitive) ? ' This includes business records such as invoices or clients: download the backup afterwards if you need to keep them longer.' : ''}
                  </p>
                  <div className="settings-fields">
                    <label>
                      Your password
                      <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                    </label>
                    <label>
                      Type DELETE to confirm
                      <input value={confirmText} onChange={(e) => setConfirmText(e.target.value.toUpperCase())} placeholder="DELETE" />
                    </label>
                  </div>
                  <div className="btn-row" style={{ marginTop: 12 }}>
                    <button type="submit" className="btn btn-danger-solid btn-sm" disabled={!canClear}>
                      {busy ? 'Clearing…' : 'Back up and clear'}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPicked(new Set())}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : null}
            </form>
          )}
        </div>
      </SettingsRow>

      <SettingsRow title="Backups" text="Taken automatically before every clear and kept for 30 days. Restoring puts the records back; records that exist again are skipped.">
        <div className="settings-card">
          {!summary?.backups.length ? (
            <p className="muted-sm">No backups yet.</p>
          ) : (
            <ul className="detail-list">
              {summary.backups.map((b) => (
                <li key={b.id}>
                  <span>
                    <strong>{formatDateTime(b.created_at)}</strong> · {b.records} record(s) · {b.groups.map(labelOf).join(', ')}
                    <div className="muted-sm">
                      By {b.by}
                      {b.restored_at ? ` · restored ${formatDateTime(b.restored_at)}` : ''} · kept until {formatDateTime(b.expires_at)}
                    </div>
                  </span>
                  <span className="btn-row">
                    <a className="btn btn-ghost btn-xs" href={`/api/admin/data/download/?batch=${encodeURIComponent(b.id)}`}>
                      Download
                    </a>
                    {isSuperadmin ? (
                      <button type="button" className="btn btn-ghost btn-xs" onClick={() => setRestoring(b)}>
                        Restore
                      </button>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {restoring ? (
            <form className="danger-box" style={{ marginTop: 14 }} onSubmit={restore}>
              <h3>Restore the backup from {formatDateTime(restoring.created_at)}</h3>
              <div className="settings-fields">
                <label>
                  Your password
                  <input type="password" autoComplete="current-password" value={restorePassword} onChange={(e) => setRestorePassword(e.target.value)} />
                </label>
              </div>
              <div className="btn-row" style={{ marginTop: 12 }}>
                <button type="submit" className="btn btn-primary btn-sm" disabled={!restorePassword || busy}>
                  {busy ? 'Restoring…' : 'Restore'}
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRestoring(null)}>
                  Cancel
                </button>
              </div>
            </form>
          ) : null}
        </div>
      </SettingsRow>
    </>
  )
}

export default DataPanel
