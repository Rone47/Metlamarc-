import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { useAuth } from '../context/auth-context'
import { api } from '../lib/apiClient'
import { BILLING_TYPE_LABELS, daysPastDue, formatDate, formatMoney, isInvoiceOverdue } from '../lib/billing'
import { useCompanyProfile } from '../lib/companyProfile'
import { downloadPdf } from '../lib/pdf'
import { usePrintSetup } from '../lib/printPage'
import { includedTax } from '../components/LineItems'
import { BrandLogo } from '../components/BrandMark'
import './document.css'

const PAYMENT_LABELS = { bank: 'Bank transfer', mpesa: 'M-Pesa', paypal: 'PayPal', card: 'Card', cash: 'Cash', cheque: 'Cheque', other: 'Other' }

function PaymentMethods({ billing, reference }) {
  if (!billing) return null
  const m = billing.methods
  const cards = []
  if (m.bank.enabled && m.bank.account_number)
    cards.push({
      key: 'bank',
      title: `Bank transfer${m.bank.currency ? ` (${m.bank.currency})` : ''}`,
      rows: [
        ['Bank', m.bank.bank_name],
        ['Branch', m.bank.branch],
        ['Account name', m.bank.account_name],
        ['Account no.', m.bank.account_number],
        ['SWIFT', m.bank.swift],
      ],
    })
  if (m.mpesa.enabled && (m.mpesa.paybill || m.mpesa.till))
    cards.push({
      key: 'mpesa',
      title: 'M-Pesa',
      rows: [
        ['Paybill', m.mpesa.paybill],
        ['Account', m.mpesa.paybill ? m.mpesa.account_ref || reference : ''],
        ['Till (Buy Goods)', m.mpesa.till],
      ],
    })
  if (m.paypal.enabled && m.paypal.link) cards.push({ key: 'paypal', title: 'PayPal', link: m.paypal.link })
  if (m.card.enabled && m.card.checkout_url) cards.push({ key: 'card', title: 'Card payment', link: m.card.checkout_url })
  if (m.other.enabled && m.other.text) cards.push({ key: 'other', title: 'Other', text: m.other.text })
  if (!cards.length) return null
  return (
    <section className="doc-pay">
      <h3>
        How to pay <span>Please quote reference {reference}</span>
      </h3>
      <div className="doc-pay-grid">
        {cards.map((c) => (
          <div key={c.key} className="doc-pay-card">
            <strong>{c.title}</strong>
            {c.rows ? (
              <dl>
                {c.rows
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
              </dl>
            ) : null}
            {c.link ? <a href={c.link}>{c.link.replace(/^https:\/\//, '')}</a> : null}
            {c.text ? <p>{c.text}</p> : null}
          </div>
        ))}
      </div>
    </section>
  )
}

function InvoicePrintPage() {
  const company = useCompanyProfile()
  const { invoiceId } = useParams()
  const { session, loading: authLoading, role } = useAuth()
  const isAdmin = role === 'admin'
  const [invoice, setInvoice] = useState(null)
  const [client, setClient] = useState(null)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const sheetRef = useRef(null)
  usePrintSetup(sheetRef, 'a4')

  useEffect(() => {
    if (!session) return
    let alive = true
    ;(async () => {
      const { data: inv, error } = await api.from('invoices').select('*').eq('id', invoiceId).single()
      if (!alive) return
      if (error || !inv) {
        setNotFound(true)
        setLoading(false)
        return
      }
      const [{ data: c }, { data: rows }] = await Promise.all([api.from('clients').select('*').eq('id', inv.client_id).maybeSingle(), api.from('invoice_items').select('*').eq('invoice_id', invoiceId).order('position')])
      if (!alive) return
      setInvoice(inv)
      setClient(c || null)
      setItems(rows || [])
      setLoading(false)
    })()
    return () => {
      alive = false
    }
  }, [invoiceId, session])

  if (!authLoading && !session) return <Navigate to="/login" replace />
  if (authLoading || loading)
    return (
      <div className="doc-state">
        <p>Loading invoice…</p>
      </div>
    )
  if (notFound || !invoice)
    return (
      <div className="doc-state">
        <div>
          <h2>Invoice not found</h2>
          <p>It may have been deleted, or you don't have access to it.</p>
          <a href="/">Back to the website</a>
        </div>
      </div>
    )

  const billing = company?.billing
  const reference = invoice.invoice_number || invoice.id.slice(0, 8).toUpperCase()
  const paid = invoice.status === 'paid'
  const isVoid = invoice.status === 'void'
  const overdue = isInvoiceOverdue(invoice)
  const late = daysPastDue(invoice.due_date)
  const amountPaid = paid ? Number(invoice.amount_paid ?? invoice.amount) : 0
  const balance = paid ? Math.max(0, Number(invoice.amount) - amountPaid) : isVoid ? 0 : Number(invoice.amount)
  const taxRate = billing?.tax_rate || 0
  const tax = includedTax(Number(invoice.amount) || 0, taxRate)
  const signer = {
    name: invoice.signed_by_name || billing?.signatory_name || '',
    title: invoice.signed_by_title || billing?.signatory_title || 'Finance Department',
  }
  const stamp = isVoid
    ? { tone: 'void', text: 'Void', sub: invoice.void_reason || '' }
    : paid
      ? { tone: 'paid', text: 'Paid', sub: formatDate(invoice.paid_at) }
      : late > 0
        ? { tone: 'overdue', text: 'Overdue', sub: `${late} day${late === 1 ? '' : 's'} past due` }
        : { tone: 'due', text: 'Unpaid', sub: `Due ${formatDate(invoice.due_date)}` }
  const statusText = isVoid ? 'Void' : paid ? 'Paid' : overdue ? 'Overdue' : late > 0 ? 'Past due' : 'Due'

  const onPdf = async () => {
    if (!sheetRef.current || downloading) return
    setDownloading(true)
    try {
      await downloadPdf(sheetRef.current, `Invoice-${reference}.pdf`, { page: 'a4' })
    } catch {
      alert('Could not create the PDF. Use Print and choose "Save as PDF" instead.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="doc-page">
      <div className="doc-toolbar no-print">
        <Link to={isAdmin ? '/admin?tab=invoices' : '/client'}>← Back to {isAdmin ? 'invoices' : 'your portal'}</Link>
        <div className="doc-toolbar-actions">
          {paid ? (
            <Link className="btn btn-ghost btn-sm" to={`/receipts/${invoice.id}`}>
              View receipt
            </Link>
          ) : null}
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => window.print()}>
            Print
          </button>
          <button className="btn btn-primary btn-sm" type="button" onClick={onPdf} disabled={downloading}>
            {downloading ? 'Preparing…' : 'Download PDF'}
          </button>
        </div>
      </div>

      <article className={`doc-sheet ${isVoid ? 'is-void' : ''}`} ref={sheetRef}>
        <header className="doc-head">
          <div className="doc-brand">
            <BrandLogo tone="dark" />
            <p>{company?.tagline}</p>
          </div>
          <div className="doc-title">
            <h1>Invoice</h1>
            <span className={`doc-status doc-status-${isVoid ? 'void' : paid ? 'paid' : overdue ? 'overdue' : 'due'}`}>{statusText}</span>
          </div>
        </header>

        <section className="doc-meta">
          <div>
            <span>Invoice no.</span>
            <strong>{reference}</strong>
          </div>
          <div>
            <span>Issue date</span>
            <strong>{formatDate(invoice.issue_date)}</strong>
          </div>
          <div>
            <span>Due date</span>
            <strong>{formatDate(invoice.due_date)}</strong>
          </div>
          <div className="doc-meta-amount">
            <span>{paid ? 'Amount paid' : 'Amount due'}</span>
            <strong>{formatMoney(paid ? amountPaid : balance, invoice.currency)}</strong>
          </div>
        </section>

        <section className="doc-parties">
          <div>
            <h4>Billed to</h4>
            <strong>{client?.company_name || 'Client'}</strong>
            {client?.contact_name ? <p>{client.contact_name}</p> : null}
            {client?.contact_email ? <p>{client.contact_email}</p> : null}
            {client?.contact_phone ? <p>{client.contact_phone}</p> : null}
          </div>
          <div>
            <h4>From</h4>
            <strong>{company?.legalName}</strong>
            <p>Trading as {company?.tradingName}</p>
            {company?.address ? <p>{company.address}</p> : null}
            <p>
              {[company?.email, company?.phone].filter(Boolean).join(' · ')}
            </p>
            {company?.kraPin ? <p>KRA PIN: {company.kraPin}</p> : null}
          </div>
          <div>
            <h4>Details</h4>
            <p>{BILLING_TYPE_LABELS[invoice.billing_type] || 'One-Time'}</p>
            <p>Currency: {invoice.currency}</p>
            {paid && invoice.receipt_number ? <p>Receipt: {invoice.receipt_number}</p> : null}
            {isVoid && invoice.void_reason ? <p>Void: {invoice.void_reason}</p> : null}
          </div>
        </section>

        <table className="doc-items">
          <thead>
            <tr>
              <th>Item</th>
              <th className="num">Qty</th>
              <th className="num">Unit price</th>
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={4}>No line items on file for this invoice.</td>
              </tr>
            ) : (
              items.map((it) => (
                <tr key={it.id}>
                  <td>
                    <strong>{it.category}</strong>
                    {it.label ? <span>{it.label}</span> : null}
                  </td>
                  <td className="num">{it.quantity ?? 1}</td>
                  <td className="num">{formatMoney(it.unit_price ?? it.amount, invoice.currency)}</td>
                  <td className="num">{formatMoney(it.amount, invoice.currency)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        <div className="doc-summary">
          <div className="doc-notes">
            {invoice.description ? (
              <>
                <h4>Notes</h4>
                <p>{invoice.description}</p>
              </>
            ) : null}
          </div>
          <dl className="doc-totals">
            <div>
              <dt>Subtotal</dt>
              <dd>{formatMoney(invoice.amount, invoice.currency)}</dd>
            </div>
            {taxRate > 0 ? (
              <div>
                <dt>
                  {billing.tax_label} {taxRate}% (included)
                </dt>
                <dd>{formatMoney(tax, invoice.currency)}</dd>
              </div>
            ) : null}
            <div className="doc-total">
              <dt>Total</dt>
              <dd>{formatMoney(invoice.amount, invoice.currency)}</dd>
            </div>
            {paid ? (
              <div>
                <dt>
                  Paid {formatDate(invoice.paid_at)}
                  {invoice.payment_method ? ` · ${PAYMENT_LABELS[invoice.payment_method]}` : ''}
                </dt>
                <dd>-{formatMoney(amountPaid, invoice.currency)}</dd>
              </div>
            ) : null}
            <div className="doc-balance">
              <dt>Balance due</dt>
              <dd>{formatMoney(balance, invoice.currency)}</dd>
            </div>
          </dl>
        </div>

        {!paid && !isVoid ? <PaymentMethods billing={billing} reference={reference} /> : null}

        <footer className="doc-foot">
          <div className="doc-sign">
            <span className={`doc-stamp is-${stamp.tone}`} aria-label={`Status: ${stamp.text}`}>
              <b>{stamp.text}</b>
              {stamp.sub ? <small>{stamp.sub}</small> : null}
            </span>
            {signer.name ? <span className="doc-sign-script">{signer.name}</span> : <span className="doc-sign-space" />}
            <span className="doc-sign-line" />
            <strong>{signer.name || signer.title}</strong>
            <span>{signer.name ? signer.title : 'Authorised signatory'}</span>
          </div>
          <div className="doc-foot-text">
            {billing?.invoice_footer ? <p>{billing.invoice_footer}</p> : null}
            <p>
              {company?.legalName} · {company?.email} · Thank you for your business.
            </p>
          </div>
        </footer>
      </article>
    </div>
  )
}

export default InvoicePrintPage
