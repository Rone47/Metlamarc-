import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../../lib/apiClient'
import Icon from '../../components/Icon'
import { Drawer, EmptyPanel, StatusPill, statusLabel, timeAgo } from '../../components/AdminUi'
import { services as builtinServices } from '@/content/services'

// Service health, in the spirit of AWS CloudWatch and the AWS Health Dashboard:
// uptime checks for websites and ports, plus heartbeats with CPU, memory and disk
// from servers running the Metlamarc agent. All figures are real measurements.

const GROUPS = [
  { value: 'website', label: 'Company website' },
  { value: 'portal', label: 'Client portal' },
  ...builtinServices.map((s) => ({ value: s.slug, label: s.name })),
  { value: 'general', label: 'Other' },
]
const groupLabel = (v) => GROUPS.find((g) => g.value === v)?.label || v || 'Other'
const TYPES = { http: 'Website (HTTP)', tcp: 'Port (TCP)', heartbeat: 'Server agent' }
const emptyMonitor = { name: '', service: 'website', type: 'http', target: '', expected_status: 200, keyword: '', timeout_ms: 8000, heartbeat_interval_s: 300, enabled: true, public: false, public_name: '' }

async function monitorApi(action, body) {
  const res = await fetch(`/api/monitor/${action}/`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json?.error?.message || 'Request failed')
  return json
}

function Meter({ label, value }) {
  if (value === undefined || value === null) return null
  const tone = value >= 90 ? 'bad' : value >= 75 ? 'warn' : 'good'
  return (
    <div className="meter">
      <div className="meter-top">
        <span>{label}</span>
        <strong>{value}%</strong>
      </div>
      <div className="meter-track">
        <span className={`meter-fill meter-${tone}`} style={{ width: `${Math.min(value, 100)}%` }} />
      </div>
    </div>
  )
}

function CheckStrip({ series = [] }) {
  const slots = Array.from({ length: 60 }, (_, i) => series[series.length - 60 + i] || null)
  return (
    <div className="check-strip" role="img" aria-label={`Last ${series.length} checks`}>
      {slots.map((c, i) => (
        <span key={i} className={`tick tick-${c ? c.status : 'none'}`} title={c ? `${new Date(c.at).toLocaleString()} · ${statusLabel(c.status)}${c.latency_ms != null ? ` · ${c.latency_ms} ms` : ''}` : 'No check'} />
      ))}
    </div>
  )
}

const pct = (v) => (v === null || v === undefined ? 'No data' : `${v.toFixed(v === 100 ? 0 : 2)}%`)

