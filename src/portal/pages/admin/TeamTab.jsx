import { useCallback, useEffect, useState } from 'react'
import { api } from '../../lib/apiClient'
import { isMissingTable } from '../../components/Tickets'
import { removeImage, uploadImage, validateImage } from '../../lib/mediaUpload'
import { BUILTIN_TEAM } from '@/content/team'
import { SOCIAL_TYPES } from '@/lib/socials'

// Leadership profiles shown on the public About page. Hidden profiles stay
// private until published.

// Built-in people (src/content/team.ts) show on the website until the team is
// saved here. They are listed as editable rows; saving one stores it.
const builtinRow = (m) => ({ name: m.name, title: m.title, bio: m.bio || '', linkedin_url: m.linkedin_url || '', email: m.email || '', links: (m.links || []).map((l) => ({ ...l })), sort_order: m.sort_order ?? 10, published: true, photo_url: m.photo_url || '' })

const empty = { name: '', title: '', bio: '', linkedin_url: '', email: '', links: [], sort_order: 100, published: false, photo_url: '' }
const LINK_TYPES = SOCIAL_TYPES.filter((t) => t.key !== 'linkedin')

function TeamTab() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState(false)
  const [error, setError] = useState(null)
  const [editingId, setEditingId] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState(empty)
  const [photo, setPhoto] = useState(null)
  const [preview, setPreview] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const { data, error: loadError } = await api.from('team_members').select('*').order('sort_order')
    if (isMissingTable(loadError)) setUnavailable(true)
    else if (loadError) setError(loadError.message)
    else setRows(data || [])
    setLoading(false)
  }, [])

  useEffect(() => {
    Promise.resolve().then(load)
  }, [load])

  useEffect(() => {
    if (!photo) return undefined
    const url = URL.createObjectURL(photo)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])

  const open = (row) => {
    setEditingId(row?.builtin ? null : (row?.id ?? null))
    setForm(row ? { ...empty, ...Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v ?? ''])), published: row.published, links: Array.isArray(row.links) ? row.links.map((l) => ({ ...l })) : [] } : empty)
    setPhoto(null)
    setPreview(row?.photo_url || '')
    setFormOpen(true)
    setError(null)
  }

  const field = (e) => {
    const { name, value, type, checked } = e.target
    setForm((f) => ({ ...f, [name]: type === 'checkbox' ? checked : value }))
  }

  const pickPhoto = (e) => {
    const file = e.target.files?.[0]
    const problem = validateImage(file)
    if (problem) {
      setError(problem)
      e.target.value = ''
      return
    }
    setError(null)
    setPhoto(file)
  }

  const save = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      let photoUrl = form.photo_url || null
      if (photo) photoUrl = await uploadImage(photo, 'team')
      const payload = {
        name: form.name.trim(),
        title: form.title.trim(),
        bio: form.bio.trim() || null,
        linkedin_url: form.linkedin_url.trim() || null,
        email: form.email.trim() || null,
        links: (Array.isArray(form.links) ? form.links : []).map((l) => ({ type: l.type, url: String(l.url || '').trim() })).filter((l) => l.url),
        sort_order: Number(form.sort_order) || 100,
        published: Boolean(form.published),
        photo_url: photoUrl,
      }
      const { error: saveError } = editingId
        ? await api.from('team_members').update(payload).eq('id', editingId)
        : await api.from('team_members').insert(payload)
      if (saveError) throw saveError
      // The website switches from built-in people to this list once it has a
      // profile, so save the other built-in people too and nobody disappears.
      if (!editingId && rows.length === 0) {
        for (const m of BUILTIN_TEAM) {
          if (m.name.trim().toLowerCase() === payload.name.toLowerCase()) continue
          const { error: seedError } = await api.from('team_members').insert(builtinRow(m))
          if (seedError) throw seedError
        }
      }
      if (photo && form.photo_url && form.photo_url !== photoUrl) await removeImage(form.photo_url)
      setFormOpen(false)
      load()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const removePhoto = async () => {
    if (!editingId || !form.photo_url) {
      setPhoto(null)
      setPreview('')
      return
    }
    if (!confirm('Remove this photo? The profile will show initials instead.')) return
    const { error: updateError } = await api.from('team_members').update({ photo_url: null }).eq('id', editingId)
    if (updateError) return setError(updateError.message)
    await removeImage(form.photo_url)
    setForm((f) => ({ ...f, photo_url: '' }))
    setPhoto(null)
    setPreview('')
    load()
  }

  const togglePublished = async (row) => {
    const msg = row.published ? `Hide ${row.name} from the website?` : `Show ${row.name} on the About page?`
    if (!confirm(msg)) return
    const { error: updateError } = await api.from('team_members').update({ published: !row.published }).eq('id', row.id)
    if (updateError) alert(updateError.message)
    load()
  }

  const remove = async (row) => {
    if (!confirm(`Delete the profile for ${row.name}? This cannot be undone.`)) return
    const { error: deleteError } = await api.from('team_members').delete().eq('id', row.id)
    if (deleteError) return alert(deleteError.message)
    await removeImage(row.photo_url)
    load()
  }

  if (unavailable) {
    return (
      <div className="portal-card">
        <h2>Leadership team</h2>
        <p className="form-error">This feature is not available yet. Contact your developer.</p>
      </div>
    )
  }

  return (
    <div>
      <div className="section-toolbar">
        <div>
          <h2>Leadership team</h2>
          <p className="form-note" style={{ margin: 0 }}>
            Profiles shown on the About page. Hidden profiles are private. Only list people currently with the company.
          </p>
        </div>
        <button className="btn btn-primary" type="button" onClick={() => open(null)}>
          + Add person
        </button>
      </div>

      {error ? <p className="form-error">{error}</p> : null}

      {formOpen ? (
        <form className="portal-card form-panel" onSubmit={save}>
          <h3>{editingId || form.builtin ? 'Edit profile' : 'New profile'}</h3>
          <div className="media-editor">
            <div className="media-preview media-preview-portrait">
              {preview ? <img src={preview} alt="" /> : <span>No photo</span>}
            </div>
            <div className="media-editor-actions">
              <label className="btn btn-ghost btn-sm">
                {preview ? 'Replace photo' : 'Upload photo'}
                <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={pickPhoto} hidden />
              </label>
              {preview ? (
                <button className="btn btn-ghost btn-sm" type="button" onClick={removePhoto}>
                  Remove photo
                </button>
              ) : null}
              <p className="form-note">Portrait (4:5), at least 800 × 1000 px, plain background. JPG, PNG or WebP up to 5 MB.</p>
            </div>
          </div>
          <div className="form-grid">
            <label>
              Full name
              <input name="name" value={form.name} onChange={field} required minLength={2} maxLength={120} />
            </label>
            <label>
              Job title
              <input name="title" value={form.title} onChange={field} required minLength={2} maxLength={120} placeholder="Chief Executive Officer" />
            </label>
            <label className="field-span">
              Short biography (factual: role, focus and verifiable experience only)
              <textarea name="bio" rows="4" value={form.bio} onChange={field} maxLength={1200} />
            </label>
            <label>
              LinkedIn profile (optional)
              <input name="linkedin_url" type="url" value={form.linkedin_url} onChange={field} placeholder="https://www.linkedin.com/in/…" pattern="https://.*" />
            </label>
            <label>
              Public email (optional)
              <input name="email" type="email" value={form.email} onChange={field} />
            </label>
            <div className="field-span team-links">
              <span className="team-links-title">Other links (optional)</span>
              <span className="form-note">Personal website, X, Facebook, Instagram, GitHub and more. Each appears as an icon on the profile. Links must start with https://</span>
              {(Array.isArray(form.links) ? form.links : []).map((l, i) => (
                <div className="team-link-row" key={i}>
                  <select value={l.type} aria-label="Link type" onChange={(e) => setForm((f) => ({ ...f, links: f.links.map((x, j) => (j === i ? { ...x, type: e.target.value } : x)) }))}>
                    {LINK_TYPES.map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="url"
                    pattern="https://.*"
                    value={l.url}
                    aria-label="Link address"
                    placeholder={LINK_TYPES.find((t) => t.key === l.type)?.placeholder || 'https://'}
                    onChange={(e) => setForm((f) => ({ ...f, links: f.links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) }))}
                  />
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm((f) => ({ ...f, links: f.links.filter((_, j) => j !== i) }))}>
                    Remove
                  </button>
                </div>
              ))}
              {(Array.isArray(form.links) ? form.links : []).length < 10 ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm team-link-add"
                  onClick={() => setForm((f) => {
                    const used = new Set((Array.isArray(f.links) ? f.links : []).map((x) => x.type))
                    const next = LINK_TYPES.find((t) => !used.has(t.key))?.key || 'other'
                    return { ...f, links: [...(Array.isArray(f.links) ? f.links : []), { type: next, url: '' }] }
                  })}
                >
                  + Add a link
                </button>
              ) : null}
            </div>
            <label>
              Display order (lower first)
              <input name="sort_order" type="number" value={form.sort_order} onChange={field} />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, alignSelf: 'end' }}>
              <input name="published" type="checkbox" checked={form.published} onChange={field} style={{ width: 'auto' }} />
              Show on the website
            </label>
          </div>
          <div className="btn-row">
            <button className="btn btn-primary" type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save profile'}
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
          <>
            <p className="team-builtin-note">
              These people are on the About page from the website's built-in content. Press <strong>Edit</strong> to change a profile, add a photo or LinkedIn link: it is then saved here and managed from this page.
            </p>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Person</th>
                    <th>Photo</th>
                    <th>Visibility</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {BUILTIN_TEAM.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <strong>{m.name}</strong>
                        <div>{m.title}</div>
                      </td>
                      <td>
                        <span className="badge badge-void">None</span>
                      </td>
                      <td>
                        <span className="badge badge-live">On website (built-in)</span>
                      </td>
                      <td>
                        <div className="btn-row">
                          <button className="btn btn-primary btn-sm" type="button" onClick={() => open({ ...builtinRow(m), builtin: true })}>
                            Edit
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Person</th>
                  <th>Photo</th>
                  <th>Visibility</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.name}</strong>
                      <div>{row.title}</div>
                    </td>
                    <td>
                      {row.photo_url ? <img className="media-thumb" src={row.photo_url} alt="" /> : <span className="badge badge-void">None</span>}
                    </td>
                    <td>
                      <span className={`badge ${row.published ? 'badge-live' : 'badge-void'}`}>{row.published ? 'On website' : 'Hidden'}</span>
                    </td>
                    <td>
                      <div className="btn-row">
                        <button className="btn btn-ghost btn-sm" type="button" onClick={() => open(row)}>
                          Edit
                        </button>
                        <button className={`btn btn-sm ${row.published ? 'btn-ghost' : 'btn-success'}`} type="button" onClick={() => togglePublished(row)}>
                          {row.published ? 'Hide' : 'Publish'}
                        </button>
                        <button className="btn btn-danger btn-sm" type="button" onClick={() => remove(row)}>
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

export default TeamTab
