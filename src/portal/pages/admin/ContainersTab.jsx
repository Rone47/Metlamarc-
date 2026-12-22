import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/apiClient'
import { ListTools, downloadCsv, matchesQuery, useListSearch } from '../../lib/tableTools'
import { computeClientStatus } from '../../lib/billing'
import { Chips, Drawer, EmptyPanel, KpiRow, RowMenu, Tag, attempt, notify, timeAgo } from '../../components/AdminUi'

// Docker containers reported by the server agent. Start, stop and restart are
// queued here and carried out by the agent on its next heartbeat (within a minute).

const STATE_TONE = { running: 'good', exited: 'muted', created: 'muted', paused: 'warn', restarting: 'warn', dead: 'bad', removed: 'muted', unknown: 'muted' }
const CMD_TONE = { queued: 'info', sent: 'info', done: 'good', failed: 'bad', expired: 'muted', superseded: 'muted' }

async function command(id, action, reason) {
  const res = await fetch('/api/docker/command/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action, reason }) })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error?.message || 'Could not queue the command')
  return body
}

function Meter({ value }) {
  if (value === null || value === undefined) return <span className="muted-sm">n/a</span>
  return (
    <span className={`meter-inline ${value >= 90 ? 'is-high' : ''}`}>
      <span>
        <i style={{ width: `${Math.min(100, value)}%` }} />
      </span>
      {value}%
    </span>
  )
}

function ContainersTab({ clients, projects, monitors, invoices, onGoToTab }) {
  const [containers, setContainers] = useState([])
  const [commands, setCommands] = useState([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useListSearch()
  const [filter, setFilter] = useState('all')
  const [server, setServer] = useState('all')
  const [editing, setEditing] = useState(null)
  const [now, setNow] = useState(0)

  const load = useCallback(async () => {
    const [c, k] = await Promise.all([api.from('containers').select('*').order('name').limit(1000), api.from('container_commands').select('*').order('created_at', { ascending: false }).limit(40)])
    setContainers(c.data || [])
    setCommands(k.data || [])
    setNow(Date.now())
    setLoading(false)
  }, [])

  useEffect(() => {
    Promise.resolve().then(load)
    const t = setInterval(load, 15000)
    return () => clearInterval(t)
  }, [load])

  const agents = monitors.filter((m) => m.type === 'heartbeat')
  const clientById = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients])
  const label = (c) => c.label || c.name
  const pending = (c) => commands.find((k) => k.container_id === c.id && ['queued', 'sent'].includes(k.status))
  const stale = (c) => !c.last_seen_at || now - new Date(c.last_seen_at).getTime() > 5 * 60_000

  const live = containers.filter((c) => c.state !== 'removed')
  const running = live.filter((c) => c.state === 'running')
  const stopped = live.filter((c) => c.state !== 'running')
  const unhealthy = live.filter((c) => c.health === 'unhealthy' || (c.expected_state === 'running' && c.state !== 'running' && !c.auto_stopped))
  const suspended = live.filter((c) => c.auto_stopped)

  const visible = containers
    .filter((c) => server === 'all' || c.monitor_id === server)
    .filter((c) => {
      if (filter === 'running') return c.state === 'running'
      if (filter === 'stopped') return c.state !== 'running' && c.state !== 'removed'
      if (filter === 'attention') return unhealthy.includes(c)
      if (filter === 'controlled') return c.controllable
      if (filter === 'removed') return c.state === 'removed'
      return c.state !== 'removed'
    })
    .filter((c) => matchesQuery(q, c.name, c.label, c.image, c.server, clientById.get(c.client_id)?.company_name, c.ports))

  const run = async (c, action) => {
    const verb = { start: 'Start', stop: 'Stop', restart: 'Restart' }[action]
    if (action !== 'start' && !confirm(`${verb} ${label(c)} on ${c.server}?${action === 'stop' ? ' Anything it serves goes offline until it is started again.' : ''}`)) return
    try {
      await command(c.id, action, 'Manual')
      notify(`${verb} queued. The server agent carries it out within a minute.`)
      load()
    } catch (err) {
      notify(err.message, 'bad')
    }
  }

  const saveSettings = async (e) => {
    e.preventDefault()
    const v = editing
    const ok = await attempt(
      api
        .from('containers')
        .update({
          label: v.label.trim() || null,
          client_id: v.client_id || null,
          project_id: v.project_id || null,
          controllable: v.controllable,
          auto_suspend: v.controllable && v.auto_suspend,
          auto_suspend_days: Number(v.auto_suspend_days) || 0,
          auto_restart: v.controllable && v.auto_restart,
          notes: v.notes.trim() || null,
        })
        .eq('id', v.id),
      'Container settings saved',
    )
    if (ok) {
      setEditing(null)
      load()
    }
  }

  const forget = async (c) => {
    if (!confirm(`Remove ${label(c)} from the portal? The container on the server is not touched; if it still exists the agent adds it back.`)) return
    if (await attempt(api.from('containers').delete().eq('id', c.id), 'Removed from the list')) load()
  }

  const openSettings = (c) =>
    setEditing({ id: c.id, name: c.name, server: c.server, label: c.label || '', client_id: c.client_id || '', project_id: c.project_id || '', controllable: Boolean(c.controllable), auto_suspend: Boolean(c.auto_suspend), auto_suspend_days: c.auto_suspend_days ?? 7, auto_restart: Boolean(c.auto_restart), notes: c.notes || '' })

  const editingClient = editing?.client_id ? clientById.get(editing.client_id) : null
  const editingStatus = editingClient ? computeClientStatus(editingClient, invoices) : null

  return (
    <div className="page">
      <KpiRow
        items={[
          { label: 'Running', icon: 'pulse', value: running.length, tone: 'good', sub: `of ${live.length} containers`, onClick: () => setFilter('running'), active: filter === 'running' },
          { label: 'Stopped', icon: 'box', value: stopped.length, sub: suspended.length ? `${suspended.length} suspended for unpaid invoices` : 'Exited, created or paused', onClick: () => setFilter('stopped'), active: filter === 'stopped' },
          { label: 'Need attention', icon: 'alert', value: unhealthy.length, sub: 'Unhealthy or stopped unexpectedly', tone: unhealthy.length ? 'bad' : undefined, onClick: () => setFilter('attention'), active: filter === 'attention' },
          { label: 'Servers reporting', icon: 'server', value: new Set(live.map((c) => c.monitor_id)).size, sub: `${agents.length} server agent${agents.length === 1 ? '' : 's'} set up` },
        ]}
      />

      <div className="toolbar">
        <Chips
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All', count: live.length },
            { value: 'running', label: 'Running', count: running.length },
            { value: 'stopped', label: 'Stopped', count: stopped.length },
            { value: 'attention', label: 'Attention', count: unhealthy.length, tone: unhealthy.length ? 'bad' : undefined },
            { value: 'controlled', label: 'Controllable', count: live.filter((c) => c.controllable).length },
            { value: 'removed', label: 'Removed', count: containers.length - live.length },
          ]}
        />
        <div className="toolbar-actions">
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => load().then(() => notify('Refreshed'))}>
            Refresh
          </button>
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => onGoToTab?.('health')}>
            Server agents
          </button>
        </div>
      </div>

      <div className="split">
        <div className="page">
          <ListTools
            q={q}
            setQ={setQ}
            shown={visible.length}
            total={containers.length}
            placeholder="Search container, image, client, port…"
            onExport={() =>
              downloadCsv(
                'containers',
                [
                  { label: 'Container', get: (c) => c.name },
                  { label: 'Label', get: (c) => c.label },
                  { label: 'Server', get: (c) => c.server },
                  { label: 'Image', get: (c) => c.image },
                  { label: 'State', get: (c) => c.state },
                  { label: 'Status', get: (c) => c.status_text },
                  { label: 'Client', get: (c) => clientById.get(c.client_id)?.company_name },
                  { label: 'CPU %', get: (c) => c.cpu_pct },
                  { label: 'Memory %', get: (c) => c.mem_pct },
                  { label: 'Last seen', get: (c) => c.last_seen_at },
                ],
                visible,
              )
            }
          >
            <select value={server} onChange={(e) => setServer(e.target.value)} aria-label="Server">
              <option value="all">All servers</option>
              {[...new Map(containers.map((c) => [c.monitor_id, c.server])).entries()].map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </ListTools>

          {loading ? (
            <p className="empty-state">Loading containers…</p>
          ) : !containers.length ? (
            <div className="portal-card side-card">
              <h3>Connect Docker on a server</h3>
              <p className="muted-sm">Containers appear here once a server agent reports them. On each Docker host:</p>
              <ol className="muted-sm" style={{ lineHeight: 1.8 }}>
                <li>
                  Set up the server agent from{' '}
                  <button type="button" className="link-btn" onClick={() => onGoToTab?.('health', { new: '1' })}>
                    Service Health
                  </button>{' '}
                  (type: server agent).
                </li>
                <li>
                  Add these lines to <code>/etc/metlamarc-agent.env</code>:
                </li>
              </ol>
              <pre className="code-block">{`MM_DOCKER=1            # report containers
MM_DOCKER_CONTROL=1    # allow start / stop / restart from this page`}</pre>
              <p className="muted-sm">The agent only ever runs docker start, stop or restart on containers you mark as controllable here. It never removes containers, images or volumes, and the portal never connects to the Docker socket.</p>
            </div>
          ) : !visible.length ? (
            <EmptyPanel icon="box" title="No containers in this view" text="Try another filter." />
          ) : (
            <div className="portal-card table-card">
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Container</th>
                      <th>State</th>
                      <th>Client</th>
                      <th>Usage</th>
                      <th>Seen</th>
                      <th className="col-actions" aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((c) => {
                      const p = pending(c)
                      const cl = clientById.get(c.client_id)
                      return (
                        <tr key={c.id}>
                          <td>
                            <button type="button" className="cell-link" onClick={() => openSettings(c)}>
                              {label(c)}
                            </button>
                            <div className="muted-sm clamp-1">
                              {c.label ? `${c.name} · ` : ''}
                              {c.image} · {c.server}
                            </div>
                          </td>
                          <td>
                            <Tag tone={c.health === 'unhealthy' ? 'bad' : STATE_TONE[c.state] || 'muted'}>{c.health === 'unhealthy' ? 'Unhealthy' : c.state}</Tag>
                            <div className="muted-sm clamp-1">{p ? `${p.action} ${p.status === 'sent' ? 'in progress' : 'queued'}…` : c.auto_stopped ? 'Suspended: unpaid invoice' : c.status_text}</div>
                          </td>
                          <td>
                            {cl ? cl.company_name : <span className="muted-sm">Not linked</span>}
                            <div className="muted-sm">{[c.controllable ? 'Control on' : 'View only', c.auto_suspend ? 'auto suspend' : null, c.auto_restart ? 'auto restart' : null].filter(Boolean).join(' · ')}</div>
                          </td>
                          <td>
                            {c.state === 'running' ? (
                              <div className="usage-cell">
                                <span className="muted-sm">CPU</span>
                                <Meter value={c.cpu_pct} />
                                <span className="muted-sm">RAM</span>
                                <Meter value={c.mem_pct} />
                              </div>
                            ) : (
                              <span className="muted-sm">Not running</span>
                            )}
                          </td>
                          <td className={stale(c) ? 'text-bad' : ''} title={c.last_seen_at}>
                            {timeAgo(c.last_seen_at)}
                          </td>
                          <td className="col-actions">
                            <div className="row-actions">
                              {c.controllable && c.state !== 'removed' ? (
                                c.state === 'running' ? (
                                  <button className="btn btn-danger btn-xs" type="button" onClick={() => run(c, 'stop')} disabled={Boolean(p)}>
                                    Stop
                                  </button>
                                ) : (
                                  <button className="btn btn-success btn-xs" type="button" onClick={() => run(c, 'start')} disabled={Boolean(p)}>
                                    Start
                                  </button>
                                )
                              ) : null}
                              <RowMenu
                                items={[
                                  { label: 'Settings and rules', icon: 'settings', onClick: () => openSettings(c) },
                                  { label: 'Start', icon: 'check', onClick: () => run(c, 'start'), hidden: !c.controllable || c.state === 'running' || c.state === 'removed' },
                                  { label: 'Restart', icon: 'refresh', onClick: () => run(c, 'restart'), hidden: !c.controllable || c.state === 'removed' },
                                  { label: 'Stop', icon: 'close', onClick: () => run(c, 'stop'), hidden: !c.controllable || c.state !== 'running' },
                                  { label: 'Allow control', icon: 'lock', onClick: () => openSettings(c), hidden: c.controllable },
                                  'divider',
                                  { label: 'Open client', icon: 'building', onClick: () => onGoToTab?.('clients', { q: cl?.company_name }), hidden: !cl },
                                  { label: 'Remove from list', icon: 'trash', danger: true, onClick: () => forget(c) },
                                ]}
                              />
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <aside className="portal-card side-card">
          <h3>Recent commands</h3>
          {commands.length ? (
            <ul className="feed">
              {commands.slice(0, 15).map((k) => (
                <li key={k.id}>
                  <span>
                    <Tag tone={CMD_TONE[k.status] || 'muted'}>{k.status}</Tag> <strong>{k.action}</strong> {k.name}
                  </span>
                  <span className="muted-sm">
                    {[k.reason, k.requested_by, timeAgo(k.created_at)].filter(Boolean).join(' · ')}
                  </span>
                  {k.output && k.status === 'failed' ? <span className="muted-sm text-bad">{k.output}</span> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted-sm">No commands yet.</p>
          )}
        </aside>
      </div>

      <Drawer
        open={Boolean(editing)}
        title={editing ? `${editing.name}` : ''}
        subtitle={editing ? `On ${editing.server}` : ''}
        onClose={() => setEditing(null)}
        footer={
          <>
            <span />
            <button type="submit" form="container-form" className="btn btn-primary btn-sm">
              Save
            </button>
          </>
        }
      >
        {editing ? (
          <form id="container-form" className="settings-fields drawer-fields" onSubmit={saveSettings}>
            <label className="span-2">
              Display name
              <input value={editing.label} onChange={(e) => setEditing((x) => ({ ...x, label: e.target.value }))} placeholder="Client website, SOC dashboard…" maxLength={120} />
            </label>
            <label>
              Client
              <select value={editing.client_id} onChange={(e) => setEditing((x) => ({ ...x, client_id: e.target.value, project_id: '' }))}>
                <option value="">Not linked</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company_name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Project
              <select value={editing.project_id} onChange={(e) => setEditing((x) => ({ ...x, project_id: e.target.value }))} disabled={!editing.client_id}>
                <option value="">None</option>
                {projects
                  .filter((p) => p.client_id === editing.client_id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
              </select>
            </label>

            <p className="drawer-section span-2">Control</p>
            <label className="check span-2">
              <input type="checkbox" checked={editing.controllable} onChange={(e) => setEditing((x) => ({ ...x, controllable: e.target.checked }))} />
              Allow start, stop and restart from the portal
            </label>
            <label className="check span-2">
              <input type="checkbox" checked={editing.auto_restart} disabled={!editing.controllable} onChange={(e) => setEditing((x) => ({ ...x, auto_restart: e.target.checked }))} />
              Restart automatically if it stops or turns unhealthy (at most every 10 minutes)
            </label>
            <label className="check span-2">
              <input type="checkbox" checked={editing.auto_suspend} disabled={!editing.controllable || !editing.client_id} onChange={(e) => setEditing((x) => ({ ...x, auto_suspend: e.target.checked }))} />
              Switch off automatically while the client has an unpaid invoice, and back on once paid
            </label>
            {editing.auto_suspend ? (
              <label>
                Days past the due date
                <input type="number" min="0" max="365" value={editing.auto_suspend_days} onChange={(e) => setEditing((x) => ({ ...x, auto_suspend_days: e.target.value }))} />
              </label>
            ) : null}
            {editingStatus ? (
              <p className="form-note span-2">
                {editingClient.company_name} is currently <strong>{editingStatus.isSuspended ? 'suspended' : 'in good standing'}</strong>
                {editingClient.suspension_override ? ' (set manually on the Clients page, which takes priority)' : ''}.
              </p>
            ) : null}
            <label className="span-2">
              Notes
              <textarea rows={3} value={editing.notes} onChange={(e) => setEditing((x) => ({ ...x, notes: e.target.value }))} maxLength={1000} />
            </label>
          </form>
        ) : null}
      </Drawer>
    </div>
  )
}

export default ContainersTab
