import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, uploadFile } from '../../lib/apiClient'
import { ListTools, downloadCsv, matchesQuery, useListSearch, useOpenNew } from '../../lib/tableTools'
import { Chips, Drawer, EmptyPanel, KpiRow, RowMenu, Tag, attempt, notify, timeAgo } from '../../components/AdminUi'
import { LEARN_CATEGORIES, LEARN_LEVELS, builtinResources } from '@/content/learn'
import { Markdown, readingMinutes, slugify } from '@/lib/miniMarkdown'

// Learning Hub: guides, integration docs, checklists and templates on /learn.
// Built-in resources ship with the website. Editing or hiding one saves a copy
// with the same slug, which takes over; "Reset" deletes the copy.

const catLabel = (v) => LEARN_CATEGORIES.find((c) => c.value === v)?.label || v
const levelLabel = (v) => LEARN_LEVELS.find((l) => l.value === v)?.label || v
const FILE_TYPES = '.pdf,.docx,.pptx,.xlsx,.zip'
const blank = { slug: '', title: '', category: 'guide', level: 'beginner', summary: '', body: '', tags: [], read_minutes: '', author: 'Metlamarc Engineering', external_url: '', file_url: '', file_name: '', published: false, featured: false }

const HELP = [
  ['## Heading', 'Section heading (shows in the page contents)'],
  ['### Smaller heading', 'Sub-heading'],
  ['- item', 'Bullet list; 1. for numbered'],
  ['- [ ] task', 'Checklist box'],
  ['**bold**  *italic*  `code`', 'Inline styles'],
  ['[text](https://...)', 'Link'],
  ['> **Note:** text', 'Highlighted note'],
  ['```bash ... ```', 'Code block (three backticks on their own lines)'],
  ['| A | B |', 'Table: header row, then | --- | --- |, then rows'],
]

