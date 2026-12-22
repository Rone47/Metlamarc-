import { useState } from 'react'
import { SettingsRow } from '../../components/AdminUi'
import DataPanel from './DataPanel'
import { SaveBar, setPath, useSettings } from './settingsHooks'
import { BILLING_DEFAULTS, COMPANY_SOCIALS, SITE_DEFAULTS, maintenanceActive } from '@/lib/settingsSchema'
import { SOCIAL_TYPES } from '@/lib/socials'

// Company-wide settings: contact details and announcement on the website,
// invoice defaults and the payment methods printed on every invoice.
// Payment gateway API keys are never entered here; they live in server environment variables.

function SettingsTab() {
  const site = useSettings('site', SITE_DEFAULTS)
  const billing = useSettings('billing', BILLING_DEFAULTS)
  const [section, setSection] = useState('company')

  const phones = site.draft.contact?.phones || []
  const setPhone = (i, k, v) => site.setDraft((d) => setPath(d, `contact.phones`, phones.map((p, j) => (j === i ? { ...p, [k]: v } : p))))
  const methods = billing.draft.methods || BILLING_DEFAULTS.methods
  const enabledMethods = Object.entries(methods).filter(([, m]) => m.enabled).length

  const sections = [
    { id: 'company', label: 'Company & contact' },
    { id: 'website', label: 'Website' },
    { id: 'billing', label: 'Invoices' },
    { id: 'payments', label: `Payment methods${enabledMethods ? ` (${enabledMethods})` : ''}` },
    { id: 'data', label: 'Data' },
  ]
  // <input type="datetime-local"> works in local time; settings store ISO (UTC) times.
  const toLocal = (iso) => {
    if (!iso) return ''
    const d = new Date(iso)
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  }
  const fromLocal = (v) => (v ? new Date(v).toISOString() : '')
  const m = site.draft.maintenance || SITE_DEFAULTS.maintenance
  const maintenanceNow = maintenanceActive(site.saved?.maintenance)
  const err = site.error || billing.error
  const ok = site.ok || billing.ok

  return (
    <div className="settings-page">
      <div className="settings-tabs" role="tablist">
        {sections.map((s) => (
          <button key={s.id} type="button" role="tab" aria-selected={section === s.id} className={section === s.id ? 'is-active' : ''} onClick={() => setSection(s.id)}>
            {s.label}
          </button>
        ))}
      </div>

      {err ? <p className="settings-toast is-error">{err}</p> : null}
      {ok ? <p className="settings-toast is-success">{ok}</p> : null}

      {section === 'company' ? (
        <>
          <SettingsRow title="Contact details" text="Shown in the website footer, the contact page and search engine data.">
            <div className="settings-card">
              <div className="settings-fields">
                <label className="span-2">
                  Public email address
                  <input type="email" {...site.bind('contact.email')} />
                </label>
                <label className="span-2">
                  Office address
                  <input {...site.bind('contact.address')} placeholder="Building, street, city, country" maxLength={300} />
                </label>
                <label className="span-2">
                  Business hours
                  <input {...site.bind('contact.hours')} placeholder="Mon to Fri, 8:00 to 17:00 EAT" maxLength={120} />
                </label>
              </div>
              <div className="phone-table">
                <div className="phone-row phone-head">
                  <span>Label</span>
                  <span>Display</span>
                  <span>Dial number</span>
                  <span>WhatsApp</span>
                  <span />
                </div>
                {phones.map((p, i) => (
                  <div className="phone-row" key={i}>
                    <input aria-label="Label" value={p.label} onChange={(e) => setPhone(i, 'label', e.target.value)} placeholder="Kenya" />
                    <input aria-label="Display" value={p.display} onChange={(e) => setPhone(i, 'display', e.target.value)} placeholder="+254 700 000 000" />
                    <input aria-label="Dial number" value={p.tel} onChange={(e) => setPhone(i, 'tel', e.target.value)} placeholder="+254700000000" />
                    <input aria-label="WhatsApp number" value={p.whatsapp} onChange={(e) => setPhone(i, 'whatsapp', e.target.value)} placeholder="254700000000" />
                    <button type="button" className="btn-link-danger" onClick={() => site.setDraft((d) => setPath(d, 'contact.phones', phones.filter((_, j) => j !== i)))}>
                      Remove
                    </button>
                  </div>
                ))}
                {phones.length < 4 ? (
                  <button type="button" className="link-btn add-row" onClick={() => site.setDraft((d) => setPath(d, 'contact.phones', [...phones, { label: '', display: '', tel: '', whatsapp: '' }]))}>
                    + Add phone number
                  </button>
                ) : null}
              </div>
              <SaveBar dirty={site.dirty} saving={site.saving} onSave={site.save} onReset={site.reset} savedAt={site.savedAt} />
            </div>
          </SettingsRow>
          <SettingsRow title="Social media" text="Company accounts shown as icons in the website footer. Leave a field empty to hide it. Only https links are accepted.">
            <div className="settings-card">
              <div className="settings-fields">
                {COMPANY_SOCIALS.map((key) => {
                  const t = SOCIAL_TYPES.find((x) => x.key === key)
                  return (
                    <label key={key}>
                      {t?.label || key}
                      <input type="url" pattern="https://.*" placeholder={t?.placeholder || 'https://'} {...site.bind(`social.${key}`)} />
                    </label>
                  )
                })}
              </div>
              <SaveBar dirty={site.dirty} saving={site.saving} onSave={site.save} onReset={site.reset} savedAt={site.savedAt} />
            </div>
          </SettingsRow>
        </>
      ) : null}

      {section === 'website' ? (
        <>
          <SettingsRow title="Announcement bar" text="A short message across the top of every website page, for example a new service, holiday hours or planned maintenance.">
            <div className="settings-card">
              <div className="settings-fields">
                <label className="check span-2">
                  <input type="checkbox" {...site.bind('announcement.enabled', 'check')} />
                  Show the announcement bar
                </label>
                <label className="span-2">
                  Message
                  <input {...site.bind('announcement.text')} maxLength={180} placeholder="Metlamarc SOC Labs now offers 24/7 monitoring for SMEs." />
                </label>
                <label className="span-2">
                  Link (optional)
                  <input {...site.bind('announcement.link')} placeholder="/soc-labs/" />
                </label>
              </div>
              {site.draft.announcement?.enabled && site.draft.announcement?.text ? (
                <div className="announce-preview">
                  <span>Preview</span>
                  <div>{site.draft.announcement.text}</div>
                </div>
              ) : null}
              <SaveBar dirty={site.dirty} saving={site.saving} onSave={site.save} onReset={site.reset} savedAt={site.savedAt} />
            </div>
          </SettingsRow>
          <SettingsRow title="Maintenance mode" text="Take the public website offline behind a maintenance page, now or in a scheduled window. The admin and client portal stay available.">
            <div className="settings-card">
              {maintenanceNow ? <p className="form-error">The website is showing the maintenance page right now.</p> : null}
              <div className="settings-fields">
                <label className="check span-2">
                  <input type="checkbox" {...site.bind('maintenance.enabled', 'check')} />
                  Switch on maintenance mode
                </label>
                <label>
                  Start (optional)
                  <input type="datetime-local" value={toLocal(m.starts_at)} onChange={(e) => site.setDraft((d) => setPath(d, 'maintenance.starts_at', fromLocal(e.target.value)))} />
                  <small>Leave empty to start as soon as you save.</small>
                </label>
                <label>
                  End (optional)
                  <input type="datetime-local" value={toLocal(m.ends_at)} onChange={(e) => site.setDraft((d) => setPath(d, 'maintenance.ends_at', fromLocal(e.target.value)))} />
                  <small>The site comes back on its own after this time.</small>
                </label>
                <label className="span-2">
                  Message for visitors
                  <textarea rows={2} maxLength={300} {...site.bind('maintenance.message')} placeholder="We are upgrading our systems and will be back shortly." />
                </label>
              </div>
              <p className="settings-hint">Scheduled windows take effect within about five minutes of the start and end time. Client sites on your servers are switched on and off from Operations &gt; Containers.</p>
              <SaveBar dirty={site.dirty} saving={site.saving} onSave={site.save} onReset={site.reset} savedAt={site.savedAt} />
            </div>
          </SettingsRow>
          <SettingsRow title="Public status page" text="A page at /status showing the live state of checks you mark as public in Service Health.">
            <div className="settings-card">
              <div className="settings-fields">
                <label className="check span-2">
                  <input type="checkbox" {...site.bind('status_page.enabled', 'check')} />
                  Publish the status page and link it in the footer
                </label>
              </div>
              <SaveBar dirty={site.dirty} saving={site.saving} onSave={site.save} onReset={site.reset} savedAt={site.savedAt} />
            </div>
          </SettingsRow>
          <SettingsRow title="Other website content" text="Services, case studies, leadership profiles and photos each have their own page in this admin.">
            <div className="settings-card settings-links">
              <a href="?tab=services">Services and service pages →</a>
              <a href="?tab=case-studies">Case studies →</a>
              <a href="?tab=team">Leadership team →</a>
              <a href="?tab=media">Website photos →</a>
              <a href="?tab=hardware">Hardware catalog →</a>
            </div>
          </SettingsRow>
        </>
      ) : null}

      {section === 'billing' ? (
        <>
        <SettingsRow title="Company on invoices and receipts" text="Printed on every invoice, quote and payment receipt.">
          <div className="settings-card">
            <div className="settings-fields">
              <label className="span-2">
                Registered company name
                <input {...billing.bind('legal_name')} maxLength={160} />
              </label>
              <label>
                KRA PIN
                <input {...billing.bind('kra_pin')} placeholder="P000000000X" maxLength={20} />
              </label>
              <label>
                Tax name
                <input {...billing.bind('tax_label')} placeholder="VAT" maxLength={20} />
              </label>
              <label>
                Tax rate (%)
                <input type="number" min={0} max={50} step="0.01" {...billing.bind('tax_rate', 'number')} />
                <small>Amounts include tax. Set 0 if you are not registered for VAT.</small>
              </label>
              <label className="span-2">
                Note printed on receipts
                <input {...billing.bind('receipt_footer')} placeholder="Goods once sold are not returnable." maxLength={300} />
              </label>
              <label>
                Invoices signed by (name)
                <input {...billing.bind('signatory_name')} placeholder="Optional, for example the finance officer" maxLength={120} />
              </label>
              <label>
                Signatory title or department
                <input {...billing.bind('signatory_title')} placeholder="Finance Department" maxLength={120} />
                <small>The default for new invoices. It can be changed on each invoice before it is issued.</small>
              </label>
            </div>
            <p className="settings-hint">Receipts are payment receipts, not KRA fiscal receipts. When you record a payment you can add the CU invoice number from your ETR or eTIMS system and it prints on the receipt.</p>
            <SaveBar dirty={billing.dirty} saving={billing.saving} onSave={billing.save} onReset={billing.reset} savedAt={billing.savedAt} />
          </div>
        </SettingsRow>
        <SettingsRow title="Invoice defaults" text="Used when you create a new invoice. Existing invoices are not changed.">
          <div className="settings-card">
            <div className="settings-fields">
              <label>
                Default currency
                <select {...billing.bind('default_currency')}>
                  {['USD', 'KES', 'EUR', 'GBP', 'UGX', 'TZS', 'RWF', 'ZAR'].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Payment terms (days)
                <input type="number" min={0} max={120} {...billing.bind('payment_terms_days', 'number')} />
                <small>Due date = issue date + this many days.</small>
              </label>
              <label className="span-2">
                Note printed at the bottom of invoices
                <textarea rows={3} maxLength={600} {...billing.bind('invoice_footer')} placeholder="Thank you for your business. Please quote the invoice number with your payment." />
              </label>
            </div>
            <SaveBar dirty={billing.dirty} saving={billing.saving} onSave={billing.save} onReset={billing.reset} savedAt={billing.savedAt} />
          </div>
        </SettingsRow>
        </>
      ) : null}

      {section === 'data' ? <DataPanel /> : null}


      {section === 'payments' ? (
        <>
          <p className="settings-note">
            These instructions are printed on invoices and shown to clients in the portal. Online card checkout through Paymenter is not connected yet; when it is, paste the checkout link below. Gateway secret keys are never stored here.
          </p>
          <SettingsRow title="Bank transfer" text="Account details for direct bank payments.">
            <div className="settings-card">
              <div className="settings-fields">
                <label className="check span-2">
                  <input type="checkbox" {...billing.bind('methods.bank.enabled', 'check')} />
                  Accept bank transfers
                </label>
                <label>
                  Bank name
                  <input {...billing.bind('methods.bank.bank_name')} />
                </label>
                <label>
                  Branch
                  <input {...billing.bind('methods.bank.branch')} />
                </label>
                <label>
                  Account name
                  <input {...billing.bind('methods.bank.account_name')} />
                </label>
                <label>
                  Account number
                  <input {...billing.bind('methods.bank.account_number')} />
                </label>
                <label>
                  SWIFT / BIC
                  <input {...billing.bind('methods.bank.swift')} />
                </label>
                <label>
                  Account currency
                  <input maxLength={3} {...billing.bind('methods.bank.currency')} placeholder="KES" />
                </label>
              </div>
              <SaveBar dirty={billing.dirty} saving={billing.saving} onSave={billing.save} onReset={billing.reset} savedAt={billing.savedAt} />
            </div>
          </SettingsRow>
          <SettingsRow title="M-Pesa" text="Paybill or Till number for mobile money payments in Kenya.">
            <div className="settings-card">
              <div className="settings-fields">
                <label className="check span-2">
                  <input type="checkbox" {...billing.bind('methods.mpesa.enabled', 'check')} />
                  Accept M-Pesa
                </label>
                <label>
                  Paybill number
                  <input {...billing.bind('methods.mpesa.paybill')} />
                </label>
                <label>
                  Account reference
                  <input {...billing.bind('methods.mpesa.account_ref')} placeholder="Invoice number" />
                </label>
                <label>
                  Till number (Buy Goods)
                  <input {...billing.bind('methods.mpesa.till')} />
                </label>
              </div>
              <SaveBar dirty={billing.dirty} saving={billing.saving} onSave={billing.save} onReset={billing.reset} savedAt={billing.savedAt} />
            </div>
          </SettingsRow>
          <SettingsRow title="Online payments" text="Links clients can use to pay online.">
            <div className="settings-card">
              <div className="settings-fields">
                <label className="check">
                  <input type="checkbox" {...billing.bind('methods.paypal.enabled', 'check')} />
                  PayPal
                </label>
                <label>
                  PayPal.me or payment link
                  <input type="url" placeholder="https://paypal.me/…" {...billing.bind('methods.paypal.link')} />
                </label>
                <label className="check">
                  <input type="checkbox" {...billing.bind('methods.card.enabled', 'check')} />
                  Card checkout
                </label>
                <label>
                  Checkout link (Paymenter)
                  <input type="url" placeholder="https://billing.example.com/…" {...billing.bind('methods.card.checkout_url')} />
                </label>
              </div>
              <SaveBar dirty={billing.dirty} saving={billing.saving} onSave={billing.save} onReset={billing.reset} savedAt={billing.savedAt} />
            </div>
          </SettingsRow>
          <SettingsRow title="Other instructions" text="Anything else clients should know, such as cheque payee or cash policy.">
            <div className="settings-card">
              <div className="settings-fields">
                <label className="check span-2">
                  <input type="checkbox" {...billing.bind('methods.other.enabled', 'check')} />
                  Show these instructions
                </label>
                <label className="span-2">
                  Instructions
                  <textarea rows={3} maxLength={600} {...billing.bind('methods.other.text')} />
                </label>
              </div>
              <SaveBar dirty={billing.dirty} saving={billing.saving} onSave={billing.save} onReset={billing.reset} savedAt={billing.savedAt} />
            </div>
          </SettingsRow>
        </>
      ) : null}
    </div>
  )
}

export default SettingsTab
