import { useCallback, useEffect, useState } from 'react'
import { api, storageAction, uploadFile } from '../lib/apiClient'
import { formatDate } from '../lib/billing'

// PDF and Word documents shared with clients. Files live in private Supabase
// Storage; downloads use short-lived links issued by the server after it
// checks who is asking.

const CATEGORIES = [
  ['contract', 'Contract'],
  ['proposal', 'Proposal'],
  ['invoice', 'Invoice'],
  ['report', 'Report'],
  ['other', 'Other'],
]
const label = Object.fromEntries(CATEGORIES)
const ACCEPT = '.pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const size = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

async function download(doc) {
  try {
    const { url } = await storageAction('doc-download', { id: doc.id })
    window.location.href = url
  } catch (err) {
    alert(err.message)
  }
}

/** Admin: upload and manage documents for every client. */
export function AdminDocuments({ clients }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [clientFilter, setClientFilter] = useState('')
  const [form, setForm] = useState({ client_id: '', title: '', category: 'contract', visible_to_client: true })
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data, error: loadError } = await api.from('documents').select('*').order('created_at', { ascending: false })
    if (loadError) setError(loadError.message)
    else setRows(data || [])
    setLoading(false)
  }, [])

  useEffect(() => {
    Promise.resolve().then(load)
  }, [load])

  const upload = async (e) => {
    e.preventDefault()
    if (!file) return setError('Choose a PDF or Word file.')
    setBusy(true)
    setError(null)
    try {
      const body = new FormData()
      body.append('file', file)
      for (const [k, v] of Object.entries(form)) body.append(k, String(v))
      await uploadFile('doc-upload', body)
      setForm((f) => ({ ...f, title: '' }))
      setFile(null)
      e.target.reset()
      load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async (doc) => {
    if (!confirm(`Delete “${doc.title}”? The file is removed permanently.`)) return
    try {
      await storageAction('doc-delete', { id: doc.id })
      load()
    } catch (err) {
      alert(err.message)
    }
  }

  const toggle = async (doc) => {
    const { error: updateError } = await api.from('documents').update({ visible_to_client: !doc.visible_to_client }).eq('id', doc.id)
    if (updateError) alert(updateError.message)
    load()
  }

  const clientName = (id) => clients.find((c) => c.id === id)?.company_name || 'Unknown client'
  const visible = clientFilter ? rows.filter((r) => r.client_id === clientFilter) : rows

  return (
    <div>
      <form className="portal-card form-panel" onSubmit={upload}>
        <h3>Upload a document</h3>
        <p className="form-note" style={{ marginTop: 0 }}>PDF or Word, up to 20 MB. Stored privately; clients download it through a link that expires after a minute.</p>
        <div className="form-grid">
          <label>
            Client
            <select value={form.client_id} onChange={(e) => setForm({ ...form, client_id: e.target.value })} required>
              <option value="">Choose a client</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.company_name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Title
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required maxLength={200} placeholder="Service agreement 2027" />
          </label>
          <label>
            Category
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {CATEGORIES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label>
            File
            <input type="file" accept={ACCEPT} onChange={(e) => setFile(e.target.files?.[0] || null)} required />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <input type="checkbox" checked={form.visible_to_client} onChange={(e) => setForm({ ...form, visible_to_client: e.target.checked })} style={{ width: 'auto' }} />
            Visible to the client
          </label>
        </div>
        {error ? <p className="form-error">{error}</p> : null}
        <div className="btn-row">
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? 'Uploading…' : 'Upload document'}
          </button>
        </div>
      </form>

      <div className="section-toolbar">
        <h2>All documents</h2>
        <select value={clientFilter} onChange={(e) => setClientFilter(e.target.value)} aria-label="Filter by client">
          <option value="">All clients</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.company_name}
            </option>
          ))}
        </select>
      </div>
      <div className="portal-card">
        {loading ? (
          <p className="empty-state">Loading…</p>
        ) : visible.length === 0 ? (
          <p className="empty-state">No documents yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Client</th>
                  <th>Visibility</th>
                  <th>Added</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visible.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <strong>{d.title}</strong>
                      <div>
                        {label[d.category] || 'Other'} · {d.file_name} · {size(d.size_bytes || 0)}
                      </div>
                    </td>
                    <td>{clientName(d.client_id)}</td>
                    <td>
                      <span className={`badge ${d.visible_to_client ? 'badge-live' : 'badge-void'}`}>{d.visible_to_client ? 'Client can see' : 'Admins only'}</span>
                    </td>
                    <td>{formatDate(d.created_at)}</td>
                    <td>
                      <div className="btn-row">
                        <button className="btn btn-ghost btn-sm" type="button" onClick={() => download(d)}>
                          Download
                        </button>
                        <button className="btn btn-ghost btn-sm" type="button" onClick={() => toggle(d)}>
                          {d.visible_to_client ? 'Hide' : 'Share'}
                        </button>
                        <button className="btn btn-danger btn-sm" type="button" onClick={() => remove(d)}>
                          Delete
                        </button>
                      </div>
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

/** Client: documents Metlamarc has shared with their company. */
export function ClientDocuments() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api
      .from('documents')
      .select('*')
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        setRows(data || [])
        setLoading(false)
      })
  }, [])

  return (
    <div className="portal-card">
      <h2>Documents</h2>
      {loading ? (
        <p className="empty-state">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="empty-state">No documents have been shared with you yet.</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Document</th>
                <th>Type</th>
                <th>Added</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.id}>
                  <td>
                    <strong>{d.title}</strong>
                    <div>{size(d.size_bytes || 0)}</div>
                  </td>
                  <td>{label[d.category] || 'Other'}</td>
                  <td>{formatDate(d.created_at)}</td>
                  <td>
                    <button className="btn btn-primary btn-sm" type="button" onClick={() => download(d)}>
                      Download
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
