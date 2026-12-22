import { useCallback, useEffect, useState } from 'react'
import { api } from '../../lib/apiClient'
import { formatDateTime } from '../../lib/billing'
import { isMissingTable } from '../../components/Tickets'

const IGNORED_KEYS = new Set(['updated_at', 'last_message_at'])

function changedFields(entry) {
  if (entry.action !== 'UPDATE' || !entry.old_data || !entry.new_data) return []
  return Object.keys(entry.new_data).filter(
    (k) => !IGNORED_KEYS.has(k) && JSON.stringify(entry.old_data[k]) !== JSON.stringify(entry.new_data[k]),
  )
}

function describe(entry) {
  const data = entry.new_data || entry.old_data || {}
  return data.invoice_number || data.quote_number || data.company_name || data.subject || data.name || data.email || entry.record_id?.slice(0, 8)
}

const fmt = (v) => (v === null || v === undefined ? '∅' : typeof v === 'object' ? JSON.stringify(v) : String(v))

// Read-only view of public.audit_log (migration-v4.sql). Rows are written by
// database triggers and cannot be edited or deleted from the app.
function AuditLogTab() {
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState(false)
  const [error, setError] = useState(null)
  const [table, setTable] = useState('all')

  const load = useCallback(async () => {
    let query = api.from('audit_log').select('*').order('occurred_at', { ascending: false }).limit(300)
    if (table !== 'all') query = query.eq('table_name', table)
    const { data, error: loadError } = await query
    if (isMissingTable(loadError)) setUnavailable(true)
    else if (loadError) setError(loadError.message)
    else setEntries(data || [])
    setLoading(false)
  }, [table])

  useEffect(() => {
    Promise.resolve().then(load)
  }, [load])

  if (unavailable) {
    return (
      <div className="portal-card">
        <h2>Audit Log</h2>
        <p className="form-error">This feature is not available yet. Contact your developer.</p>
      </div>
    )
  }

  return (
    <div>
      <div className="section-toolbar">
        <div>
          <h2>Audit log</h2>
          <p className="form-note" style={{ margin: 0 }}>The latest 300 changes to clients, invoices, quotes, accounts, tickets and case studies.</p>
        </div>
        <select value={table} onChange={(e) => setTable(e.target.value)} aria-label="Filter by area">
          <option value="all">All areas</option>
          <option value="invoices">Invoices</option>
          <option value="quotes">Quotes</option>
          <option value="clients">Clients</option>
          <option value="profiles">Accounts</option>
          <option value="tickets">Tickets</option>
          <option value="case_studies">Case studies</option>
        </select>
      </div>
      {error ? <p className="form-error">{error}</p> : null}
      <div className="portal-card">
        {loading ? (
          <p className="empty-state">Loading…</p>
        ) : entries.length === 0 ? (
          <p className="empty-state">No changes recorded yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Who</th>
                  <th>What</th>
                  <th>Change</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => {
                  const fields = changedFields(e)
                  return (
                    <tr key={e.id}>
                      <td>{formatDateTime(e.occurred_at)}</td>
                      <td>{e.actor_email || (e.actor_id ? e.actor_id.slice(0, 8) : 'System')}</td>
                      <td>
                        <span className={`badge ${e.action === 'DELETE' ? 'badge-overdue' : e.action === 'INSERT' ? 'badge-paid' : 'badge-planning'}`}>
                          {e.action.toLowerCase()}
                        </span>{' '}
                        {e.table_name.replace('_', ' ')} <strong>{describe(e)}</strong>
                      </td>
                      <td className="cell-wrap" style={{ fontSize: '0.85rem' }}>
                        {fields.length
                          ? fields.slice(0, 4).map((k) => (
                              <div key={k}>
                                {k}: {fmt(e.old_data[k])} → <strong>{fmt(e.new_data[k])}</strong>
                              </div>
                            ))
                          : 'No field changes'}
                        {fields.length > 4 ? <div>+{fields.length - 4} more</div> : null}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

export default AuditLogTab
