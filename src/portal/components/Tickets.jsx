import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/apiClient'
import { formatDateTime } from '../lib/billing'

export const TICKET_CATEGORIES = {
  technical: 'Technical',
  hosting: 'Hosting',
  billing: 'Billing',
  security: 'Security',
  project: 'Project',
  other: 'Other',
}
export const TICKET_PRIORITIES = { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' }
export const TICKET_STATUSES = {
  open: 'Open',
  in_progress: 'In progress',
  waiting_client: 'Awaiting your reply',
  resolved: 'Resolved',
  closed: 'Closed',
}
const STATUS_BADGE = {
  open: 'badge-unpaid',
  in_progress: 'badge-planning',
  waiting_client: 'badge-integrations',
  resolved: 'badge-paid',
  closed: 'badge-void',
}

export function TicketStatusBadge({ status, isAdmin }) {
  const label = isAdmin && status === 'waiting_client' ? 'Waiting on client' : TICKET_STATUSES[status]
  return <span className={`badge ${STATUS_BADGE[status] || ''}`}>{label}</span>
}

export function isMissingTable(error) {
  return Boolean(error && (error.code === '42P01' || error.code === 'PGRST205' || /does not exist|could not find the table/i.test(error.message || '')))
}

/** Conversation view with reply box. Admins can add internal notes and change status. */
export function TicketThread({ ticket, isAdmin, onChanged, onBack }) {
  const [messages, setMessages] = useState([])
  const [body, setBody] = useState('')
  const [internal, setInternal] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    const { data, error: loadError } = await api
      .from('ticket_messages')
      .select('*')
      .eq('ticket_id', ticket.id)
      .order('created_at')
    if (loadError) setError(loadError.message)
    else setMessages(data || [])
  }, [ticket.id])

  useEffect(() => {
    Promise.resolve().then(load)
  }, [load])

  const send = async (e) => {
    e.preventDefault()
    if (!body.trim()) return
    setSending(true)
    setError(null)
    const { data: userData } = await api.auth.getUser()
    const { error: sendError } = await api.from('ticket_messages').insert({
      ticket_id: ticket.id,
      author_id: userData.user.id,
      author_role: isAdmin ? 'admin' : 'client',
      body: body.trim(),
      internal: isAdmin ? internal : false,
    })
    setSending(false)
    if (sendError) {
      setError(sendError.message)
      return
    }
    setBody('')
    setInternal(false)
    load()
    onChanged?.()
  }

  const setStatus = async (status) => {
    const { error: updateError } = await api.from('tickets').update({ status }).eq('id', ticket.id)
    if (updateError) setError(updateError.message)
    else onChanged?.()
  }

  const setPriority = async (priority) => {
    const { error: updateError } = await api.from('tickets').update({ priority }).eq('id', ticket.id)
    if (updateError) setError(updateError.message)
    else onChanged?.()
  }

  return (
    <div className="portal-card">
      <div className="section-toolbar">
        <div>
          <button className="btn btn-ghost btn-sm" type="button" onClick={onBack}>
            ← All tickets
          </button>
          <h2 style={{ marginTop: 12 }}>{ticket.subject}</h2>
          <p className="form-note" style={{ margin: 0 }}>
            {TICKET_CATEGORIES[ticket.category]} · {TICKET_PRIORITIES[ticket.priority]} priority · opened {formatDateTime(ticket.created_at)}
            {isAdmin && ticket.clients?.company_name ? ` · ${ticket.clients.company_name}` : ''}
          </p>
        </div>
        {isAdmin ? (
          <div className="btn-row">
            <select value={ticket.status} onChange={(e) => setStatus(e.target.value)} aria-label="Ticket status">
              {Object.entries(TICKET_STATUSES).map(([value, label]) => (
                <option key={value} value={value}>
                  {value === 'waiting_client' ? 'Waiting on client' : label}
                </option>
              ))}
            </select>
            <select value={ticket.priority} onChange={(e) => setPriority(e.target.value)} aria-label="Ticket priority">
              {Object.entries(TICKET_PRIORITIES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <TicketStatusBadge status={ticket.status} />
        )}
      </div>

      {error ? <p className="form-error">{error}</p> : null}

      <div style={{ display: 'grid', gap: 12, margin: '16px 0' }}>
        {messages.map((m) => (
          <div
            key={m.id}
            style={{
              padding: '14px 16px',
              borderRadius: 14,
              border: '1px solid',
              borderColor: m.internal ? '#f5d58a' : m.author_role === 'admin' ? '#cfe0fb' : '#e3e8f0',
              background: m.internal ? '#fff9e8' : m.author_role === 'admin' ? '#f2f7ff' : '#fff',
              marginLeft: m.author_role === (isAdmin ? 'admin' : 'client') ? '8%' : 0,
              marginRight: m.author_role === (isAdmin ? 'admin' : 'client') ? 0 : '8%',
            }}
          >
            <small style={{ display: 'block', marginBottom: 6, color: '#64748b' }}>
              <strong>{m.author_role === 'admin' ? 'Metlamarc Support' : isAdmin ? 'Client' : 'You'}</strong>
              {m.internal ? ' · internal note (not visible to client)' : ''} · {formatDateTime(m.created_at)}
            </small>
            <div style={{ whiteSpace: 'pre-wrap' }}>{m.body}</div>
          </div>
        ))}
        {messages.length === 0 ? <p className="empty-state">No messages yet.</p> : null}
      </div>

      {ticket.status === 'closed' && !isAdmin ? (
        <p className="form-note">This ticket is closed. Open a new ticket if you need more help.</p>
      ) : (
        <form className="form-panel" onSubmit={send} style={{ padding: 0, border: 0 }}>
          <div className="form-grid">
            <label className="field-span">
              {isAdmin ? 'Reply' : 'Add a reply'}
              <textarea rows="4" maxLength={10000} value={body} onChange={(e) => setBody(e.target.value)} required />
            </label>
          </div>
          <div className="btn-row">
            <button className="btn btn-primary" type="submit" disabled={sending}>
              {sending ? 'Sending…' : internal ? 'Save internal note' : 'Send reply'}
            </button>
            {isAdmin ? (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 500 }}>
                <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
                Internal note (hidden from client)
              </label>
            ) : null}
          </div>
        </form>
      )}
    </div>
  )
}
