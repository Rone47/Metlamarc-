import { useCallback, useEffect, useState } from 'react'
import { api } from '../../lib/apiClient'
import { formatDate } from '../../lib/billing'
import { useAuth } from '../../context/auth-context'
import { ListTools, downloadCsv, matchesQuery, useListSearch } from '../../lib/tableTools'
import { ACCESS_PRESETS, ADMIN_SECTIONS } from '@/lib/adminAccess'
import { Avatar, Chips, Drawer, EmptyPanel, KpiRow, RowMenu, Tag, attempt, mailto, notify, timeAgo } from '../../components/AdminUi'

// Portal logins: link each login to its company, manage roles, and turn logins off.
// Every change is written to the audit log. Only a super admin can grant or remove
// administrator access, or turn a login off.

const roleOf = (p) => (p.superadmin ? 'superadmin' : p.role)
const ROLE_LABEL = { superadmin: 'Super admin', admin: 'Administrator', client: 'Client' }

function AccountsTab({ clients, onGoToTab }) {
  const { user, isSuperadmin } = useAuth()
  const [profiles, setProfiles] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [filter, setFilter] = useState('all')
  const [q, setQ] = useListSearch()
  const [linking, setLinking] = useState(null)
  const [emailing, setEmailing] = useState(null)
  const [access, setAccess] = useState(null) // { profile, limited, perms }

  const load = useCallback(async () => {
    const { data, error: e } = await api.from('profiles').select('*').order('created_at', { ascending: false })
    if (e) setError(e.message)
    else setProfiles(data || [])
    setLoading(false)
  }, [])

  useEffect(() => {
    Promise.resolve().then(load)
  }, [load])

  const update = async (p, changes, question, message) => {
    if (question && !confirm(question)) return
    if (await attempt(api.from('profiles').update(changes).eq('id', p.id), message || 'Account updated')) load()
  }

  const changeRole = (p, next) => {
    if (p.id === user?.id) return notify('You cannot change your own access level.', 'bad')
    const changes = next === 'superadmin' ? { role: 'admin', superadmin: true } : next === 'admin' ? { role: 'admin', superadmin: false } : { role: 'client', superadmin: false }
    const question = {
      superadmin: `Make ${p.email} a SUPER ADMIN? They will control everything, including who else is an administrator and clearing data.`,
      admin: `Make ${p.email} an ADMINISTRATOR? They will see and change every client, invoice and payment, and must set up two-step verification.`,
      client: `Change ${p.email} to a client account? They lose administrator access.`,
    }[next]
    update(p, changes, question, `${p.email} is now ${ROLE_LABEL[next].toLowerCase()}`)
  }

  const resetPassword = async (p) => {
    if (!confirm(`Send a password reset link to ${p.email}?`)) return
    try {
      const res = await fetch('/api/auth/reset-request/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: p.email }) })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error?.message || 'Could not send the link')
      notify(body.emailConfigured ? `Reset link sent to ${p.email}` : 'Email sending is not set up on the server, so no link was sent.', body.emailConfigured ? 'good' : 'bad')
    } catch (err) {
      notify(err.message, 'bad')
    }
  }

  const accountAction = async (action, payload, message) => {
    try {
      const res = await fetch(`/api/admin/accounts/${action}/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error?.message || 'Could not update the account')
      notify(message)
      load()
      return true
    } catch (err) {
      notify(err.message, 'bad')
      return false
    }
  }

  const reset2fa = (p) => {
    const question = `Reset two-step verification for ${p.email}?\n\nTheir authenticator app, recovery codes and email codes are removed and they are signed out. ${p.role === 'admin' ? 'As an administrator they must set up a new authenticator at their next sign in.' : 'They can sign in with their password and set up two-step again.'}\n\nOnly do this after confirming who they are, for example by phone or in person.`
    if (confirm(question)) accountAction('reset-2fa', { id: p.id }, `Two-step reset for ${p.email}`)
  }

  const clientName = (id) => clients.find((c) => c.id === id)?.company_name
  const clientOf = (id) => clients.find((c) => c.id === id)
  const unlinked = profiles.filter((p) => p.role === 'client' && !p.client_id)
  const admins = profiles.filter((p) => p.role === 'admin')
  const no2fa = profiles.filter((p) => !p.two_factor)
  const disabled = profiles.filter((p) => p.disabled)

  const visible = profiles
    .filter((p) => (filter === 'unlinked' ? p.role === 'client' && !p.client_id : filter === 'admin' ? p.role === 'admin' : filter === 'client' ? p.role === 'client' : filter === 'no2fa' ? !p.two_factor : filter === 'disabled' ? p.disabled : true))
    .filter((p) => matchesQuery(q, p.email, p.full_name, clientName(p.client_id), clientOf(p.client_id)?.contact_phone, clientOf(p.client_id)?.contact_email, clientOf(p.client_id)?.contact_name))

  const menu = (p) => {
    const self = p.id === user?.id
    return [
      { label: 'Email', icon: 'mail', href: mailto(p.email, '', `Hello ${p.full_name || ''},\n\n`) },
      { label: 'Copy email', icon: 'file', onClick: () => navigator.clipboard?.writeText(p.email).then(() => notify('Email copied')) },
      { label: 'Send password reset link', icon: 'lock', onClick: () => resetPassword(p), hidden: self },
      { label: 'Set admin access', icon: 'shield-check', onClick: () => setAccess({ profile: p, limited: Boolean(p.permissions), perms: { ...(p.permissions || {}) } }), hidden: !isSuperadmin || self || p.role !== 'admin' || p.superadmin },
      { label: 'Reset two-step verification', icon: 'key', onClick: () => reset2fa(p), hidden: self || !p.two_factor || (p.role === 'admin' && !isSuperadmin) },
      { label: 'Change login email', icon: 'edit', onClick: () => setEmailing({ profile: p, email: p.email }), hidden: self || (p.role === 'admin' && !isSuperadmin) },
      'divider',
      { label: p.client_id ? 'Change company' : 'Link to a company', icon: 'building', onClick: () => setLinking({ profile: p, client_id: p.client_id || '' }), hidden: p.role === 'admin' },
      { label: 'Unlink from company', icon: 'close', onClick: () => update(p, { client_id: null }, `Remove ${p.email}'s access to ${clientName(p.client_id)}?`, 'Unlinked'), hidden: !p.client_id || p.role === 'admin' },
      { label: 'Open company', icon: 'building', onClick: () => onGoToTab?.('clients', { q: clientName(p.client_id) }), hidden: !p.client_id },
      'divider',
      { label: 'Make client', icon: 'users', onClick: () => changeRole(p, 'client'), hidden: !isSuperadmin || self || roleOf(p) === 'client' },
      { label: 'Make administrator', icon: 'shield', onClick: () => changeRole(p, 'admin'), hidden: !isSuperadmin || self || roleOf(p) === 'admin' },
      { label: 'Make super admin', icon: 'shield', onClick: () => changeRole(p, 'superadmin'), hidden: !isSuperadmin || self || roleOf(p) === 'superadmin' },
      'divider',
      p.disabled
        ? { label: 'Turn login back on', icon: 'check', onClick: () => update(p, { disabled: false }, null, `${p.email} can sign in again`), hidden: !isSuperadmin || self }
        : { label: 'Turn login off', icon: 'lock', danger: true, onClick: () => update(p, { disabled: true }, `Turn off ${p.email}? They are signed out everywhere at once and cannot sign in until you turn it back on.`, `${p.email} turned off`), hidden: !isSuperadmin || self },
    ]
  }

  return (
    <div className="page">
      <KpiRow
        items={[
          { label: 'Portal logins', icon: 'users', value: profiles.length, sub: `${profiles.filter((p) => p.last_sign_in_at && Date.now() - new Date(p.last_sign_in_at).getTime() < 30 * 86400000).length} signed in this month`, onClick: () => setFilter('all'), active: filter === 'all' },
          { label: 'Waiting to be linked', icon: 'building', value: unlinked.length, sub: 'Client logins with no company', tone: unlinked.length ? 'warn' : undefined, onClick: () => setFilter('unlinked'), active: filter === 'unlinked' },
          { label: 'Administrators', icon: 'shield', value: admins.length, sub: `${admins.filter((a) => a.superadmin).length} super admin`, onClick: () => setFilter('admin'), active: filter === 'admin' },
          { label: 'Two-step off', icon: 'lock', value: no2fa.length, sub: 'Logins without an authenticator', tone: no2fa.length ? 'warn' : undefined, onClick: () => setFilter('no2fa'), active: filter === 'no2fa' },
        ]}
      />

      {!isSuperadmin ? <p className="form-note">Only a super admin can change roles or turn logins off. You can link client logins to their companies.</p> : null}

      <div className="toolbar">
        <Chips
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All', count: profiles.length },
            { value: 'client', label: 'Clients', count: profiles.filter((p) => p.role === 'client').length },
            { value: 'admin', label: 'Administrators', count: admins.length },
            { value: 'unlinked', label: 'Not linked', count: unlinked.length },
            { value: 'no2fa', label: 'Two-step off', count: no2fa.length },
            { value: 'disabled', label: 'Turned off', count: disabled.length },
          ]}
        />
      </div>

      <ListTools
        q={q}
        setQ={setQ}
        shown={visible.length}
        total={profiles.length}
        placeholder="Search email, name, company…"
        onExport={() =>
          downloadCsv(
            'accounts',
            [
              { label: 'Email', get: (p) => p.email },
              { label: 'Name', get: (p) => p.full_name },
              { label: 'Role', get: (p) => ROLE_LABEL[roleOf(p)] },
              { label: 'Company', get: (p) => clientName(p.client_id) },
              { label: 'Two-step', get: (p) => (p.two_factor ? 'On' : 'Off') },
              { label: 'Login', get: (p) => (p.disabled ? 'Off' : 'On') },
              { label: 'Last sign in', get: (p) => p.last_sign_in_at },
              { label: 'Created', get: (p) => p.created_at },
            ],
            visible,
          )
        }
      />

      {error ? <p className="form-error">{error}</p> : null}

      {loading ? (
        <p className="empty-state">Loading accounts…</p>
      ) : !visible.length ? (
        <EmptyPanel icon="users" title="No accounts in this view" text="People create a login from the portal sign-in page. Link client logins to their company here." />
      ) : (
        <div className="portal-card table-card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Login</th>
                  <th>Role</th>
                  <th>Company access</th>
                  <th>Two-step</th>
                  <th>Last sign in</th>
                  <th className="col-actions" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {visible.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div className="cell-entity">
                        <Avatar name={p.full_name || p.email} />
                        <div>
                          <strong>{p.full_name || 'No name given'}</strong> {p.id === user?.id ? <span className="muted-sm">(you)</span> : null}
                          <div className="muted-sm">{p.email}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <Tag tone={p.superadmin ? 'violet' : p.role === 'admin' ? 'info' : 'muted'}>{ROLE_LABEL[roleOf(p)]}</Tag>
                      {p.disabled ? (
                        <div style={{ marginTop: 4 }}>
                          <Tag tone="bad">Login off</Tag>
                        </div>
                      ) : null}
                    </td>
                    <td>
                      {p.role === 'admin' ? (
                        p.superadmin || !p.permissions ? (
                          <span className="muted-sm">Everything</span>
                        ) : (
                          <button type="button" className="cell-link" onClick={() => isSuperadmin && setAccess({ profile: p, limited: true, perms: { ...p.permissions } })} disabled={!isSuperadmin}>
                            Limited · {Object.keys(p.permissions).length} of {ADMIN_SECTIONS.length} sections
                          </button>
                        )
                      ) : p.client_id ? (
                        <button type="button" className="cell-link" onClick={() => setLinking({ profile: p, client_id: p.client_id })}>
                          {clientName(p.client_id) || 'Unknown company'}
                        </button>
                      ) : (
                        <button type="button" className="btn btn-ghost btn-xs" onClick={() => setLinking({ profile: p, client_id: '' })}>
                          Link to company
                        </button>
                      )}
                    </td>
                    <td>
                      <Tag tone={p.two_factor ? 'good' : p.role === 'admin' ? 'bad' : 'muted'}>{p.two_factor ? 'On' : 'Off'}</Tag>
                      {p.two_factor ? (
                        <div className="muted-sm">
                          {[p.two_factor_app ? 'App' : null, p.two_factor_email ? 'Email codes' : null, p.recovery_left ? `${p.recovery_left} recovery codes` : null].filter(Boolean).join(' · ')}
                        </div>
                      ) : null}
                    </td>
                    <td title={p.last_sign_in_at ? formatDate(p.last_sign_in_at) : ''}>{p.last_sign_in_at ? timeAgo(p.last_sign_in_at) : <span className="muted-sm">Never</span>}</td>
                    <td className="col-actions">
                      <RowMenu items={menu(p)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Drawer
        wide
        open={Boolean(access)}
        title={access ? `Admin access for ${access.profile.full_name || access.profile.email}` : ''}
        subtitle="Choose which admin pages this administrator can see and change. The server enforces it, so hidden pages cannot be reached another way. Overview and their own Security page are always available."
        onClose={() => setAccess(null)}
        footer={
          access ? (
            <>
              <span className="muted-sm">
                {access.limited ? `${Object.values(access.perms).filter((v) => v && v !== 'none').length} sections on` : 'Full access to every section'}
              </span>
              <div className="btn-row">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAccess(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={async () => {
                    const perms = Object.fromEntries(Object.entries(access.perms).filter(([, v]) => v === 'view' || v === 'edit'))
                    if (access.limited && !Object.keys(perms).length && !confirm('No sections are on. This administrator will only see the Overview and their Security page. Continue?')) return
                    if (await accountAction('set-access', { id: access.profile.id, permissions: access.limited ? perms : null }, `Access saved for ${access.profile.email}`)) setAccess(null)
                  }}
                >
                  Save access
                </button>
              </div>
            </>
          ) : null
        }
      >
        {access ? (
          <div className="access-editor">
            <div className="access-mode" role="radiogroup" aria-label="Access level">
              <button type="button" role="radio" aria-checked={!access.limited} className={!access.limited ? 'is-active' : ''} onClick={() => setAccess((a) => ({ ...a, limited: false }))}>
                <strong>Full access</strong>
                <span>Every admin page, like today. Only super admins can manage administrators and clear data.</span>
              </button>
              <button type="button" role="radio" aria-checked={access.limited} className={access.limited ? 'is-active' : ''} onClick={() => setAccess((a) => ({ ...a, limited: true }))}>
                <strong>Limited access</strong>
                <span>Only the pages you turn on below, each as view only or full.</span>
              </button>
            </div>
            {access.limited ? (
              <>
                <div className="access-presets">
                  <span>Start from a role:</span>
                  {ACCESS_PRESETS.map((pr) => (
                    <button key={pr.key} type="button" className="chip" title={pr.description} onClick={() => setAccess((a) => ({ ...a, perms: { ...pr.permissions } }))}>
                      {pr.label}
                    </button>
                  ))}
                  <button type="button" className="chip" onClick={() => setAccess((a) => ({ ...a, perms: {} }))}>
                    Clear all
                  </button>
                </div>
                <div className="access-table" role="table" aria-label="Section access">
                  {[...new Set(ADMIN_SECTIONS.map((x) => x.group))].map((group) => (
                    <div key={group} className="access-group" role="rowgroup">
                      <p className="access-group-label">{group}</p>
                      {ADMIN_SECTIONS.filter((x) => x.group === group).map((sec) => {
                        const level = access.perms[sec.key] || 'none'
                        return (
                          <div key={sec.key} className="access-row" role="row">
                            <span role="rowheader">{sec.label}</span>
                            <div className="access-seg" role="radiogroup" aria-label={`${sec.label} access`}>
                              {[
                                ['none', 'No access'],
                                ['view', 'View only'],
                                ['edit', 'Full'],
                              ].map(([v, label]) => (
                                <button key={v} type="button" role="radio" aria-checked={level === v} className={`${level === v ? 'is-active' : ''} is-${v}`} onClick={() => setAccess((a) => ({ ...a, perms: { ...a.perms, [sec.key]: v } }))}>
                                  {label}
                                </button>
                              ))}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  ))}
                </div>
                <p className="form-note">They see the change the next time they open or refresh the admin. Every change to access is written to the audit log.</p>
              </>
            ) : null}
          </div>
        ) : null}
      </Drawer>

      <Drawer
        open={Boolean(emailing)}
        title={emailing ? `Change login email for ${emailing.profile.full_name || emailing.profile.email}` : ''}
        subtitle="They sign in with the new email from now on. Their password and two-step settings stay the same."
        onClose={() => setEmailing(null)}
        footer={
          <>
            <span />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={async () => {
                if (await accountAction('change-email', { id: emailing.profile.id, email: emailing.email }, `Login email changed to ${emailing.email}`)) setEmailing(null)
              }}
            >
              Save email
            </button>
          </>
        }
      >
        {emailing ? (
          <div className="settings-fields drawer-fields">
            <label className="span-2">
              Current email
              <input value={emailing.profile.email} readOnly />
            </label>
            <label className="span-2">
              New email
              <input type="email" value={emailing.email} onChange={(e) => setEmailing((x) => ({ ...x, email: e.target.value }))} maxLength={200} />
            </label>
            <p className="form-note span-2">Tip: if someone has forgotten which email they used, search this page by their name, company or phone number.</p>
          </div>
        ) : null}
      </Drawer>

      <Drawer
        open={Boolean(linking)}
        title={linking ? `Company access for ${linking.profile.email}` : ''}
        subtitle="A linked login sees that company's projects, quotes, invoices, documents and tickets."
        onClose={() => setLinking(null)}
        footer={
          <>
            <span />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={async () => {
                await update(linking.profile, { client_id: linking.client_id || null }, null, linking.client_id ? `Linked to ${clientName(linking.client_id)}` : 'Unlinked')
                setLinking(null)
              }}
            >
              Save
            </button>
          </>
        }
      >
        {linking ? (
          <div className="settings-fields drawer-fields">
            <label className="span-2">
              Company
              <select value={linking.client_id} onChange={(e) => setLinking((l) => ({ ...l, client_id: e.target.value }))}>
                <option value="">Not linked</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company_name}
                  </option>
                ))}
              </select>
            </label>
            {(() => {
              const domain = linking.profile.email.split('@')[1]
              const match = clients.find((c) => c.contact_email?.toLowerCase().endsWith(`@${domain}`) && !/gmail|yahoo|outlook|hotmail|icloud/i.test(domain))
              return match && match.id !== linking.client_id ? (
                <p className="form-note span-2">
                  Suggestion: {match.company_name} uses the same email domain.{' '}
                  <button type="button" className="link-btn" onClick={() => setLinking((l) => ({ ...l, client_id: match.id }))}>
                    Use it
                  </button>
                </p>
              ) : null
            })()}
          </div>
        ) : null}
      </Drawer>
    </div>
  )
}

export default AccountsTab
