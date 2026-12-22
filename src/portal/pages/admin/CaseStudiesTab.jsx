import { useCallback, useEffect, useState } from 'react'
import { api } from '../../lib/apiClient'
import { formatDate } from '../../lib/billing'
import { isMissingTable } from '../../components/Tickets'

// Manage client case studies shown on the public Projects page.
// Drafts are PRIVATE: row-level security hides unpublished rows from the
// public. Publishing requires recording that the client approved being named.

const empty = {
  slug: '',
  name: '',
  client_name: '',
  category: '',
  summary: '',
  challenge: '',
  solution: '',
  stack: '',
  outcomes: '',
  url: '',
  sort_order: 100,
  client_approved: false,
}

const slugify = (v) =>
  v
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

function CaseStudiesTab() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState(false)
  const [error, setError] = useState(null)
  const [editingId, setEditingId] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState(empty)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const { data, error: loadError } = await api.from('case_studies').select('*').order('sort_order')
    if (isMissingTable(loadError)) setUnavailable(true)
    else if (loadError) setError(loadError.message)
    else setRows(data || [])
    setLoading(false)
  }, [])

  useEffect(() => {
    Promise.resolve().then(load)
  }, [load])

  const startAdd = () => {
    setEditingId(null)
    setForm(empty)
    setFormOpen(true)
    setError(null)
  }

  const startEdit = (row) => {
    setEditingId(row.id)
    setForm({
      ...empty,
      ...Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v ?? ''])),
      stack: (row.stack || []).join(', '),
      outcomes: (row.outcomes || []).join('\n'),
      client_approved: row.client_approved,
    })
    setFormOpen(true)
    setError(null)
  }

  const field = (e) => {
    const { name, value, type, checked } = e.target
    setForm((f) => {
      const next = { ...f, [name]: type === 'checkbox' ? checked : value }
      if (name === 'name' && !editingId && (!f.slug || f.slug === slugify(f.name))) next.slug = slugify(value)
      return next
    })
  }

  const save = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    const payload = {
      slug: slugify(form.slug || form.name),
      name: form.name.trim(),
      client_name: form.client_name.trim(),
      category: form.category.trim() || null,
      summary: form.summary.trim() || null,
      challenge: form.challenge.trim() || null,
      solution: form.solution.trim() || null,
      stack: form.stack.split(',').map((s) => s.trim()).filter(Boolean),
      outcomes: form.outcomes.split('\n').map((s) => s.trim()).filter(Boolean),
      url: form.url.trim() || null,
      sort_order: Number(form.sort_order) || 100,
      client_approved: Boolean(form.client_approved),
    }
    // Withdrawing approval also unpublishes.
    if (!payload.client_approved) payload.published = false

    const { error: saveError } = editingId
      ? await api.from('case_studies').update(payload).eq('id', editingId)
      : await api.from('case_studies').insert(payload)
    setSaving(false)
    if (saveError) {
      setError(saveError.message)
      return
    }
    setFormOpen(false)
    load()
  }

  const setPublished = async (row, published) => {
    if (published && !row.client_approved) {
      alert('Record the client’s approval first: edit this case study and tick “Client has approved being named”.')
      return
    }
    if (published && !row.challenge && !row.solution && !row.summary) {
      alert('Add at least a summary before publishing.')
      return
    }
    const verb = published ? 'Publish this case study on the public website?' : 'Unpublish this case study? It will disappear from the website immediately.'
    if (!confirm(verb)) return
    const { error: updateError } = await api.from('case_studies').update({ published }).eq('id', row.id)
    if (updateError) alert(updateError.message)
    load()
  }

  const remove = async (row) => {
    if (!confirm(`Delete the case study “${row.name}”? This cannot be undone.`)) return
    const { error: deleteError } = await api.from('case_studies').delete().eq('id', row.id)
    if (deleteError) alert(deleteError.message)
    load()
  }

  if (unavailable) {
    return (
      <div className="portal-card">
        <h2>Case Studies</h2>
        <p className="form-error">This feature is not available yet. Contact your developer.</p>
      </div>
    )
  }

  return (
    <div>
      <div className="section-toolbar">
        <div>
          <h2>Website case studies</h2>
          <p className="form-note" style={{ margin: 0 }}>
            Drafts are private. Published case studies appear on the website’s Projects page immediately.
          </p>
        </div>
        <button className="btn btn-primary" type="button" onClick={startAdd}>
          + Add case study
        </button>
      </div>

      {error ? <p className="form-error">{error}</p> : null}

      {formOpen ? (
        <form className="portal-card form-panel" onSubmit={save}>
          <h3>{editingId ? 'Edit case study' : 'New case study'}</h3>
          <div className="form-grid">
            <label>
              Project name
              <input name="name" value={form.name} onChange={field} required maxLength={160} />
            </label>
            <label>
              Client name (as shown publicly)
              <input name="client_name" value={form.client_name} onChange={field} required maxLength={160} />
            </label>
            <label>
              Category
              <input name="category" value={form.category} onChange={field} maxLength={60} placeholder="Fintech, E-commerce…" />
            </label>
            <label>
              Web address slug
              <input name="slug" value={form.slug} onChange={field} required pattern="[a-z0-9]+(-[a-z0-9]+)*" />
            </label>
            <label className="field-span">
              Summary (one or two sentences)
              <textarea name="summary" rows="2" value={form.summary} onChange={field} maxLength={600} />
            </label>
            <label className="field-span">
              Challenge
              <textarea name="challenge" rows="3" value={form.challenge} onChange={field} maxLength={3000} />
            </label>
            <label className="field-span">
              Solution
              <textarea name="solution" rows="3" value={form.solution} onChange={field} maxLength={3000} />
            </label>
            <label className="field-span">
              Outcomes (one per line, verifiable results only)
              <textarea name="outcomes" rows="3" value={form.outcomes} onChange={field} />
            </label>
            <label>
              Technology (comma separated)
              <input name="stack" value={form.stack} onChange={field} placeholder="Next.js, PostgreSQL, Docker" />
            </label>
            <label>
              Public link (optional)
              <input name="url" type="url" value={form.url} onChange={field} placeholder="https://" />
            </label>
            <label>
              Display order (lower first)
              <input name="sort_order" type="number" value={form.sort_order} onChange={field} />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, alignSelf: 'end' }}>
              <input name="client_approved" type="checkbox" checked={form.client_approved} onChange={field} style={{ width: 'auto' }} />
              Client has approved being named publicly
            </label>
          </div>
          <div className="btn-row">
            <button className="btn btn-primary" type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save draft'}
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => setFormOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      <div className="portal-card">
        {loading ? (
          <p className="empty-state">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="empty-state">No case studies yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Case study</th>
                  <th>Client approval</th>
                  <th>Visibility</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.name}</strong>
                      <div>
                        {row.client_name}
                        {row.category ? ` · ${row.category}` : ''}
                      </div>
                    </td>
                    <td>
                      <span className={`badge ${row.client_approved ? 'badge-paid' : 'badge-unpaid'}`}>
                        {row.client_approved ? 'Approved' : 'Not yet'}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${row.published ? 'badge-live' : 'badge-void'}`}>
                        {row.published ? `Live since ${formatDate(row.published_at)}` : 'Private draft'}
                      </span>
                    </td>
                    <td>
                      <div className="btn-row">
                        <button className="btn btn-ghost btn-sm" type="button" onClick={() => startEdit(row)}>
                          Edit
                        </button>
                        {row.published ? (
                          <>
                            <a className="btn btn-ghost btn-sm" href={`/projects/#${row.slug}`} target="_blank" rel="noreferrer">
                              View on site
                            </a>
                            <button className="btn btn-danger btn-sm" type="button" onClick={() => setPublished(row, false)}>
                              Unpublish
                            </button>
                          </>
                        ) : (
                          <button className="btn btn-success btn-sm" type="button" onClick={() => setPublished(row, true)}>
                            Publish
                          </button>
                        )}
                        {!row.published ? (
                          <button className="btn btn-ghost btn-sm" type="button" onClick={() => remove(row)}>
                            Delete
                          </button>
                        ) : null}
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

export default CaseStudiesTab
