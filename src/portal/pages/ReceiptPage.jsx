import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { useAuth } from '../context/auth-context'
import { api } from '../lib/apiClient'
import { formatMoney } from '../lib/billing'
import { useCompanyProfile } from '../lib/companyProfile'
import { downloadPdf } from '../lib/pdf'
import { usePrintSetup } from '../lib/printPage'
import { includedTax } from '../components/LineItems'
import { BrandMark } from '../components/BrandMark'
import './document.css'

// Payment receipt in the style of a till (ETR) slip, issued once an invoice is paid.
// It is a payment receipt, not a KRA fiscal receipt: a CU invoice number is only
// shown when an admin entered one from the company's real ETR or eTIMS system.

const PAYMENT_LABELS = { bank: 'BANK TRANSFER', mpesa: 'M-PESA', paypal: 'PAYPAL', card: 'CARD', cash: 'CASH', cheque: 'CHEQUE', other: 'OTHER' }
const money = (n, c) => formatMoney(n, c).replace(/^[A-Z]{3}\s?/, '')
const stamp = (iso) => {
  const d = new Date(iso)
  const p = (n) => String(n).padStart(2, '0')
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function Row({ left, right, strong }) {
  return (
    <div className={`rc-row ${strong ? 'is-strong' : ''}`}>
      <span>{left}</span>
      <span>{right}</span>
    </div>
  )
}

function ReceiptPage() {
  const company = useCompanyProfile()
  const { invoiceId } = useParams()
  const { session, loading: authLoading, role } = useAuth()
  const isAdmin = role === 'admin'
  const [invoice, setInvoice] = useState(null)
  const [client, setClient] = useState(null)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [downloading, setDownloading] = useState(false)
  const slipRef = useRef(null)
  usePrintSetup(slipRef, 'receipt')

  useEffect(() => {
    if (!session) return
    let alive = true
    ;(async () => {
      const { data: inv } = await api.from('invoices').select('*').eq('id', invoiceId).maybeSingle()
      if (!alive) return
      if (!inv) {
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
        <p>Loading receipt…</p>
      </div>
    )
  if (!invoice || !invoice.receipt_number)
    return (
      <div className="doc-state">
        <div>
          <h2>No receipt yet</h2>
          <p>A receipt is issued when the invoice is paid.</p>
          <Link to={invoice ? `/invoices/${invoice.id}` : '/'}>Back to the invoice</Link>
        </div>
      </div>
    )

  const cancelled = invoice.status !== 'paid'
  const cur = invoice.currency || 'USD'
  const total = Number(invoice.amount) || 0
  const paid = Number(invoice.amount_paid ?? invoice.amount) || 0
  const billing = company?.billing
  const taxRate = billing?.tax_rate || 0
  const tax = includedTax(total, taxRate)
  const reference = invoice.invoice_number || invoice.id.slice(0, 8).toUpperCase()

  const onPdf = async () => {
    if (!slipRef.current || downloading) return
    setDownloading(true)
    try {
      await downloadPdf(slipRef.current, `Receipt-${invoice.receipt_number}.pdf`, { page: 'receipt' })
    } catch {
      alert('Could not create the PDF. Use Print and choose "Save as PDF" instead.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="doc-page rc-page">
      <div className="doc-toolbar rc-toolbar no-print">
        <Link to={`/invoices/${invoice.id}`}>← Invoice {reference}</Link>
        <div className="doc-toolbar-actions">
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => window.print()}>
            Print
          </button>
          <button className="btn btn-primary btn-sm" type="button" onClick={onPdf} disabled={downloading}>
            {downloading ? 'Preparing…' : 'Download PDF'}
          </button>
          {isAdmin ? (
            <Link className="btn btn-ghost btn-sm" to="/admin?tab=invoices">
              Invoices
            </Link>
          ) : null}
        </div>
      </div>

      <div className="rc-slip" ref={slipRef}>
        {cancelled ? <div className="rc-cancelled">CANCELLED</div> : null}
        <div className="rc-center">
          <span className="rc-logo"><BrandMark size={24} /></span>
          <strong className="rc-company">{(company?.legalName || '').toUpperCase()}</strong>
          <span>{company?.tradingName}</span>
          {company?.address ? <span>{company.address}</span> : null}
          {company?.phone ? <span>TEL: {company.phone}</span> : null}
          {company?.email ? <span>{company.email}</span> : null}
          {company?.kraPin ? <span>PIN: {company.kraPin}</span> : null}
        </div>

        <div className="rc-rule" />
        <div className="rc-center rc-title">PAYMENT RECEIPT</div>
        <div className="rc-rule" />

        <Row left="RECEIPT NO" right={invoice.receipt_number} />
        <Row left="DATE" right={stamp(invoice.paid_at || invoice.created_at)} />
        <Row left="INVOICE NO" right={reference} />
        <Row left="CUSTOMER" right={(client?.company_name || 'Client').toUpperCase()} />
        {client?.contact_phone ? <Row left="CUST. TEL" right={client.contact_phone} /> : null}

        <div className="rc-rule" />
        {items.map((it) => (
          <div key={it.id} className="rc-item">
            <span className="rc-item-name">{(it.label || it.category).toUpperCase()}</span>
            <Row left={`${it.quantity ?? 1} x ${money(it.unit_price ?? it.amount, cur)}`} right={money(it.amount, cur)} />
          </div>
        ))}
        <div className="rc-rule" />

        <Row left="TOTAL" right={`${cur} ${money(total, cur)}`} strong />
        {taxRate > 0 ? (
          <>
            <Row left={`TAXABLE AMT`} right={money(total - tax, cur)} />
            <Row left={`${(billing.tax_label || 'VAT').toUpperCase()} ${taxRate}%`} right={money(tax, cur)} />
          </>
        ) : null}
        <div className="rc-rule rc-rule-light" />
        <Row left={`PAID ${PAYMENT_LABELS[invoice.payment_method] || ''}`.trim()} right={money(paid, cur)} />
        {invoice.payment_reference ? <Row left="REF" right={invoice.payment_reference} /> : null}
        <Row left="BALANCE" right={money(Math.max(0, total - paid), cur)} />
        <div className="rc-rule" />

        {invoice.etr_cu_number ? (
          <div className="rc-center rc-small">
            <span>CU INVOICE NO</span>
            <strong>{invoice.etr_cu_number}</strong>
          </div>
        ) : (
          <div className="rc-center rc-small">This is a payment receipt, not a KRA tax invoice.</div>
        )}

        <div className="rc-barcode" aria-hidden="true">
          {invoice.receipt_number}
        </div>

        <div className="rc-center rc-small">
          {billing?.receipt_footer ? <span>{billing.receipt_footer}</span> : null}
          <span>THANK YOU FOR YOUR BUSINESS</span>
          <span>Issued {stamp(invoice.paid_at || invoice.created_at)}</span>
        </div>
      </div>
    </div>
  )
}

export default ReceiptPage
