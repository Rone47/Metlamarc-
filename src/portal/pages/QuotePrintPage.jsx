import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { useAuth } from '../context/auth-context'
import { api } from '../lib/apiClient'
import { formatDate, formatDateTime, formatMoney } from '../lib/billing'
import { COMPANY, SIGNATORIES } from '../lib/company'
import { QUOTE_STATUS_LABELS, computeQuoteTotals, isQuoteExpired, quoteBreakdown } from '../lib/pricing'
import { usePrintSetup } from '../lib/printPage'
import './invoice-print.css'

function QuotePrintPage() {
  const { quoteId } = useParams()
  const { session, loading: authLoading } = useAuth()
  const [quote, setQuote] = useState(null)
  const [client, setClient] = useState(null)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const sheetRef = useRef(null)
  usePrintSetup(sheetRef, 'a4')

  useEffect(() => {
    if (!session) return
    let isMounted = true

    async function load() {
      const { data: quoteData, error: quoteError } = await api
        .from('quotes')
        .select('*')
        .eq('id', quoteId)
        .single()

      if (!isMounted) return

      if (quoteError || !quoteData) {
        setNotFound(true)
        setLoading(false)
        return
      }

      const [{ data: clientData }, { data: itemsData }] = await Promise.all([
        quoteData.client_id
          ? api.from('clients').select('*').eq('id', quoteData.client_id).single()
          : Promise.resolve({ data: null }),
        api.from('quote_items').select('*').eq('quote_id', quoteId).order('position'),
      ])

      if (!isMounted) return

      setQuote(quoteData)
      setClient(clientData || null)
      setItems(itemsData || [])
      setLoading(false)
    }

    load()
    return () => {
      isMounted = false
    }
  }, [quoteId, session])

  if (!authLoading && !session) return <Navigate to="/login" replace />

  if (authLoading || loading) {
    return (
      <div className="invoice-not-found">
        <p>Loading quote…</p>
      </div>
    )
  }

  if (notFound || !quote) {
    return (
      <div className="invoice-not-found">
        <div>
          <h2>Quote not found</h2>
          <p>It may have been deleted, or you don't have access to it.</p>
          <a href="/">← Back to main site</a>
        </div>
      </div>
    )
  }

  const [ceo] = SIGNATORIES
  const generatedAt = formatDateTime(new Date())
  const totals = computeQuoteTotals(items, quote.discount_type, quote.discount_value)
  const breakdown = quoteBreakdown(items)
  const recurring = breakdown.month > 0 || breakdown.year > 0
  const main = items.filter((it) => !it.optional)
  const optional = items.filter((it) => it.optional && it.kind !== 'section')
  const deposit = Number(quote.deposit_percent) > 0 ? Math.round(totals.total * Math.min(Number(quote.deposit_percent), 100)) / 100 : 0
  const per = (it) => (it.billing === 'month' ? ' / month' : it.billing === 'year' ? ' / year' : '')
  const qty = (it) => `${it.quantity ?? 1}${it.unit && it.unit !== 'item' ? ` ${it.unit}${Number(it.quantity) === 1 ? '' : it.unit.endsWith('s') ? '' : 's'}` : ''}`
  const expired = isQuoteExpired(quote)
  const recipientName = client?.company_name || quote.prospect_company || quote.prospect_name || 'Prospective Client'
  const contactName = client?.contact_name || quote.prospect_name

  const handleDownloadPdf = async () => {
    if (!sheetRef.current || downloading) return
    setDownloading(true)
    try {
      const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf'),
      ])

      if (document.fonts?.ready) await document.fonts.ready

      const canvas = await html2canvas(sheetRef.current, {
        scale: 1.5,
        useCORS: true,
        backgroundColor: '#ffffff',
      })

      const pdf = new jsPDF({
        orientation: canvas.width > canvas.height ? 'l' : 'p',
        unit: 'px',
        format: [canvas.width, canvas.height],
        compress: true,
      })
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, canvas.width, canvas.height)
      pdf.save(`Quote-${quote.quote_number || quote.id.slice(0, 8)}.pdf`)
    } catch {
      alert("Couldn't generate the PDF. Try the Print button instead and choose \"Save as PDF\".")
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="invoice-page">
      <div className="invoice-toolbar no-print">
        <Link to="/">← Back</Link>
        <div className="btn-row">
          <button className="btn btn-ghost" type="button" onClick={() => window.print()}>
            Print
          </button>
          <button className="btn btn-primary" type="button" onClick={handleDownloadPdf} disabled={downloading}>
            {downloading ? 'Preparing PDF…' : 'Download PDF'}
          </button>
        </div>
      </div>

      <div className="invoice-sheet" ref={sheetRef}>
        <div className="invoice-letterhead">
          <div className="invoice-letterhead-brand">
            <img src="/metlamarc-wordmark.svg" alt="" />
            <strong>{COMPANY.tradingName}</strong>
            <span>{COMPANY.tagline}</span>
            <div className="invoice-letterhead-contact">
              {COMPANY.email}
              <br />
              {ceo.phone} (Kenya)
            </div>
          </div>
          <div className="invoice-letterhead-meta">
            <h1>PRICE QUOTE</h1>
            <dl>
              <div>
                <dt>No.</dt>
                <dd>{quote.quote_number || quote.id.slice(0, 8).toUpperCase()}</dd>
              </div>
              <div>
                <dt>Issued</dt>
                <dd>{formatDate(quote.issue_date)}</dd>
              </div>
              <div>
                <dt>Valid Until</dt>
                <dd>{formatDate(quote.valid_until)}</dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="invoice-parties">
          <div>
            <h4>Prepared For</h4>
            <strong>{recipientName}</strong>
            {contactName && contactName !== recipientName ? <p>{contactName}</p> : null}
            {(client?.contact_email || quote.prospect_email) ? <p>{client?.contact_email || quote.prospect_email}</p> : null}
            {(client?.contact_phone || quote.prospect_phone) ? <p>{client?.contact_phone || quote.prospect_phone}</p> : null}
          </div>
          <div>
            <h4>From</h4>
            <strong>{COMPANY.tradingName}</strong>
            <p>{COMPANY.legalName}</p>
            <p>{COMPANY.email}</p>
          </div>
        </div>

        {quote.title || quote.intro ? (
          <div className="quote-intro">
            {quote.title ? <h2>{quote.title}</h2> : null}
            {quote.intro ? <p>{quote.intro}</p> : null}
          </div>
        ) : null}

        <div className="invoice-badges">
          <span className={`badge badge-${expired ? 'overdue' : quote.status === 'accepted' ? 'paid' : quote.status === 'declined' ? 'void' : 'unpaid'}`}>
            {expired ? 'Expired' : QUOTE_STATUS_LABELS[quote.status]}
          </span>
        </div>

        <table className="invoice-items-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Qty</th>
              <th>Unit price</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {main.length === 0 ? (
              <tr>
                <td colSpan={4}>No line items on file for this quote.</td>
              </tr>
            ) : (
              main.map((item) =>
                item.kind === 'section' ? (
                  <tr key={item.id} className="quote-section-row">
                    <td colSpan={4}>{item.label}</td>
                  </tr>
                ) : (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.category}</strong>
                      {item.label ? <div>{item.label}</div> : null}
                    </td>
                    <td>{qty(item)}</td>
                    <td>
                      {formatMoney(item.unit_price ?? item.amount, quote.currency)}
                      {per(item)}
                    </td>
                    <td>
                      {formatMoney(item.amount, quote.currency)}
                      {per(item)}
                    </td>
                  </tr>
                ),
              )
            )}
          </tbody>
        </table>

        <div className="invoice-total-row" style={{ flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
          {recurring ? (
            <>
              {breakdown.once ? (
                <div style={{ display: 'flex', gap: 20 }}>
                  <span>One-off</span>
                  <strong style={{ fontSize: '1rem' }}>{formatMoney(breakdown.once, quote.currency)}</strong>
                </div>
              ) : null}
              {breakdown.month ? (
                <div style={{ display: 'flex', gap: 20 }}>
                  <span>Monthly (first month)</span>
                  <strong style={{ fontSize: '1rem' }}>{formatMoney(breakdown.month, quote.currency)}</strong>
                </div>
              ) : null}
              {breakdown.year ? (
                <div style={{ display: 'flex', gap: 20 }}>
                  <span>Yearly (first year)</span>
                  <strong style={{ fontSize: '1rem' }}>{formatMoney(breakdown.year, quote.currency)}</strong>
                </div>
              ) : null}
            </>
          ) : (
            <div style={{ display: 'flex', gap: 20 }}>
              <span>Subtotal</span>
              <strong style={{ fontSize: '1rem' }}>{formatMoney(totals.subtotal, quote.currency)}</strong>
            </div>
          )}
          {totals.discountAmount > 0 ? (
            <div style={{ display: 'flex', gap: 20 }}>
              <span>
                Discount {quote.discount_type === 'percent' ? `(${quote.discount_value}%)` : ''}
              </span>
              <strong style={{ fontSize: '1rem', color: '#b91c1c' }}>
                −{formatMoney(totals.discountAmount, quote.currency)}
              </strong>
            </div>
          ) : null}
          <div style={{ display: 'flex', gap: 20 }}>
            <span>{recurring ? 'Total for the first period' : 'Total'} ({quote.currency})</span>
            <strong>{formatMoney(totals.total, quote.currency)}</strong>
          </div>
          {recurring ? (
            <div className="quote-after">
              Then {[breakdown.month ? `${formatMoney(breakdown.month, quote.currency)} per month` : null, breakdown.year ? `${formatMoney(breakdown.year, quote.currency)} per year` : null].filter(Boolean).join(' and ')}
            </div>
          ) : null}
          {deposit ? (
            <div className="quote-after">
              Deposit to start ({Number(quote.deposit_percent)}%): <strong>{formatMoney(deposit, quote.currency)}</strong>
            </div>
          ) : null}
        </div>

        {optional.length ? (
          <div className="quote-optional">
            <h4>Optional extras (not included in the total)</h4>
            <table className="invoice-items-table">
              <tbody>
                {optional.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <strong>{item.category}</strong>
                      {item.label ? <div>{item.label}</div> : null}
                    </td>
                    <td>{qty(item)}</td>
                    <td>
                      {formatMoney(item.amount, quote.currency)}
                      {per(item)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {quote.payment_terms || quote.delivery_time ? (
          <dl className="quote-terms">
            {quote.payment_terms ? (
              <div>
                <dt>Payment terms</dt>
                <dd>{quote.payment_terms}</dd>
              </div>
            ) : null}
            {quote.delivery_time ? (
              <div>
                <dt>Delivery</dt>
                <dd>{quote.delivery_time}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}

        {quote.notes ? (
          <div className="invoice-notes">
            <strong>Terms and notes:</strong> {quote.notes}
          </div>
        ) : null}

        <div className="invoice-notes" style={{ background: 'transparent', padding: '4px 0' }}>
          This is a price quote, not an invoice. Prices are in {quote.currency} and include applicable taxes. Pricing is valid until the date shown above and may change after that date. Items supplied by third parties are subject to their availability at the time of order.
        </div>

        <div className="quote-accept">
          <h4>Acceptance</h4>
          <p>To accept this quote, sign below and return it, or reply to our email confirming acceptance.</p>
          <div className="quote-accept-grid">
            <span>Name</span>
            <span>Signature</span>
            <span>Date</span>
          </div>
        </div>

        <div className="invoice-signoff">
          <div className="invoice-signature">
            <strong className="signature-script">{ceo.name}</strong>
            <div className="signature-line">
              <div className="signature-name">{ceo.name}</div>
              <div className="signature-title">{ceo.title}</div>
              <div className="signature-contact">
                {ceo.email} · {ceo.phone}
              </div>
            </div>
          </div>

          <div className="invoice-stamp" aria-hidden="true">
            <div className="invoice-stamp-inner">
              <span className="invoice-stamp-brand">Metlamarc Group</span>
              QUOTE
              <span className="invoice-stamp-date">{formatDate(new Date())}</span>
            </div>
          </div>
        </div>

        <div className="invoice-footer">
          {COMPANY.legalName} · Generated {generatedAt} · Thank you for considering us.
        </div>
      </div>
    </div>
  )
}

export default QuotePrintPage
