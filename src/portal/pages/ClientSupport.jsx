import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/apiClient'
import { formatDateTime } from '../lib/billing'
import { TICKET_CATEGORIES, TICKET_PRIORITIES, TicketStatusBadge, TicketThread, isMissingTable } from '../components/Tickets'

const emptyTicket = { subject: '', category: 'technical', priority: 'normal', message: '' }

function ClientSupport({ clientId }) {
  const [tickets, setTickets] = useState([])
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState(false)
  const [error, setError] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState(emptyTicket)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const { data, error: loadError } = await api
      .from('tickets')
      .select('*')
      .eq('client_id', clientId)
      .order('last_message_at', { ascending: false })
    if (isMissingTable(loadError)) setUnavailable(true)
    else if (loadError) setError(loadError.message)
    else setTickets(data || [])
    setLoading(false)
  }, [clientId])

  useEffect(() => {
    Promise.resolve().then(load)
  }, [load])

  const field = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    const { data: userData } = await api.auth.getUser()
    const { data: ticket, error: ticketError } = await api
      .from('tickets')
      .insert({
        client_id: clientId,
        created_by: userData.user.id,
        subject: form.subject.trim(),
        category: form.category,
        priority: form.priority,
      })
      .select()
      .single()
    if (ticketError) {
      setSaving(false)
      setError(ticketError.message)
      return
    }
    const { error: msgError } = await api.from('ticket_messages').insert({
      ticket_id: ticket.id,
      author_id: userData.user.id,
      author_role: 'client',
      body: form.message.trim(),
    })
    setSaving(false)
    if (msgError) {
      setError(`Ticket created, but your message could not be saved: ${msgError.message}`)
    }
    setForm(emptyTicket)
    setFormOpen(false)
    await load()
    setSelectedId(ticket.id)
  }

  if (unavailable) {
    return (
      <div className="portal-card">
        <h2>Support</h2>
        <p className="form-note">Online support tickets are being set up. In the meantime, please email or WhatsApp the Metlamarc team.</p>
      </div>
    )
  }

  const selected = tickets.find((t) => t.id === selectedId)
  if (selected) {
    return <TicketThread ticket={selected} isAdmin={false} onChanged={load} onBack={() => setSelectedId(null)} />
  }

  return (
    <div>
      <div className="section-toolbar">
        <h2>Support tickets</h2>
        <button className="btn btn-primary" type="button" onClick={() => setFormOpen(true)}>
          + New ticket
        </button>
      </div>

      {error ? <p className="form-error">{error}</p> : null}

      {formOpen ? (
        <form className="portal-card form-panel" onSubmit={submit}>
          <h3>New support ticket</h3>
          <div className="form-grid">
            <label className="field-span">
              Subject
              <input name="subject" maxLength={200} value={form.subject} onChange={field} required placeholder="Short summary of the issue" />
            </label>
            <label>
              Category
              <select name="category" value={form.category} onChange={field}>
                {Object.entries(TICKET_CATEGORIES).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Priority
              <select name="priority" value={form.priority} onChange={field}>
                {Object.entries(TICKET_PRIORITIES).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-span">
              Describe the issue
              <textarea
                name="message"
                rows="5"
                maxLength={10000}
                value={form.message}
                onChange={field}
                required
                placeholder="What happened, what you expected, and any error messages or affected URLs."
              />
            </label>
          </div>
          <p className="form-note">Never share passwords in a ticket. Our team will never ask for them.</p>
          <div className="btn-row">
            <button className="btn btn-primary" type="submit" disabled={saving}>
              {saving ? 'Submitting…' : 'Submit ticket'}
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => setFormOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      <div className="portal-card">
        {loading ? (
          <p className="empty-state">Loading tickets…</p>
        ) : tickets.length === 0 ? (
          <p className="empty-state">No support tickets yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Subject</th>
                  <th>Category</th>
                  <th>Status</th>
                  <th>Last activity</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {tickets.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <strong>{t.subject}</strong>
                    </td>
                    <td>{TICKET_CATEGORIES[t.category]}</td>
                    <td>
                      <TicketStatusBadge status={t.status} />
                    </td>
                    <td>{formatDateTime(t.last_message_at)}</td>
                    <td>
                      <button className="btn btn-ghost btn-sm" type="button" onClick={() => setSelectedId(t.id)}>
                        Open
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

export default ClientSupport
