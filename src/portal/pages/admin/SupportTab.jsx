import { useCallback, useEffect, useState } from 'react'
import { api } from '../../lib/apiClient'
import { ListTools, matchesQuery, useListSearch } from '../../lib/tableTools'
import { formatDateTime } from '../../lib/billing'
import { TICKET_CATEGORIES, TICKET_PRIORITIES, TicketStatusBadge, TicketThread, isMissingTable } from '../../components/Tickets'

const OPEN_STATUSES = ['open', 'in_progress', 'waiting_client']

function SupportTab() {
  const [q, setQ] = useListSearch()
  const [tickets, setTickets] = useState([])
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState(false)
  const [error, setError] = useState(null)
  const [filter, setFilter] = useState('active')
  const [selectedId, setSelectedId] = useState(null)

  const load = useCallback(async () => {
    const { data, error: loadError } = await api
      .from('tickets')
      .select('*, clients(company_name)')
      .order('last_message_at', { ascending: false })
      .limit(500)
    if (isMissingTable(loadError)) setUnavailable(true)
    else if (loadError) setError(loadError.message)
    else setTickets(data || [])
    setLoading(false)
  }, [])

  useEffect(() => {
    Promise.resolve().then(load)
  }, [load])

  if (unavailable) {
    return (
      <div className="portal-card">
        <h2>Support</h2>
        <p className="form-error">This feature is not available yet. Contact your developer.</p>
      </div>
    )
  }

  const selected = tickets.find((t) => t.id === selectedId)
  if (selected) return <TicketThread ticket={selected} isAdmin onChanged={load} onBack={() => setSelectedId(null)} />

  const priorityRank = { urgent: 0, high: 1, normal: 2, low: 3 }
  const visible = tickets
    .filter((t) => (filter === 'active' ? OPEN_STATUSES.includes(t.status) : filter === 'all' ? true : t.status === filter))
    .filter((t) => matchesQuery(q, t.subject, t.category, t.priority, t.clients?.company_name))
    .sort((a, b) => (filter === 'active' ? priorityRank[a.priority] - priorityRank[b.priority] : 0))

  const needsReply = tickets.filter((t) => t.status === 'open').length

  return (
    <div>
      <div className="stat-grid">
        <div className={`stat-tile ${needsReply ? 'is-warning' : ''}`}>
          <strong>{needsReply}</strong>
          <span>Awaiting our reply</span>
        </div>
        <div className="stat-tile">
          <strong>{tickets.filter((t) => t.status === 'waiting_client').length}</strong>
          <span>Waiting on client</span>
        </div>
        <div className="stat-tile">
          <strong>{tickets.filter((t) => OPEN_STATUSES.includes(t.status) && ['high', 'urgent'].includes(t.priority)).length}</strong>
          <span>High / urgent open</span>
        </div>
      </div>

      <div className="section-toolbar">
        <h2>Tickets</h2>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter tickets">
          <option value="active">Active</option>
          <option value="open">Awaiting our reply</option>
          <option value="waiting_client">Waiting on client</option>
          <option value="resolved">Resolved</option>
          <option value="closed">Closed</option>
          <option value="all">All</option>
        </select>
      </div>

      {error ? <p className="form-error">{error}</p> : null}

      <ListTools q={q} setQ={setQ} shown={visible.length} total={tickets.length} placeholder="Search subject or client…" />

      <div className="portal-card">
        {loading ? (
          <p className="empty-state">Loading tickets…</p>
        ) : visible.length === 0 ? (
          <p className="empty-state">No tickets in this view.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Subject</th>
                  <th>Client</th>
                  <th>Category</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Last activity</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visible.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <strong>{t.subject}</strong>
                    </td>
                    <td>{t.clients?.company_name || 'Unknown client'}</td>
                    <td>{TICKET_CATEGORIES[t.category]}</td>
                    <td>
                      <span className={`badge ${['high', 'urgent'].includes(t.priority) ? 'badge-overdue' : ''}`}>{TICKET_PRIORITIES[t.priority]}</span>
                    </td>
                    <td>
                      <TicketStatusBadge status={t.status} isAdmin />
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

export default SupportTab