function HealthTab({ onChanged }) {
  const [params, setParams] = useSearchParams()
  const [monitors, setMonitors] = useState([])
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState(null)
  const [auto, setAuto] = useState(true)
  const [editing, setEditing] = useState(null)
  const [tokenFor, setTokenFor] = useState(null) // { monitor, token }
  const [filter, setFilter] = useState(params.get('q') || 'all')
  const timer = useRef(null)

  const load = useCallback(async () => {
    const [{ data, error: e }, s] = await Promise.all([api.from('monitors').select('*').order('name'), monitorApi('summary').catch((err) => ({ error: err.message }))])
    if (e) setError(e.message)
    else if (s.error) setError(s.error)
    setMonitors(data || [])
    if (!s.error) setSummary(s)
    setLoading(false)
  }, [])

  const runAll = useCallback(
    async (force = false) => {
      setRunning(true)
      try {
        await monitorApi('run', { force })
        await load()
        onChanged?.()
      } catch (err) {
        setError(err.message)
      } finally {
        setRunning(false)
      }
    },
    [load, onChanged],
  )

  useEffect(() => {
    Promise.resolve().then(() => runAll(false))
  }, [runAll])

  useEffect(() => {
    if (!auto) return undefined
    timer.current = setInterval(() => runAll(false), 60000)
    return () => clearInterval(timer.current)
  }, [auto, runAll])

  // "?new=1&service=x" from the Services page opens the add form.
  useEffect(() => {
    if (params.get('new') !== '1') return
    const service = params.get('service') || 'website'
    Promise.resolve().then(() => setEditing({ ...emptyMonitor, service }))
    const next = new URLSearchParams(params)
    next.delete('new')
    next.delete('service')
    setParams(next, { replace: true })
  }, [params, setParams])

  const counts = useMemo(() => {
    const c = { up: 0, degraded: 0, down: 0, unknown: 0 }
    for (const m of monitors) if (m.enabled !== false) c[m.last_status || 'unknown']++
    return c
  }, [monitors])
  const active = monitors.filter((m) => m.enabled !== false)
  const overall = counts.down ? 'down' : counts.degraded ? 'degraded' : active.length && counts.up === active.length ? 'up' : 'unknown'
  const avgUptime = useMemo(() => {
    const vals = active.map((m) => summary?.uptime?.[m.id]?.d30).filter((v) => typeof v === 'number')
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null
  }, [active, summary])

  const shown = monitors.filter((m) => filter === 'all' || m.service === filter || (filter === 'problems' && ['down', 'degraded'].includes(m.last_status)))
  const groups = [...new Set(shown.map((m) => m.service || 'general'))]

  const save = async (e) => {
    e.preventDefault()
    const f = editing
    const values = {
      name: f.name.trim(),
      service: f.service,
      type: f.type,
      target: f.type === 'heartbeat' ? null : f.target.trim(),
      expected_status: Number(f.expected_status) || 200,
      keyword: f.keyword?.trim() || null,
      timeout_ms: Number(f.timeout_ms) || 8000,
      heartbeat_interval_s: Number(f.heartbeat_interval_s) || 300,
      enabled: Boolean(f.enabled),
      public: Boolean(f.public),
      public_name: f.public_name?.trim() || null,
    }
    const res = f.id ? await api.from('monitors').update(values).eq('id', f.id).select().single() : await api.from('monitors').insert(values).select().single()
    if (res.error) return setError(res.error.message)
    setEditing(null)
    setError(null)
    if (values.type === 'heartbeat' && !f.id && res.data) {
      issueToken(res.data)
    } else if (res.data) {
      await monitorApi('check', { id: res.data.id }).catch(() => {})
    }
    load()
    onChanged?.()
  }

  const remove = async (m) => {
    if (!confirm(`Delete the "${m.name}" check and its history?`)) return
    const { error: e } = await api.from('monitors').delete().eq('id', m.id)
    if (e) return setError(e.message)
    setEditing(null)
    load()
    onChanged?.()
  }

  const checkNow = async (m) => {
    try {
      await monitorApi('check', { id: m.id })
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  const issueToken = async (m) => {
    if (m.has_token && !confirm('Create a new agent token? The old token stops working immediately.')) return
    try {
      const { token } = await monitorApi('token', { id: m.id })
      setTokenFor({ monitor: m, token })
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  const set = (k) => (e) => setEditing((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  const origin = typeof window !== 'undefined' ? window.location.origin : ''

  return (
    <div className="health">
      <div className={`health-banner tone-${overall}`}>
        <div className="health-banner-main">
          <StatusPill status={overall} />
          <div>
            <h2>
              {overall === 'up'
                ? 'All monitored systems are operational'
                : overall === 'down'
                  ? `${counts.down} system${counts.down === 1 ? ' is' : 's are'} down`
                  : overall === 'degraded'
                    ? `${counts.degraded} system${counts.degraded === 1 ? ' is' : 's are'} degraded`
                    : monitors.length
                      ? 'Waiting for the first results'
                      : 'No health checks yet'}
            </h2>
            <p>
              {summary?.generated_at ? `Last updated ${timeAgo(summary.generated_at)}` : 'Not checked yet'} · {auto ? 'Re-checking every minute while this page is open' : 'Automatic checks paused'}
            </p>
          </div>
        </div>
        <div className="btn-row">
          <label className="toggle">
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
            <span>Auto</span>
          </label>
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => runAll(true)} disabled={running}>
            {running ? 'Checking…' : 'Run all checks'}
          </button>
          <button className="btn btn-primary btn-sm" type="button" onClick={() => setEditing({ ...emptyMonitor })}>
            + Add check
          </button>
        </div>
      </div>

      <div className="health-stats">
        {[
          ['up', 'Operational', counts.up],
          ['degraded', 'Degraded', counts.degraded],
          ['down', 'Down', counts.down],
          ['unknown', 'Not checked', counts.unknown],
        ].map(([k, label, n]) => (
          <button key={k} type="button" className={`health-stat stat-${k}`} onClick={() => setFilter(k === 'down' || k === 'degraded' ? 'problems' : 'all')}>
            <span>{label}</span>
            <strong>{n}</strong>
          </button>
        ))}
        <div className="health-stat">
          <span>Average uptime, 30 days</span>
          <strong>{pct(avgUptime)}</strong>
        </div>
      </div>

      {error ? <p className="form-error">{error}</p> : null}

      <div className="health-layout">
        <div>
          <div className="health-filter">
            <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter by service">
              <option value="all">All services</option>
              <option value="problems">Problems only</option>
              {GROUPS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>
            <span className="muted-sm">
              {shown.length} of {monitors.length} checks
            </span>
          </div>

          {loading ? (
            <p className="empty-state">Loading health checks…</p>
          ) : monitors.length === 0 ? (
            <EmptyPanel
              icon="pulse"
              title="Start monitoring your services"
              text="Add a website check for metlamarc.com, the client portal and hosted client sites, a port check for mail or SSH, and install the server agent on each server (SOC Labs, hosting nodes) to see CPU, memory and disk."
              action={
                <button className="btn btn-primary btn-sm" type="button" onClick={() => setEditing({ ...emptyMonitor })}>
                  + Add your first check
                </button>
              }
            />
          ) : (
            groups.map((g) => (
              <section key={g} className="health-group">
                <h3>{groupLabel(g)}</h3>
                <div className="monitor-grid">
                  {shown
                    .filter((m) => (m.service || 'general') === g)
                    .map((m) => {
                      const up = summary?.uptime?.[m.id]
                      const metrics = m.last_metrics
                      return (
                        <article key={m.id} className={`monitor-card is-${m.enabled === false ? 'off' : m.last_status || 'unknown'}`}>
                          <header>
                            <div className="monitor-name">
                              <h4>{m.name}</h4>
                              <span className="muted-sm">
                                {TYPES[m.type]}
                                {m.type !== 'heartbeat' ? ` · ${m.target}` : ''}
                              </span>
                            </div>
                            {m.enabled === false ? <span className="pill pill-muted">Paused</span> : <StatusPill status={m.last_status} />}
                          </header>

                          <CheckStrip series={summary?.series?.[m.id]} />

                          <dl className="monitor-figures">
                            <div>
                              <dt>24 h</dt>
                              <dd>{pct(up?.h24)}</dd>
                            </div>
                            <div>
                              <dt>7 days</dt>
                              <dd>{pct(up?.d7)}</dd>
                            </div>
                            <div>
                              <dt>30 days</dt>
                              <dd>{pct(up?.d30)}</dd>
                            </div>
                            <div>
                              <dt>{m.type === 'heartbeat' ? 'Last heartbeat' : 'Response'}</dt>
                              <dd>{m.type === 'heartbeat' ? timeAgo(m.last_heartbeat_at) : m.last_latency_ms != null ? `${m.last_latency_ms} ms` : 'No data'}</dd>
                            </div>
                          </dl>

                          {m.type === 'heartbeat' && metrics ? (
                            <div className="monitor-metrics">
                              <Meter label="CPU" value={metrics.cpu_pct} />
                              <Meter label="Memory" value={metrics.mem_pct} />
                              <Meter label="Disk" value={metrics.disk_pct} />
                              {metrics.services && Object.keys(metrics.services).length ? (
                                <div className="svc-states">
                                  {Object.entries(metrics.services).map(([name, state]) => (
                                    <span key={name} className={`pill ${state === 'active' ? 'pill-good' : 'pill-bad'}`}>
                                      {name}: {state}
                                    </span>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          ) : null}

                          {m.last_error ? <p className="monitor-error">{m.last_error}</p> : null}

                          <footer>
                            <span className="muted-sm">
                              {m.public ? 'On public status page · ' : ''}Checked {timeAgo(m.last_checked_at)}
                            </span>
                            <div className="btn-row">
                              {m.type === 'heartbeat' ? (
                                <button className="btn btn-ghost btn-sm" type="button" onClick={() => issueToken(m)}>
                                  {m.has_token ? 'New token' : 'Install agent'}
                                </button>
                              ) : (
                                <button className="btn btn-ghost btn-sm" type="button" onClick={() => checkNow(m)}>
                                  Check now
                                </button>
                              )}
                              <button className="btn btn-ghost btn-sm" type="button" onClick={() => setEditing({ ...emptyMonitor, ...m, keyword: m.keyword || '', public_name: m.public_name || '', target: m.target || '' })}>
                                Edit
                              </button>
                            </div>
                          </footer>
                        </article>
                      )
                    })}
                </div>
              </section>
            ))
          )}
        </div>

        <aside className="health-side">
          <div className="portal-card">
            <div className="card-head">
              <h3>Recent events</h3>
            </div>
            {summary?.events?.length ? (
              <ul className="event-list">
                {summary.events.slice(0, 15).map((ev) => (
                  <li key={ev.id}>
                    <span className={`event-dot dot-${ev.to}`} />
                    <div>
                      <p>
                        <strong>{ev.name}</strong> {ev.to === 'up' ? 'recovered' : ev.to === 'down' ? 'went down' : ev.to === 'degraded' ? 'is degraded' : `is ${ev.to}`}
                      </p>
                      {ev.error ? <span className="muted-sm">{ev.error}</span> : null}
                      <time className="muted-sm">{new Date(ev.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</time>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty-state">Status changes appear here.</p>
            )}
          </div>

          <div className="portal-card side-note">
            <h3>Checks around the clock</h3>
            <p>
              Checks run while an admin has this page open. To check every minute 24/7, set <code>MONITOR_CRON_SECRET</code> on the server and have a scheduler call:
            </p>
            <pre>{`POST ${origin}/api/monitor/run/\nAuthorization: Bearer <MONITOR_CRON_SECRET>`}</pre>
            <p>
              Private dashboards (Grafana, Wazuh, Prometheus) stay private. Only names and status of checks you mark public appear on <a href="/status/" target="_blank" rel="noreferrer">/status</a>.
            </p>
          </div>
        </aside>
      </div>

      <Drawer
        open={Boolean(editing)}
        title={editing?.id ? `Edit ${editing.name}` : 'Add a health check'}
        subtitle="Website and port checks run from the Metlamarc server. Server agents report in from your machines."
        onClose={() => setEditing(null)}
        footer={
          <>
            {editing?.id ? (
              <button type="button" className="btn-link-danger" onClick={() => remove(editing)}>
                Delete check
              </button>
            ) : (
              <span />
            )}
            <div className="btn-row">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button type="submit" form="monitor-form" className="btn btn-primary btn-sm">
                {editing?.id ? 'Save' : 'Add check'}
              </button>
            </div>
          </>
        }
      >
        {editing ? (
          <form id="monitor-form" className="settings-fields drawer-fields" onSubmit={save}>
            <label className="span-2">
              Name *
              <input value={editing.name} onChange={set('name')} required maxLength={120} placeholder="SOC Labs Wazuh manager" />
            </label>
            <label>
              Service
              <select value={editing.service} onChange={set('service')}>
                {GROUPS.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Check type
              <select value={editing.type} onChange={set('type')} disabled={Boolean(editing.id)}>
                {Object.entries(TYPES).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            {editing.type === 'http' ? (
              <>
                <label className="span-2">
                  Address *
                  <input value={editing.target} onChange={set('target')} required placeholder="https://metlamarc.com/" maxLength={500} />
                </label>
                <label>
                  Expected status
                  <input type="number" value={editing.expected_status} onChange={set('expected_status')} />
                  <small>200 accepts any 2xx response.</small>
                </label>
                <label>
                  Must contain text (optional)
                  <input value={editing.keyword} onChange={set('keyword')} maxLength={120} />
                </label>
              </>
            ) : null}
            {editing.type === 'tcp' ? (
              <label className="span-2">
                Host and port *
                <input value={editing.target} onChange={set('target')} required placeholder="mail.metlamarc.com:587" maxLength={200} />
              </label>
            ) : null}
            {editing.type === 'heartbeat' ? (
              <label className="span-2">
                Expected every (seconds)
                <input type="number" min={60} value={editing.heartbeat_interval_s} onChange={set('heartbeat_interval_s')} />
                <small>Marked down after two missed heartbeats. After saving you get an install command for the server.</small>
              </label>
            ) : (
              <label>
                Timeout (ms)
                <input type="number" min={1000} max={20000} value={editing.timeout_ms} onChange={set('timeout_ms')} />
              </label>
            )}
            <label className="check span-2">
              <input type="checkbox" checked={Boolean(editing.enabled)} onChange={set('enabled')} />
              Check is active
            </label>
            <label className="check span-2">
              <input type="checkbox" checked={Boolean(editing.public)} onChange={set('public')} />
              Show on the public status page (name and status only)
            </label>
            {editing.public ? (
              <label className="span-2">
                Public name
                <input value={editing.public_name} onChange={set('public_name')} placeholder="Client hosting" maxLength={120} />
                <small>Use a general name. Never reveal internal hostnames.</small>
              </label>
            ) : null}
          </form>
        ) : null}
      </Drawer>

      <Drawer open={Boolean(tokenFor)} title="Install the server agent" subtitle={tokenFor?.monitor.name} onClose={() => setTokenFor(null)} wide>
        {tokenFor ? (
          <div className="agent-setup">
            <p className="settings-toast is-success">Copy this token now. It is shown only once and stored only as a hash.</p>
            <label className="settings-fields" style={{ padding: 0 }}>
              Agent token
              <input readOnly value={tokenFor.token} onFocus={(e) => e.target.select()} />
            </label>
            <h4>1. On the server (Linux), save the agent</h4>
            <p className="muted-sm">
              The script is in this project at <code>scripts/agent/metlamarc-agent.sh</code>. Copy it to <code>/usr/local/bin/metlamarc-agent.sh</code> and make it executable.
            </p>
            <h4>2. Save the settings</h4>
            <pre>{`sudo tee /etc/metlamarc-agent.env >/dev/null <<'EOF'
MM_URL=${origin}/api/monitor/heartbeat/
MM_TOKEN=${tokenFor.token}
# Services to report (systemd unit names), e.g. SOC Labs:
MM_SERVICES="wazuh-manager nginx docker"
EOF
sudo chmod 600 /etc/metlamarc-agent.env`}</pre>
            <h4>3. Run it every minute</h4>
            <pre>{`echo '* * * * * root /usr/local/bin/metlamarc-agent.sh' | sudo tee /etc/cron.d/metlamarc-agent`}</pre>
            <p className="muted-sm">The agent sends only CPU, memory, disk, load, uptime and the state of the listed services. It never sends logs, files or credentials.</p>
          </div>
        ) : null}
      </Drawer>
    </div>
  )
}

export default HealthTab
