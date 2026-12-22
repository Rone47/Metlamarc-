import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/apiClient'
import { BulkBar, Drawer, EmptyPanel, KpiRow, RowMenu, SelectBox, Tag, attempt, mailto, notify, telHref, useSelection, whatsappHref } from '../../components/AdminUi'
import { ListTools, downloadCsv, matchesQuery, stashDraft, useListSearch, useOpenNew } from '../../lib/tableTools'
import { formatDate, formatMoney } from '../../lib/billing'
import { fallbackCurrency, useBillingSettings } from '../../lib/billingSettings'
import { removeImage, uploadImage } from '../../lib/mediaUpload'
import { hardwareCategories, categoryLabel } from '@/content/hardware'

// Technology hardware: sourcing requests from clients and the website, and the
// catalog shown on the public Hardware page.

const STAGES = [
  { value: 'new', label: 'New' },
  { value: 'sourcing', label: 'Sourcing' },
  { value: 'quoted', label: 'Quoted' },
  { value: 'ordered', label: 'Ordered' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'closed', label: 'Closed' },
  { value: 'cancelled', label: 'Cancelled' },
]
const stageLabel = (v) => STAGES.find((s) => s.value === v)?.label || v
const STAGE_TONE = { new: 'pill-warn', sourcing: 'pill-muted', quoted: 'pill-muted', ordered: 'pill-muted', delivered: 'pill-good', closed: 'pill-good', cancelled: 'pill-bad' }
const AVAIL = { in_stock: 'In stock', on_order: 'On order', discontinued: 'Discontinued' }

const emptyRequest = { name: '', email: '', phone: '', company: '', client_id: '', items: '', category: '', quantity: '', budget: '', needed_by: '', delivery_location: '', status: 'new', supplier: '', supplier_cost: '', quoted_price: '', currency: 'USD', internal_notes: '' }
const emptyItem = { name: '', category: 'laptops', brand: '', model: '', description: '', image_url: '', price: '', currency: 'USD', show_price: false, availability: 'on_order', lead_time: '', published: false, sort_order: 100 }

const nullIfEmpty = (v) => (v === '' || v === undefined ? null : v)
const numOrNull = (v) => (v === '' || v === null || v === undefined ? null : Number(v))

