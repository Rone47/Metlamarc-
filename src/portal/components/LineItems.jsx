import { INVOICE_CATEGORIES, formatMoney } from '../lib/billing'
import Icon from './Icon'

// Line items for invoices and quotes: category, description, quantity and unit price.
// The amount is quantity x unit price (the server calculates it the same way).

const round2 = (n) => Math.round(n * 100) / 100

export const newLine = (category = INVOICE_CATEGORIES[0], extra = {}) => ({ key: crypto.randomUUID(), category, label: '', quantity: '1', unit_price: '', unit: 'item', billing: 'once', optional: false, kind: 'item', ...extra })
export const newSection = (label = '') => newLine('Section', { kind: 'section', label, quantity: '', unit_price: '' })

/** Turns stored rows into editable lines. Old rows without a quantity become 1 x amount. */
export const linesFromRows = (rows) =>
  rows.length
    ? rows.map((r) => ({
        key: r.id || crypto.randomUUID(),
        category: r.category || INVOICE_CATEGORIES[0],
        label: r.label || '',
        quantity: r.kind === 'section' ? '' : String(r.quantity ?? 1),
        unit_price: r.kind === 'section' ? '' : String(r.unit_price ?? r.amount ?? ''),
        unit: r.unit || 'item',
        billing: r.billing || 'once',
        optional: Boolean(r.optional),
        kind: r.kind === 'section' ? 'section' : 'item',
      }))
    : [newLine()]

export const lineAmount = (l) => (l.kind === 'section' ? 0 : round2((Number(l.quantity) || 0) * (Number(l.unit_price) || 0)))

/** Lines ready to save, with empty rows dropped. With extended (quotes), units, billing, optional and sections are kept. */
export const linesForSave = (lines, { extended = false } = {}) =>
  lines
    .map((l, i) => {
      const base = { category: (l.category || 'Other').trim() || 'Other', label: l.label.trim() || null, quantity: Number(l.quantity) || 0, unit_price: Number(l.unit_price) || 0, amount: lineAmount(l), position: i }
      if (!extended) return base
      if (l.kind === 'section') return { category: 'Section', label: l.label.trim() || null, quantity: null, unit_price: null, amount: 0, kind: 'section', position: i }
      return { ...base, unit: (l.unit || 'item').trim().slice(0, 40) || 'item', billing: l.billing || 'once', optional: Boolean(l.optional), kind: 'item' }
    })
    .filter((l) => (l.kind === 'section' ? Boolean(l.label) : l.amount !== 0 || l.label))

/** Total of the lines that count: sections and optional extras excluded. */
export const linesTotal = (lines) => round2(lines.filter((l) => l.kind !== 'section' && !l.optional).reduce((s, l) => s + lineAmount(l), 0))