function LearnTab({ canEdit = true }) {
  const [rows, setRows] = useState(null)
  const [stats, setStats] = useState({})
  const [error, setError] = useState(null)
  const [q, setQ] = useListSearch()
  const [filter, setFilter] = useState('all')
  const [cat, setCat] = useState('all')
  const [editor, setEditor] = useState(null)
  const [preview, setPreview] = useState(false)
  const [uploading, setUploading] = useState(false)

  const load = useCallback(async () => {
    const [res, st] = await Promise.all([api.from('learn_resources').select('*').order('updated_at', { ascending: false }), api.from('learn_stats').select('*')])
    if (res.error) return setError(res.error.message)
    setError(null)
    setRows(res.data || [])
    setStats(Object.fromEntries((st.data || []).map((s) => [s.slug, s.downloads || 0])))
  }, [])
  useEffect(() => {
    Promise.resolve().then(load)
  }, [load])

  useOpenNew(() => canEdit && openNew())

  // Built-ins first (with any saved copy applied), then custom resources.
  const items = useMemo(() => {
    if (!rows) return []
    const bySlug = new Map(rows.map((r) => [r.slug, r]))
    const builtinSlugs = new Set(builtinResources.map((b) => b.slug))
    return [
      ...builtinResources.map((b) => {
        const row = bySlug.get(b.slug)
        return row ? { ...row, source: 'edited', original: b } : { ...b, id: null, source: 'builtin', original: b }
      }),
      ...rows.filter((r) => !builtinSlugs.has(r.slug)).map((r) => ({ ...r, source: 'custom' })),
    ].map((r) => ({ ...r, downloads: stats[r.slug] || 0 }))
  }, [rows, stats])

  if (error) return <EmptyPanel icon="file" title="The Learning Hub could not be loaded" text={error} />
  if (!rows) return <div className="portal-card" style={{ height: 240 }} aria-busy="true" />

  const visible = items
    .filter((r) => (filter === 'all' ? true : filter === 'published' ? r.published : filter === 'hidden' ? !r.published : filter === 'featured' ? r.featured : filter === 'custom' ? r.source === 'custom' : r.source !== 'custom'))
    .filter((r) => cat === 'all' || r.category === cat)
    .filter((r) => matchesQuery(q, r.title, r.slug, r.summary, ...(r.tags || [])))
  const published = items.filter((r) => r.published).length
  const totalDownloads = items.reduce((s, r) => s + r.downloads, 0)
  const top = [...items].sort((a, b) => b.downloads - a.downloads)[0]

  function openNew() {
    setPreview(false)
    setEditor({ ...blank, isNew: true })
  }
  const openEdit = (r) => {
    setPreview(false)
    setEditor({ ...blank, ...r, tags: r.tags || [], read_minutes: r.read_minutes || '', external_url: r.external_url || '', file_url: r.file_url || '', file_name: r.file_name || '', isNew: !r.id })
  }

  const payload = (e) => ({
    slug: e.slug.trim(),
    title: e.title.trim(),
    category: e.category,
    level: e.level,
    summary: e.summary.trim() || null,
    body: e.body,
    tags: e.tags,
    read_minutes: Number(e.read_minutes) || readingMinutes(e.body),
    author: e.author.trim() || null,
    external_url: e.external_url.trim() || null,
    file_url: e.file_url.trim() || null,
    file_name: e.file_name.trim() || null,
    published: Boolean(e.published),
    featured: Boolean(e.featured),
  })

  const save = async (ev) => {
    ev.preventDefault()
    const e = editor
    if (!e.title.trim() || !e.slug.trim()) return notify('Add a title and web address.', 'bad')
    const ok = e.id ? await attempt(api.from('learn_resources').update(payload(e)).eq('id', e.id), 'Saved') : await attempt(api.from('learn_resources').insert(payload(e)), e.source === 'builtin' ? 'Saved. Your copy now replaces the built-in version.' : 'Resource added')
    if (ok) {
      setEditor(null)
      load()
    }
  }

  // Writes a change; a built-in without a saved copy gets one first.
  const patch = async (r, change, msg) => {
    const ok = r.id ? await attempt(api.from('learn_resources').update(change).eq('id', r.id), msg) : await attempt(api.from('learn_resources').insert({ ...payload({ ...blank, ...r, tags: r.tags || [], read_minutes: r.read_minutes || '', external_url: '', file_url: '', file_name: '' }), ...change }), msg)
    if (ok) load()
  }

  const reset = async (r) => {
    if (!confirm(`Put back the original "${r.original.title}"? Your edits to it are removed.`)) return
    if (await attempt(api.from('learn_resources').delete().eq('id', r.id), 'Original restored')) load()
  }
  const remove = async (r) => {
    if (!confirm(`Delete "${r.title}"? This cannot be undone.`)) return
    if (await attempt(api.from('learn_resources').delete().eq('id', r.id), 'Deleted')) load()
  }
  const duplicate = (r) => {
    let slug = `${r.slug}-copy`
    for (let n = 2; items.some((x) => x.slug === slug); n++) slug = `${r.slug}-copy-${n}`
    setPreview(false)
    setEditor({ ...blank, ...r, id: null, source: 'custom', slug, title: `${r.title} (copy)`, published: false, featured: false, tags: r.tags || [], external_url: r.external_url || '', file_url: r.file_url || '', file_name: r.file_name || '', isNew: true })
  }

  const upload = async (file) => {
    if (!file) return
    if (file.size > 25 * 1024 * 1024) return notify('Files must be 25 MB or smaller.', 'bad')
    setUploading(true)
    try {
      const form = new FormData()
      form.append('file', file)
      const res = await uploadFile('resource-upload', form)
      setEditor((x) => ({ ...x, file_url: res.url, file_name: res.file_name || file.name }))
      notify('File uploaded. Save to publish it.')
    } catch (err) {
      notify(err.message, 'bad')
    } finally {
      setUploading(false)
    }
  }

  const csv = [
    { label: 'Title', get: (r) => r.title },
    { label: 'Address', get: (r) => `/learn/${r.slug}/` },
    { label: 'Type', get: (r) => catLabel(r.category) },
    { label: 'Level', get: (r) => levelLabel(r.level) },
    { label: 'Published', get: (r) => (r.published ? 'Yes' : 'No') },
    { label: 'Featured', get: (r) => (r.featured ? 'Yes' : 'No') },
    { label: 'Source', get: (r) => r.source },
    { label: 'Downloads', get: (r) => r.downloads },
  ]

  const menu = (r) => [
    { label: 'View on website', icon: 'external', href: `/learn/${r.slug}/`, external: true, hidden: !r.published },
    { label: 'Edit', icon: 'edit', onClick: () => openEdit(r), hidden: !canEdit },
    { label: r.published ? 'Hide from website' : 'Publish', icon: r.published ? 'eye-off' : 'eye', onClick: () => patch(r, { published: !r.published }, r.published ? 'Hidden' : 'Published'), hidden: !canEdit },
    { label: r.featured ? 'Remove from featured' : 'Feature on the hub', icon: 'spark', onClick: () => patch(r, { featured: !r.featured }, 'Updated'), hidden: !canEdit },
    { label: 'Duplicate', icon: 'copy', onClick: () => duplicate(r), hidden: !canEdit },
    { label: 'Download as file', icon: 'download', href: `/api/learn/download/${r.slug}/`, hidden: !r.published },
    ...(canEdit && r.source === 'edited' ? ['divider', { label: 'Reset to original', icon: 'refresh', onClick: () => reset(r) }] : []),
    ...(canEdit && r.source === 'custom' ? ['divider', { label: 'Delete', icon: 'trash', danger: true, onClick: () => remove(r) }] : []),
  ]

  const set = (k, v) => setEditor((x) => ({ ...x, [k]: v }))

  return (
    <div className="page">
      <KpiRow
        items={[
          { label: 'Published', icon: 'eye', value: published, sub: `${items.length} in the library`, onClick: () => setFilter('published'), active: filter === 'published' },
          { label: 'Hidden or drafts', icon: 'eye-off', value: items.length - published, onClick: () => setFilter('hidden'), active: filter === 'hidden' },
          { label: 'Downloads', icon: 'download', value: totalDownloads, sub: top?.downloads ? `Most: ${top.title.slice(0, 32)}${top.title.length > 32 ? '…' : ''}` : 'None yet', tone: 'good' },
          { label: 'Featured', icon: 'spark', value: items.filter((r) => r.featured).length, sub: 'Shown first on /learn', onClick: () => setFilter('featured'), active: filter === 'featured' },
        ]}
      />

      <div className="toolbar">
        <Chips
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All', count: items.length },
            { value: 'published', label: 'Published', count: published },
            { value: 'hidden', label: 'Hidden', count: items.length - published },
            { value: 'builtin', label: 'Built-in', count: items.filter((r) => r.source !== 'custom').length },
            { value: 'custom', label: 'Added by you', count: items.filter((r) => r.source === 'custom').length },
          ]}
        />
        <div className="toolbar-actions">
          <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Type">
            <option value="all">All types</option>
            {LEARN_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.plural}
              </option>
            ))}
          </select>
          <a className="btn btn-ghost btn-sm" href="/learn/" target="_blank" rel="noreferrer">
            Open Learning Hub
          </a>
          {canEdit ? (
            <button className="btn btn-primary btn-sm" type="button" onClick={openNew}>
              + New resource
            </button>
          ) : null}
        </div>
      </div>

      <ListTools q={q} setQ={setQ} shown={visible.length} total={items.length} placeholder="Search title, topic or address…" onExport={() => downloadCsv('learning-hub', csv, visible)} />

      {!visible.length ? (
        <EmptyPanel icon="file" title="Nothing in this view" text="Try another filter, or add a new resource." />
      ) : (
        <div className="portal-card table-card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Resource</th>
                  <th>Type</th>
                  <th>Level</th>
                  <th>Status</th>
                  <th className="num">Downloads</th>
                  <th>Updated</th>
                  <th className="col-actions" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.slug}>
                    <td>
                      <button type="button" className="cell-link" onClick={() => (canEdit ? openEdit(r) : window.open(`/learn/${r.slug}/`, '_blank'))}>
                        {r.title}
                      </button>
                      <div className="muted-sm">
                        /learn/{r.slug}/ · {r.source === 'custom' ? 'Added by you' : r.source === 'edited' ? 'Built-in, edited' : 'Built-in'}
                        {r.file_url ? ' · file attached' : ''}
                      </div>
                    </td>
                    <td>{catLabel(r.category)}</td>
                    <td>{levelLabel(r.level)}</td>
                    <td>
                      <Tag tone={r.published ? 'good' : 'muted'}>{r.published ? 'Published' : 'Hidden'}</Tag> {r.featured ? <Tag tone="violet">Featured</Tag> : null}
                    </td>
                    <td className="num">{r.downloads}</td>
                    <td>{r.updated_at ? timeAgo(r.updated_at) : 'Built-in'}</td>
                    <td className="col-actions">
                      <div className="row-actions">
                        {canEdit ? (
                          <button type="button" className="btn btn-ghost btn-xs" onClick={() => openEdit(r)}>
                            Edit
                          </button>
                        ) : null}
                        <RowMenu items={menu(r)} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Drawer
        open={Boolean(editor)}
        wide
        title={editor?.isNew && editor?.source !== 'builtin' ? 'New resource' : editor?.title || ''}
        subtitle={editor?.source === 'builtin' ? 'Built-in resource. Saving creates your own copy, which replaces it on the website.' : editor?.source === 'edited' ? 'Your copy of a built-in resource. Use Reset in the list to restore the original.' : 'Shown at /learn on the website once published.'}
        onClose={() => setEditor(null)}
        footer={
          <>
            <label className="check">
              <input type="checkbox" checked={Boolean(editor?.published)} onChange={(e) => set('published', e.target.checked)} /> Published
            </label>
            <div className="btn-row">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPreview((p) => !p)}>
                {preview ? 'Back to editing' : 'Preview'}
              </button>
              <button type="submit" form="learn-form" className="btn btn-primary btn-sm">
                Save
              </button>
            </div>
          </>
        }
      >
        {editor ? (
          preview ? (
            <div className="learn-preview">
              <p className="muted-sm">
                {catLabel(editor.category)} · {levelLabel(editor.level)} · {Number(editor.read_minutes) || readingMinutes(editor.body)} min read
              </p>
              <h2>{editor.title || 'Untitled'}</h2>
              {editor.summary ? <p className="learn-preview-lead">{editor.summary}</p> : null}
              <Markdown source={editor.body} />
            </div>
          ) : (
            <form id="learn-form" className="settings-fields drawer-fields" onSubmit={save}>
              <label className="span-2">
                Title *
                <input required maxLength={200} value={editor.title} onChange={(e) => setEditor((x) => ({ ...x, title: e.target.value, slug: x.isNew && x.source !== 'builtin' && (!x.slug || x.slug === slugify(x.title)) ? slugify(e.target.value) : x.slug }))} />
              </label>
              <label>
                Web address *
                <input required maxLength={120} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={editor.slug} onChange={(e) => set('slug', e.target.value.toLowerCase())} disabled={editor.source === 'builtin' || editor.source === 'edited'} />
                <small>/learn/{editor.slug || 'your-address'}/</small>
              </label>
              <label>
                Author
                <input maxLength={120} value={editor.author || ''} onChange={(e) => set('author', e.target.value)} />
              </label>
              <label>
                Type
                <select value={editor.category} onChange={(e) => set('category', e.target.value)}>
                  {LEARN_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Level
                <select value={editor.level} onChange={(e) => set('level', e.target.value)}>
                  {LEARN_LEVELS.map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="span-2">
                Summary
                <textarea rows={2} maxLength={600} value={editor.summary || ''} onChange={(e) => set('summary', e.target.value)} placeholder="One or two sentences shown on the card and at the top of the page." />
              </label>
              <label>
                Topics
                <input value={(editor.tags || []).join(', ')} onChange={(e) => set('tags', e.target.value.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 12))} placeholder="Payments, Security, DNS" />
                <small>Separate with commas.</small>
              </label>
              <label>
                Reading time (minutes)
                <input type="number" min={1} max={240} value={editor.read_minutes} onChange={(e) => set('read_minutes', e.target.value)} placeholder={`Auto: ${readingMinutes(editor.body)}`} />
              </label>
              <label className="span-2">
                Content
                <textarea className="learn-body" rows={18} maxLength={120000} value={editor.body} onChange={(e) => set('body', e.target.value)} placeholder="Write in Markdown. Use ## for section headings." />
              </label>
              <details className="span-2 learn-help">
                <summary>Formatting help</summary>
                <table>
                  <tbody>
                    {HELP.map(([code, text]) => (
                      <tr key={code}>
                        <td>
                          <code>{code}</code>
                        </td>
                        <td>{text}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>

              <p className="drawer-section span-2">Download file (optional)</p>
              <p className="muted-sm span-2">Attach a PDF, Word, PowerPoint, Excel or ZIP file. Without one, visitors download the content above as a Markdown file.</p>
              <p className="muted-sm span-2 learn-wm-note">The website watermarks the page, its printouts and the Markdown download automatically. An uploaded file is served exactly as you upload it, so add the Metlamarc logo, watermark and copyright line to the file before uploading it.</p>
              <label>
                File link
                <input type="url" pattern="https://.*" value={editor.file_url} onChange={(e) => set('file_url', e.target.value)} placeholder="https://" />
              </label>
              <label>
                File name shown
                <input maxLength={200} value={editor.file_name} onChange={(e) => set('file_name', e.target.value)} placeholder="guide.pdf" />
              </label>
              <div className="span-2 btn-row">
                <label className="btn btn-ghost btn-sm">
                  {uploading ? 'Uploading…' : 'Upload a file'}
                  <input type="file" accept={FILE_TYPES} hidden disabled={uploading} onChange={(e) => upload(e.target.files?.[0])} />
                </label>
                {editor.file_url ? (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditor((x) => ({ ...x, file_url: '', file_name: '' }))}>
                    Remove file
                  </button>
                ) : null}
              </div>
              <label className="span-2">
                Official documentation link (optional)
                <input type="url" pattern="https://.*" value={editor.external_url} onChange={(e) => set('external_url', e.target.value)} placeholder="https://developer.example.com/docs" />
              </label>
              <label className="check span-2">
                <input type="checkbox" checked={Boolean(editor.featured)} onChange={(e) => set('featured', e.target.checked)} /> Feature at the top of the Learning Hub
              </label>
            </form>
          )
        ) : null}
      </Drawer>
    </div>
  )
}

export default LearnTab