function HardwareTab({ clients = [], onChanged, onGoToTab }) {
  useBillingSettings()
  const [view, setView] = useState('requests')
  const [requests, setRequests] = useState([])
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [stage, setStage] = useState('open')
  const [q, setQ] = useListSearch()
  const [editingReq, setEditingReq] = useState(null)
  const [editingItem, setEditingItem] = useState(null)
  const [uploading, setUploading] = useState(false)

  const load = useCallback(async () => {
    const [r, i] = await Promise.all([
      api.from('sourcing_requests').select('*').order('created_at', { ascending: false }).limit(1000),
      api.from('hardware_items').select('*').order('sort_order').order('name'),
    ])
    if (r.error || i.error) setError((r.error || i.error).message)
    setRequests(r.data || [])
    setItems(i.data || [])
    setLoading(false)
  }, [])

  useEffect(() => {
    Promise.resolve().then(load)
  }, [load])

  useOpenNew(() => setEditingReq({ ...emptyRequest }))

  const counts = useMemo(() => Object.fromEntries(STAGES.map((s) => [s.value, requests.filter((r) => r.status === s.value).length])), [requests])
  const open = requests.filter((r) => !['delivered', 'closed', 'cancelled'].includes(r.status))
  const pipelineValue = open.reduce((acc, r) => {
    if (typeof r.quoted_price === 'number') acc[r.currency || 'USD'] = (acc[r.currency || 'USD'] || 0) + r.quoted_price
    return acc
  }, {})
  const clientName = (id) => clients.find((c) => c.id === id)?.company_name || ''

  const visible = requests
    .filter((r) => (stage === 'all' ? true : stage === 'open' ? !['delivered', 'closed', 'cancelled'].includes(r.status) : r.status === stage))
    .filter((r) => matchesQuery(q, r.name, r.email, r.company, r.items, r.supplier, clientName(r.client_id)))

  const visibleItems = items.filter((i) => matchesQuery(q, i.name, i.brand, i.model, categoryLabel(i.category)))
  const sel = useSelection(visible.map((r) => r.id))
  const selectedReqs = requests.filter((r) => sel.selected.has(r.id))
  const won = requests.filter((r) => ['ordered', 'delivered', 'closed'].includes(r.status))
  const marginOf = (list) => {
    const by = {}
    for (const r of list) if (typeof r.quoted_price === 'number' && typeof r.supplier_cost === 'number') by[r.currency || 'USD'] = (by[r.currency || 'USD'] || 0) + r.quoted_price - r.supplier_cost
    const e = Object.entries(by)
    return e.length ? e.map(([c, v]) => formatMoney(v, c)).join(' · ') : 'No data'
  }
  const overdueNeeds = requests.filter((r) => r.needed_by && !['delivered', 'closed', 'cancelled'].includes(r.status) && r.needed_by < new Date().toISOString().slice(0, 10))

  const openReq = (r) => setEditingReq({ ...emptyRequest, ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v ?? ''])) })
  const openItem = (i) => setEditingItem({ ...emptyItem, ...Object.fromEntries(Object.entries(i).map(([k, v]) => [k, v ?? ''])) })

  const quoteFrom = (r) => {
    stashDraft('quote', {
      ...(r.client_id ? { targetType: 'client', client_id: r.client_id } : { targetType: 'prospect', prospect_name: r.name, prospect_company: r.company || '', prospect_email: r.email, prospect_phone: r.phone || '' }),
      currency: r.currency || 'USD',
      notes: `Hardware sourcing request${r.needed_by ? `, needed by ${formatDate(r.needed_by)}` : ''}${r.delivery_location ? `, delivery to ${r.delivery_location}` : ''}.`,
      lines: [{ category: 'Hardware', label: r.items.slice(0, 500), quantity: 1, unit_price: typeof r.quoted_price === 'number' ? r.quoted_price : 0 }],
    })
    if (r.status === 'new' || r.status === 'sourcing') setStatus(r, 'quoted')
    onGoToTab?.('quotes', { new: '1' })
  }

  const duplicateReq = (r) => {
    const { id: _id, created_at: _c, updated_at: _u, ...rest } = openReqShape(r)
    setEditingReq({ ...rest, status: 'new' })
  }
  const openReqShape = (r) => ({ ...emptyRequest, ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v ?? ''])) })

  const bulkStage = async (status) => {
    let n = 0
    for (const r of selectedReqs) if (!(await api.from('sourcing_requests').update({ status }).eq('id', r.id)).error) n++
    notify(`${n} moved to ${stageLabel(status)}`)
    sel.clear()
    load()
    onChanged?.()
  }
  const bulkDelete = async () => {
    if (!confirm(`Delete ${selectedReqs.length} requests?`)) return
    let n = 0
    for (const r of selectedReqs) if (!(await api.from('sourcing_requests').delete().eq('id', r.id)).error) n++
    notify(`${n} deleted`)
    sel.clear()
    load()
    onChanged?.()
  }

  const toggleItem = async (i, values, message) => {
    if (await attempt(api.from('hardware_items').update(values).eq('id', i.id), message)) load()
  }
  const duplicateItem = (i) => {
    const { id: _id, created_at: _c, updated_at: _u, ...rest } = { ...emptyItem, ...Object.fromEntries(Object.entries(i).map(([k, v]) => [k, v ?? ''])) }
    setEditingItem({ ...rest, name: `${i.name} (copy)`, published: false })
  }

  const reqMenu = (r) => [
    { label: 'Open', icon: 'file', onClick: () => openReq(r) },
    { label: 'Email customer', icon: 'mail', href: mailto(r.email, 'Your hardware request', `Hello ${r.name.split(' ')[0]},\n\nThank you for your hardware request.\n\n\n\nKind regards,\nMetlamarc Group`) },
    { label: 'Call', icon: 'phone', href: telHref(r.phone) || undefined, hidden: !r.phone },
    { label: 'WhatsApp', icon: 'whatsapp', href: whatsappHref(r.phone) || undefined, external: true, hidden: !whatsappHref(r.phone) },
    'divider',
    { label: 'Create quote', icon: 'tag', onClick: () => quoteFrom(r) },
    { label: 'Duplicate', icon: 'plus', onClick: () => duplicateReq(r) },
    'divider',
    ...STAGES.filter((st) => st.value !== r.status).map((st) => ({ label: `Move to ${st.label}`, icon: 'arrow-right', onClick: () => setStatus(r, st.value) })),
    'divider',
    { label: 'Delete', icon: 'trash', danger: true, onClick: () => deleteRequest(r) },
  ]

  const saveRequest = async (e) => {
    e.preventDefault()
    const f = editingReq
    const values = {
      name: f.name.trim(),
      email: f.email.trim(),
      phone: nullIfEmpty(f.phone),
      company: nullIfEmpty(f.company),
      client_id: nullIfEmpty(f.client_id),
      items: f.items.trim(),
      category: nullIfEmpty(f.category),
      quantity: numOrNull(f.quantity),
      budget: nullIfEmpty(f.budget),
      needed_by: nullIfEmpty(f.needed_by),
      delivery_location: nullIfEmpty(f.delivery_location),
      status: f.status,
      supplier: nullIfEmpty(f.supplier),
      supplier_cost: numOrNull(f.supplier_cost),
      quoted_price: numOrNull(f.quoted_price),
      currency: f.currency || 'USD',
      internal_notes: nullIfEmpty(f.internal_notes),
    }
    const res = f.id ? await api.from('sourcing_requests').update(values).eq('id', f.id) : await api.from('sourcing_requests').insert({ ...values, source: 'admin' })
    if (res.error) return setError(res.error.message)
    setEditingReq(null)
    setError(null)
    notify(f.id ? 'Request saved' : 'Request added')
    load()
    onChanged?.()
  }

  const setStatus = async (r, status) => {
    const { error: e } = await api.from('sourcing_requests').update({ status }).eq('id', r.id)
    if (e) setError(e.message)
    load()
    onChanged?.()
  }

  const deleteRequest = async (r) => {
    if (!confirm('Delete this sourcing request?')) return
    await api.from('sourcing_requests').delete().eq('id', r.id)
    setEditingReq(null)
    load()
    onChanged?.()
  }

  const saveItem = async (e) => {
    e.preventDefault()
    const f = editingItem
    const values = {
      name: f.name.trim(),
      category: f.category,
      brand: nullIfEmpty(f.brand),
      model: nullIfEmpty(f.model),
      description: nullIfEmpty(f.description),
      image_url: nullIfEmpty(f.image_url),
      price: numOrNull(f.price),
      currency: f.currency || 'USD',
      show_price: Boolean(f.show_price),
      availability: f.availability,
      lead_time: nullIfEmpty(f.lead_time),
      published: Boolean(f.published),
      sort_order: Number(f.sort_order) || 100,
    }
    const res = f.id ? await api.from('hardware_items').update(values).eq('id', f.id) : await api.from('hardware_items').insert(values)
    if (res.error) return setError(res.error.message)
    setEditingItem(null)
    setError(null)
    notify(f.id ? 'Product saved' : 'Product added')
    load()
  }

  const deleteItem = async (item) => {
    if (!confirm(`Delete ${item.name} from the catalog?`)) return
    await api.from('hardware_items').delete().eq('id', item.id)
    if (item.image_url) removeImage(item.image_url)
    setEditingItem(null)
    load()
  }

  const onImage = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const url = await uploadImage(file, 'hardware')
      setEditingItem((x) => ({ ...x, image_url: url }))
    } catch (err) {
      setError(err.message)
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  const setR = (k) => (e) => setEditingReq((x) => ({ ...x, [k]: e.target.value }))
  const setI = (k) => (e) => setEditingItem((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  const margin = editingReq && editingReq.quoted_price !== '' && editingReq.supplier_cost !== '' && editingReq.quoted_price != null && editingReq.supplier_cost != null ? Number(editingReq.quoted_price) - Number(editingReq.supplier_cost) : null

  return (
    <div>
      <div className="page-actions">
        <div className="segmented" role="tablist" aria-label="Hardware views">
          <button type="button" role="tab" aria-selected={view === 'requests'} className={view === 'requests' ? 'is-active' : ''} onClick={() => setView('requests')}>
            Sourcing requests {counts.new ? <span className="nav-badge nav-badge-warn">{counts.new}</span> : null}
          </button>
          <button type="button" role="tab" aria-selected={view === 'catalog'} className={view === 'catalog' ? 'is-active' : ''} onClick={() => setView('catalog')}>
            Catalog ({items.length})
          </button>
        </div>
        <div className="btn-row">
          <a className="btn btn-ghost btn-sm" href="/hardware/" target="_blank" rel="noreferrer">
            View public page
          </a>
          {view === 'requests' ? (
            <button className="btn btn-primary btn-sm" type="button" onClick={() => setEditingReq({ ...emptyRequest })}>
              + New request
            </button>
          ) : (
            <button className="btn btn-primary btn-sm" type="button" onClick={() => setEditingItem({ ...emptyItem })}>
              + Add product
            </button>
          )}
        </div>
      </div>

      {error ? <p className="form-error">{error}</p> : null}

      {view === 'requests' ? (
        <>
          <KpiRow
            items={[
              { label: 'New requests', icon: 'box', value: counts.new || 0, tone: counts.new ? 'warn' : undefined, sub: 'Waiting for sourcing', onClick: () => setStage('new'), active: stage === 'new' },
              { label: 'Open pipeline (quoted)', icon: 'tag', value: Object.keys(pipelineValue).length ? Object.entries(pipelineValue).map(([c, v]) => formatMoney(v, c)).join(' · ') : formatMoney(0, fallbackCurrency()), sub: `${open.length} open requests`, onClick: () => setStage('open'), active: stage === 'open' },
              { label: 'Margin on orders', icon: 'percent', value: marginOf(won), sub: `${won.length} ordered or delivered`, tone: 'good' },
              { label: 'Past needed-by date', icon: 'calendar', value: overdueNeeds.length, tone: overdueNeeds.length ? 'bad' : undefined, sub: overdueNeeds.length ? 'Update the customer' : 'All on time' },
            ]}
          />
          <div className="pipeline-bar">
            {STAGES.slice(0, 5).map((s) => (
              <button key={s.value} type="button" className={`pipeline-step ${stage === s.value ? 'is-active' : ''}`} onClick={() => setStage(stage === s.value ? 'open' : s.value)}>
                <span>{s.label}</span>
                <strong>{counts[s.value] || 0}</strong>
              </button>
            ))}
          </div>

          <ListTools
            q={q}
            setQ={setQ}
            shown={visible.length}
            total={requests.length}
            placeholder="Search name, company, items, supplier…"
            onExport={() =>
              downloadCsv('sourcing-requests', [
                { label: 'Received', get: (r) => r.created_at },
                { label: 'Name', get: (r) => r.name },
                { label: 'Company', get: (r) => r.company || clientName(r.client_id) },
                { label: 'Email', get: (r) => r.email },
                { label: 'Category', get: (r) => (r.category ? categoryLabel(r.category) : '') },
                { label: 'Items', get: (r) => r.items },
                { label: 'Quantity', get: (r) => r.quantity },
                { label: 'Needed by', get: (r) => r.needed_by },
                { label: 'Status', get: (r) => stageLabel(r.status) },
                { label: 'Supplier', get: (r) => r.supplier },
                { label: 'Supplier cost', get: (r) => r.supplier_cost },
                { label: 'Quoted price', get: (r) => r.quoted_price },
                { label: 'Currency', get: (r) => r.currency },
              ], visible)
            }
          >
            <select value={stage} onChange={(e) => setStage(e.target.value)} aria-label="Stage">
              <option value="open">Open requests</option>
              <option value="all">All requests</option>
              {STAGES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </ListTools>

          {loading ? (
            <p className="empty-state">Loading requests…</p>
          ) : !requests.length ? (
            <EmptyPanel icon="box" title="No sourcing requests yet" text="Requests from the website Hardware page appear here. You can also log requests from calls or email." />
          ) : (
            <div className="portal-card">
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="col-check">
                        <SelectBox checked={sel.allSelected} onChange={sel.toggleAll} label="Select all" />
                      </th>
                      <th>Received</th>
                      <th>Customer</th>
                      <th>Request</th>
                      <th className="num">Qty</th>
                      <th>Needed by</th>
                      <th className="num">Quoted</th>
                      <th>Stage</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((r) => (
                      <tr key={r.id} className={sel.selected.has(r.id) ? 'is-selected' : ''}>
                        <td className="col-check">
                          <SelectBox checked={sel.selected.has(r.id)} onChange={() => sel.toggle(r.id)} label={`Select request from ${r.name}`} />
                        </td>
                        <td>{formatDate(r.created_at)}</td>
                        <td>
                          <strong>{r.company || clientName(r.client_id) || r.name}</strong>
                          <div className="muted-sm">
                            {r.name} · {r.email}
                          </div>
                        </td>
                        <td className="cell-wrap">
                          {r.category ? <span className="pill pill-muted">{categoryLabel(r.category)}</span> : null} <span className="clamp-2">{r.items}</span>
                        </td>
                        <td className="num">{r.quantity ?? <span className="muted-sm">Not set</span>}</td>
                        <td>{r.needed_by ? formatDate(r.needed_by) : <span className="muted-sm">Flexible</span>}</td>
                        <td className="num">{typeof r.quoted_price === 'number' ? formatMoney(r.quoted_price, r.currency) : <span className="muted-sm">Not quoted</span>}</td>
                        <td>
                          <select className={`stage-select ${STAGE_TONE[r.status]}`} value={r.status} onChange={(e) => setStatus(r, e.target.value)} aria-label="Stage">
                            {STAGES.map((s) => (
                              <option key={s.value} value={s.value}>
                                {s.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="col-actions">
                          <div className="row-actions">
                            <button className="btn btn-ghost btn-xs" type="button" onClick={() => openReq(r)}>
                              Open
                            </button>
                            <RowMenu items={reqMenu(r)} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <ListTools q={q} setQ={setQ} shown={visibleItems.length} total={items.length} placeholder="Search products…" />
          {loading ? (
            <p className="empty-state">Loading catalog…</p>
          ) : !items.length ? (
            <EmptyPanel
              icon="cpu"
              title="Your catalog is empty"
              text="Add products you regularly supply. Only products marked as published appear on the website, and prices only when you choose to show them."
              action={
                <button className="btn btn-primary btn-sm" type="button" onClick={() => setEditingItem({ ...emptyItem })}>
                  + Add product
                </button>
              }
            />
          ) : (
            <div className="product-grid">
              {visibleItems.map((i) => (
                <article key={i.id} className={`product-card ${i.published ? '' : 'is-hidden'}`}>
                  <div className="product-img">{i.image_url ? <img src={i.image_url} alt="" /> : <span>{categoryLabel(i.category)}</span>}</div>
                  <div className="product-body">
                    <span className="muted-sm">{[i.brand, i.model].filter(Boolean).join(' · ') || categoryLabel(i.category)}</span>
                    <h4>{i.name}</h4>
                    <div className="product-meta">
                      <span>{typeof i.price === 'number' ? formatMoney(i.price, i.currency) : 'Price on request'}</span>
                      <span className="pill pill-muted">{AVAIL[i.availability]}</span>
                    </div>
                    <div className="product-foot">
                      <Tag tone={i.published ? 'good' : 'muted'}>{i.published ? (i.show_price ? 'Live with price' : 'Live') : 'Draft'}</Tag>
                      <div className="row-actions">
                        <button className="btn btn-ghost btn-xs" type="button" onClick={() => openItem(i)}>
                          Edit
                        </button>
                        <RowMenu
                          items={[
                            { label: i.published ? 'Unpublish' : 'Publish on website', icon: 'globe', onClick: () => toggleItem(i, { published: !i.published }, i.published ? 'Unpublished' : 'Published') },
                            { label: i.show_price ? 'Hide price' : 'Show price', icon: 'tag', onClick: () => toggleItem(i, { show_price: !i.show_price }, i.show_price ? 'Price hidden' : 'Price shown') },
                            ...Object.entries(AVAIL)
                              .filter(([v]) => v !== i.availability)
                              .map(([v, l]) => ({ label: `Mark ${l.toLowerCase()}`, icon: 'box', onClick: () => toggleItem(i, { availability: v }, `Marked ${l.toLowerCase()}`) })),
                            { label: 'Duplicate', icon: 'plus', onClick: () => duplicateItem(i) },
                            'divider',
                            { label: 'Delete', icon: 'trash', danger: true, onClick: () => deleteItem(i) },
                          ]}
                        />
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {view === 'requests' ? (
        <BulkBar count={sel.count} onClear={sel.clear}>
          {['sourcing', 'quoted', 'ordered', 'delivered', 'closed'].map((st) => (
            <button key={st} type="button" className="btn btn-sm btn-ghost" onClick={() => bulkStage(st)}>
              {stageLabel(st)}
            </button>
          ))}
          <button type="button" className="btn btn-sm btn-danger" onClick={bulkDelete}>
            Delete
          </button>
        </BulkBar>
      ) : null}

      <Drawer
        open={Boolean(editingReq)}
        wide
        title={editingReq?.id ? `Request from ${editingReq.company || editingReq.name}` : 'New sourcing request'}
        subtitle={editingReq?.id ? `Received ${formatDate(editingReq.created_at)} · ${editingReq.source === 'website' ? 'from the website' : 'logged by admin'}` : 'Log a request received by phone, email or in person.'}
        onClose={() => setEditingReq(null)}
        footer={
          <>
            {editingReq?.id ? (
              <button type="button" className="btn-link-danger" onClick={() => deleteRequest(editingReq)}>
                Delete
              </button>
            ) : (
              <span />
            )}
            <div className="btn-row">
              {editingReq?.id ? (
                <>
                  <a className="btn btn-ghost btn-sm" href={mailto(editingReq.email, 'Your hardware request', '')}>
                    Email customer
                  </a>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => { const r = editingReq; setEditingReq(null); quoteFrom({ ...r, quoted_price: r.quoted_price === '' ? null : Number(r.quoted_price), quantity: r.quantity }) }}>
                    Create quote
                  </button>
                </>
              ) : null}
              <button type="submit" form="req-form" className="btn btn-primary btn-sm">
                Save
              </button>
            </div>
          </>
        }
      >
        {editingReq ? (
          <form id="req-form" className="settings-fields drawer-fields" onSubmit={saveRequest}>
            <p className="drawer-section span-2">Customer</p>
            <label>
              Name *
              <input value={editingReq.name} onChange={setR('name')} required maxLength={160} />
            </label>
            <label>
              Email *
              <input type="email" value={editingReq.email} onChange={setR('email')} required maxLength={200} />
            </label>
            <label>
              Phone
              <input value={editingReq.phone} onChange={setR('phone')} maxLength={40} />
            </label>
            <label>
              Organisation
              <input value={editingReq.company} onChange={setR('company')} maxLength={200} />
            </label>
            <label className="span-2">
              Linked client account
              <select value={editingReq.client_id} onChange={setR('client_id')}>
                <option value="">Not an existing client</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company_name}
                  </option>
                ))}
              </select>
            </label>

            <p className="drawer-section span-2">Request</p>
            <label>
              Category
              <select value={editingReq.category} onChange={setR('category')}>
                <option value="">Not specified</option>
                {hardwareCategories.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Quantity
              <input type="number" min={1} value={editingReq.quantity} onChange={setR('quantity')} />
            </label>
            <label className="span-2">
              Items and specification *
              <textarea rows={4} value={editingReq.items} onChange={setR('items')} required maxLength={3000} />
            </label>
            <label>
              Budget
              <input value={editingReq.budget} onChange={setR('budget')} maxLength={120} />
            </label>
            <label>
              Needed by
              <input type="date" value={editingReq.needed_by} onChange={setR('needed_by')} />
            </label>
            <label className="span-2">
              Delivery location
              <input value={editingReq.delivery_location} onChange={setR('delivery_location')} maxLength={200} />
            </label>

            <p className="drawer-section span-2">Sourcing (internal)</p>
            <label>
              Stage
              <select value={editingReq.status} onChange={setR('status')}>
                {STAGES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Supplier
              <input value={editingReq.supplier} onChange={setR('supplier')} maxLength={200} />
            </label>
            <label>
              Currency
              <input value={editingReq.currency} onChange={setR('currency')} maxLength={3} />
            </label>
            <label>
              Supplier cost
              <input type="number" step="0.01" min={0} value={editingReq.supplier_cost} onChange={setR('supplier_cost')} />
            </label>
            <label>
              Quoted price
              <input type="number" step="0.01" min={0} value={editingReq.quoted_price} onChange={setR('quoted_price')} />
            </label>
            <div className="margin-box">
              <span>Margin</span>
              <strong className={margin !== null && margin < 0 ? 'neg' : ''}>
                {margin === null ? 'Add cost and price' : `${formatMoney(margin, editingReq.currency || 'USD')}${Number(editingReq.quoted_price) > 0 ? ` (${Math.round((margin / Number(editingReq.quoted_price)) * 100)}%)` : ''}`}
              </strong>
            </div>
            <label className="span-2">
              Internal notes
              <textarea rows={3} value={editingReq.internal_notes} onChange={setR('internal_notes')} maxLength={3000} />
            </label>
          </form>
        ) : null}
      </Drawer>

      <Drawer
        open={Boolean(editingItem)}
        title={editingItem?.id ? `Edit ${editingItem.name}` : 'Add product'}
        subtitle="Published products appear on the public Hardware page."
        onClose={() => setEditingItem(null)}
        footer={
          <>
            {editingItem?.id ? (
              <button type="button" className="btn-link-danger" onClick={() => deleteItem(editingItem)}>
                Delete
              </button>
            ) : (
              <span />
            )}
            <button type="submit" form="item-form" className="btn btn-primary btn-sm" disabled={uploading}>
              Save
            </button>
          </>
        }
      >
        {editingItem ? (
          <form id="item-form" className="settings-fields drawer-fields" onSubmit={saveItem}>
            <label className="span-2">
              Product name *
              <input value={editingItem.name} onChange={setI('name')} required maxLength={160} />
            </label>
            <label>
              Category
              <select value={editingItem.category} onChange={setI('category')}>
                {hardwareCategories.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Availability
              <select value={editingItem.availability} onChange={setI('availability')}>
                {Object.entries(AVAIL).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Brand
              <input value={editingItem.brand} onChange={setI('brand')} maxLength={80} />
            </label>
            <label>
              Model
              <input value={editingItem.model} onChange={setI('model')} maxLength={120} />
            </label>
            <label className="span-2">
              Description
              <textarea rows={3} value={editingItem.description} onChange={setI('description')} maxLength={1200} />
            </label>
            <label>
              Price
              <input type="number" step="0.01" min={0} value={editingItem.price} onChange={setI('price')} />
            </label>
            <label>
              Currency
              <input value={editingItem.currency} onChange={setI('currency')} maxLength={3} />
            </label>
            <label>
              Lead time
              <input value={editingItem.lead_time} onChange={setI('lead_time')} placeholder="5 to 7 working days" maxLength={80} />
            </label>
            <label>
              Display order
              <input type="number" value={editingItem.sort_order} onChange={setI('sort_order')} />
            </label>
            <div className="span-2 image-field">
              {editingItem.image_url ? <img src={editingItem.image_url} alt="" /> : null}
              <label className="btn btn-ghost btn-sm">
                {uploading ? 'Uploading…' : editingItem.image_url ? 'Replace photo' : 'Upload photo'}
                <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={onImage} hidden />
              </label>
              {editingItem.image_url ? (
                <button type="button" className="btn-link-danger" onClick={() => setEditingItem((x) => ({ ...x, image_url: '' }))}>
                  Remove photo
                </button>
              ) : null}
            </div>
            <label className="check span-2">
              <input type="checkbox" checked={Boolean(editingItem.show_price)} onChange={setI('show_price')} />
              Show the price on the website
            </label>
            <label className="check span-2">
              <input type="checkbox" checked={Boolean(editingItem.published)} onChange={setI('published')} />
              Publish on the website
            </label>
          </form>
        ) : null}
      </Drawer>
    </div>
  )
}

export default HardwareTab