export function LineItemsEditor({ lines, setLines, currency = 'USD', loading, extended = false, units = [], onAddFromCatalogue }) {
  const update = (key, field, value) => setLines((cur) => cur.map((l) => (l.key === key ? { ...l, [field]: value } : l)))
  const remove = (key) => setLines((cur) => (cur.length > 1 ? cur.filter((l) => l.key !== key) : cur))
  const duplicate = (key) => setLines((cur) => cur.flatMap((l) => (l.key === key ? [l, { ...l, key: crypto.randomUUID() }] : [l])))
  const move = (key, dir) =>
    setLines((cur) => {
      const i = cur.findIndex((l) => l.key === key)
      const j = i + dir
      if (j < 0 || j >= cur.length) return cur
      const next = [...cur]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  if (extended) return <ExtendedLines {...{ lines, setLines, currency, loading, units, onAddFromCatalogue, update, remove, duplicate, move }} />
  return (
    <div className="lines">
      <datalist id="line-categories">
        {INVOICE_CATEGORIES.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <div className="lines-head" aria-hidden="true">
        <span>Item</span>
        <span>Description</span>
        <span className="num">Qty</span>
        <span className="num">Unit price</span>
        <span className="num">Amount</span>
        <span />
      </div>
      {loading ? <p className="muted-sm">Loading line items…</p> : null}
      {lines.map((l, i) => (
        <div className="line-row" key={l.key}>
          <input list="line-categories" value={l.category} onChange={(e) => update(l.key, 'category', e.target.value)} aria-label={`Item ${i + 1} category`} maxLength={120} />
          <input value={l.label} onChange={(e) => update(l.key, 'label', e.target.value)} placeholder="What is included" aria-label={`Item ${i + 1} description`} maxLength={500} />
          <input className="num" type="number" min="0" step="any" value={l.quantity} onChange={(e) => update(l.key, 'quantity', e.target.value)} aria-label={`Item ${i + 1} quantity`} />
          <input className="num" type="number" step="0.01" value={l.unit_price} onChange={(e) => update(l.key, 'unit_price', e.target.value)} placeholder="0.00" aria-label={`Item ${i + 1} unit price`} />
          <span className="num line-amount">{formatMoney(lineAmount(l), currency)}</span>
          <span className="line-tools">
            <button type="button" className="icon-btn" onClick={() => move(l.key, -1)} disabled={i === 0} aria-label="Move up" title="Move up">
              <span aria-hidden="true">↑</span>
            </button>
            <button type="button" className="icon-btn" onClick={() => duplicate(l.key)} aria-label="Duplicate line" title="Duplicate">
              <Icon type="plus" />
            </button>
            <button type="button" className="icon-btn" onClick={() => remove(l.key)} disabled={lines.length === 1} aria-label="Remove line" title="Remove">
              <Icon type="trash" />
            </button>
          </span>
        </div>
      ))}
      <button type="button" className="btn btn-ghost btn-sm lines-add" onClick={() => setLines((cur) => [...cur, newLine(cur[cur.length - 1]?.category)])}>
        <Icon type="plus" /> Add line
      </button>
    </div>
  )
}

const BILLING = [
  ['once', 'One-off'],
  ['month', 'Monthly'],
  ['year', 'Yearly'],
]

/** Quote lines: category, description, quantity, unit, price, billing, optional extras and section headings. */
function ExtendedLines({ lines, setLines, currency, loading, units, onAddFromCatalogue, update, remove, duplicate, move }) {
  return (
    <div className="lines lines-ext">
      <datalist id="line-categories">
        {INVOICE_CATEGORIES.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <datalist id="line-units">
        {units.map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>
      {loading ? <p className="muted-sm">Loading line items…</p> : null}
      {lines.map((l, i) =>
        l.kind === 'section' ? (
          <div className="xline xline-section" key={l.key}>
            <span className="xline-section-tag">Section</span>
            <input value={l.label} onChange={(e) => update(l.key, 'label', e.target.value)} placeholder="Section heading, e.g. Phase 1: Design" aria-label={`Section ${i + 1} heading`} maxLength={500} />
            <LineTools l={l} i={i} lines={lines} move={move} duplicate={duplicate} remove={remove} />
          </div>
        ) : (
          <div className={`xline${l.optional ? ' is-optional' : ''}`} key={l.key}>
            <div className="xline-top">
              <input className="xline-cat" list="line-categories" value={l.category} onChange={(e) => update(l.key, 'category', e.target.value)} placeholder="Item" aria-label={`Item ${i + 1}`} maxLength={120} />
              <input className="xline-desc" value={l.label} onChange={(e) => update(l.key, 'label', e.target.value)} placeholder="Description: what is included, model, scope…" aria-label={`Item ${i + 1} description`} maxLength={500} />
              <LineTools l={l} i={i} lines={lines} move={move} duplicate={duplicate} remove={remove} />
            </div>
            <div className="xline-bottom">
              <label>
                Qty
                <input className="num" type="number" min="0" step="any" value={l.quantity} onChange={(e) => update(l.key, 'quantity', e.target.value)} />
              </label>
              <label>
                Unit
                <input list="line-units" value={l.unit} onChange={(e) => update(l.key, 'unit', e.target.value)} maxLength={40} />
              </label>
              <label>
                Unit price
                <input className="num" type="number" step="0.01" value={l.unit_price} onChange={(e) => update(l.key, 'unit_price', e.target.value)} placeholder="0.00" />
              </label>
              <label>
                Billed
                <select value={l.billing} onChange={(e) => update(l.key, 'billing', e.target.value)}>
                  {BILLING.map(([v, t]) => (
                    <option key={v} value={v}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label className="xline-opt" title="Optional extras are shown on the quote but not included in the total">
                <input type="checkbox" checked={Boolean(l.optional)} onChange={(e) => update(l.key, 'optional', e.target.checked)} /> Optional
              </label>
              <span className="xline-amount">
                {formatMoney(lineAmount(l), currency)}
                {l.billing === 'month' ? <small>/month</small> : l.billing === 'year' ? <small>/year</small> : null}
              </span>
            </div>
          </div>
        ),
      )}
      <div className="lines-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLines((cur) => [...cur, newLine(cur.filter((x) => x.kind !== 'section').at(-1)?.category)])}>
          <Icon type="plus" /> Add line
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLines((cur) => [...cur, newSection()])}>
          <Icon type="plus" /> Add section heading
        </button>
        {onAddFromCatalogue ? (
          <button type="button" className="btn btn-primary btn-sm" onClick={onAddFromCatalogue}>
            <Icon type="tag" /> Add from price list
          </button>
        ) : null}
      </div>
    </div>
  )
}

function LineTools({ l, i, lines, move, duplicate, remove }) {
  return (
    <span className="line-tools">
      <button type="button" className="icon-btn" onClick={() => move(l.key, -1)} disabled={i === 0} aria-label="Move up" title="Move up">
        <span aria-hidden="true">↑</span>
      </button>
      <button type="button" className="icon-btn" onClick={() => move(l.key, 1)} disabled={i === lines.length - 1} aria-label="Move down" title="Move down">
        <span aria-hidden="true">↓</span>
      </button>
      <button type="button" className="icon-btn" onClick={() => duplicate(l.key)} aria-label="Duplicate line" title="Duplicate">
        <Icon type="plus" />
      </button>
      <button type="button" className="icon-btn" onClick={() => remove(l.key)} disabled={lines.length === 1} aria-label="Remove line" title="Remove">
        <Icon type="trash" />
      </button>
    </span>
  )
}

/** Tax contained in a tax-inclusive amount. Amounts on invoices and quotes include tax. */
export const includedTax = (amount, rate) => (rate > 0 ? round2(amount - amount / (1 + rate / 100)) : 0)

/** Totals box. With a tax rate, shows the tax included in the total. */
export function TotalsBox({ subtotal, discount = 0, currency, taxRate = 0, taxLabel = 'VAT' }) {
  const total = round2(subtotal - discount)
  const tax = includedTax(total, taxRate)
  return (
    <dl className="totals-box">
      <div>
        <dt>Subtotal</dt>
        <dd>{formatMoney(subtotal, currency)}</dd>
      </div>
      {discount > 0 ? (
        <div>
          <dt>Discount</dt>
          <dd>-{formatMoney(discount, currency)}</dd>
        </div>
      ) : null}
      {taxRate > 0 ? (
        <div>
          <dt>
            {taxLabel} {taxRate}% (included)
          </dt>
          <dd>{formatMoney(tax, currency)}</dd>
        </div>
      ) : null}
      <div className="totals-grand">
        <dt>Total</dt>
        <dd>{formatMoney(total, currency)}</dd>
      </div>
    </dl>
  )
}
