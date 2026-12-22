import 'server-only'
import type { Db } from 'mongodb'
import { audit } from './audit'
import { newId, type AuthContext } from './auth'
import { HttpError, nowIso } from './http'
import { getDb } from './mongo'
import { CONTAINER_NAME } from './tables'

// ---------------------------------------------------------------------------
// Docker containers, through the server agent (scripts/agent/metlamarc-agent.sh).
//
// The portal never connects to a Docker socket. Each minute the agent reports
// its containers in the heartbeat and receives any queued commands in the
// reply. It only ever runs `docker start`, `docker stop` or `docker restart`
// on a container the admin has marked as controllable, and only when the
// server's own MM_DOCKER_CONTROL=1 is set. Nothing here removes containers,
// images or volumes.
//
// Automatic rules, evaluated on every heartbeat:
//   auto_suspend   stop a client's container while they have an unpaid invoice more than N days
//                  past due (the client's suspension override wins), and start it again once paid
//   auto_restart   start a container again if it stops unexpectedly (at most once every 10 minutes)
// ---------------------------------------------------------------------------

export type DockerAction = 'start' | 'stop' | 'restart'
const ACTIONS: DockerAction[] = ['start', 'stop', 'restart']
const COMMAND_TTL_MS = 15 * 60_000
const RESTART_COOLDOWN_MS = 10 * 60_000

type Reported = { name: string; image: string; state: string; status: string; health: string; cpu_pct: number | null; mem_pct: number | null; ports: string }
type ContainerDoc = {
  _id: string
  monitor_id: string
  name: string
  state?: string
  health?: string
  controllable?: boolean
  auto_suspend?: boolean
  auto_suspend_days?: number | null
  auto_restart?: boolean
  expected_state?: 'running' | 'stopped' | null
  client_id?: string | null
  auto_stopped?: boolean
  last_auto_action_at?: string
  label?: string
}

const clean = (v: unknown, max: number, pattern = /[^\w .:/@()+,%-]/g) => String(v ?? '').replace(pattern, '').slice(0, max)
const pct = (v: unknown) => {
  const n = Number(String(v ?? '').replace('%', ''))
  return Number.isFinite(n) ? Math.round(Math.min(Math.max(n, 0), 1000) * 10) / 10 : null
}

export function cleanContainers(input: unknown): Reported[] | null {
  if (!Array.isArray(input)) return null
  const out: Reported[] = []
  for (const raw of input.slice(0, 200)) {
    const c = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const name = String(c.name ?? '').replace(/^\//, '')
    if (!CONTAINER_NAME.test(name)) continue
    const status = clean(c.status, 120)
    const state = clean(c.state, 20, /[^a-z]/g) || 'unknown'
    const health = /\(unhealthy\)/i.test(status) ? 'unhealthy' : /\(healthy\)/i.test(status) ? 'healthy' : /health: starting/i.test(status) ? 'starting' : ''
    out.push({ name, image: clean(c.image, 200), state, status, health, cpu_pct: pct(c.cpu_pct), mem_pct: pct(c.mem_pct), ports: clean(c.ports, 300, /[^\w .:/>()+,%-]/g) })
  }
  return out
}

const containerId = (monitorId: string, name: string) => `${monitorId}:${name}`

/** Stores what the agent reported. Containers that disappeared are marked removed. */
async function storeReport(db: Db, monitorId: string, server: string, reported: Reported[]) {
  const now = nowIso()
  const coll = db.collection<{ _id: string } & Record<string, unknown>>('containers')
  for (const r of reported) {
    const _id = containerId(monitorId, r.name)
    await coll.updateOne(
      { _id },
      {
        $set: { monitor_id: monitorId, server, name: r.name, image: r.image, state: r.state, status_text: r.status, health: r.health, cpu_pct: r.cpu_pct, mem_pct: r.mem_pct, ports: r.ports, last_seen_at: now },
        $setOnInsert: { label: null, client_id: null, project_id: null, controllable: false, auto_suspend: false, auto_suspend_days: 7, auto_restart: false, expected_state: r.state === 'running' ? 'running' : null, notes: null, created_at: now },
      },
      { upsert: true },
    )
  }
  const names = reported.map((r) => r.name)
  await coll.updateMany({ monitor_id: monitorId, name: { $nin: names }, state: { $ne: 'removed' } }, { $set: { state: 'removed', status_text: 'No longer on the server', last_seen_at: now } })
}

/** Health issues for the heartbeat status: a container that should run but does not, or reports unhealthy. */
export async function containerIssues(monitorId: string): Promise<string[]> {
  const db = await getDb()
  const list = (await db.collection('containers').find({ monitor_id: monitorId, state: { $ne: 'removed' } }).toArray()) as unknown as ContainerDoc[]
  const issues: string[] = []
  for (const c of list) {
    if (c.expected_state === 'running' && c.state !== 'running' && !c.auto_stopped) issues.push(`container ${c.name} ${c.state}`)
    else if (c.health === 'unhealthy') issues.push(`container ${c.name} unhealthy`)
  }
  return issues
}

async function pendingFor(db: Db, containerIdValue: string) {
  return db.collection('container_commands').findOne({ container_id: containerIdValue, status: { $in: ['queued', 'sent'] }, created_at: { $gt: new Date(Date.now() - COMMAND_TTL_MS).toISOString() } })
}

async function queue(db: Db, c: ContainerDoc, action: DockerAction, reason: string, by: AuthContext | null) {
  // A newer request replaces one that has not been picked up yet.
  await db.collection('container_commands').updateMany({ container_id: c._id, status: 'queued' }, { $set: { status: 'superseded', finished_at: nowIso() } })
  const cmd = { _id: newId(), container_id: c._id, monitor_id: c.monitor_id, name: c.name, action, reason, status: 'queued', requested_by: by?.user.email ?? 'automation', created_at: nowIso() }
  await db.collection('container_commands').insertOne(cmd as never)
  await db.collection('containers').updateOne({ _id: c._id as never }, { $set: { expected_state: action === 'stop' ? 'stopped' : 'running', updated_at: nowIso() } })
  await audit(by, 'containers', 'UPDATE', c._id, { name: c.name, state: c.state }, { name: c.name, command: action, reason })
  return cmd
}

/** Admin request from the portal. */
export async function requestCommand(ctx: AuthContext, id: unknown, action: unknown, reason: unknown) {
  if (typeof id !== 'string' || !ACTIONS.includes(action as DockerAction)) throw new HttpError(400, 'Choose a container and an action')
  const db = await getDb()
  const c = (await db.collection('containers').findOne({ _id: id as never })) as unknown as ContainerDoc | null
  if (!c) throw new HttpError(404, 'Container not found')
  if (!c.controllable) throw new HttpError(400, 'Switch on "Allow control" for this container first.')
  if (c.state === 'removed') throw new HttpError(400, 'This container is no longer on the server.')
  const note = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 200) : 'Manual'
  // A manual action also clears an automatic suspension, so automation does not undo it right away.
  await db.collection('containers').updateOne({ _id: c._id as never }, { $set: { auto_stopped: false } })
  const cmd = await queue(db, c, action as DockerAction, note, ctx)
  return { id: cmd._id, status: cmd.status }
}

type Invoice = { client_id: string; status: string; due_date: string; invoice_number?: string | null; _id: string }
type Client = { _id: string; suspension_override?: string | null; company_name?: string }

function daysPast(due: string) {
  const d = new Date(due)
  d.setHours(0, 0, 0, 0)
  const t = new Date()
  t.setHours(0, 0, 0, 0)
  return Math.round((t.getTime() - d.getTime()) / 86400000)
}

/** Whether a client's services should be off, and why. */
async function suspensionFor(db: Db, clientId: string, days: number) {
  const client = (await db.collection('clients').findOne({ _id: clientId as never })) as unknown as Client | null
  if (!client) return { suspend: false, reason: '' }
  if (client.suspension_override === 'force_active') return { suspend: false, reason: '' }
  if (client.suspension_override === 'force_suspended') return { suspend: true, reason: `${client.company_name || 'Client'} is suspended by an admin` }
  const invoices = (await db.collection('invoices').find({ client_id: clientId, status: 'unpaid' }).toArray()) as unknown as Invoice[]
  const late = invoices.map((i) => ({ i, d: daysPast(i.due_date) })).filter((x) => x.d > days).sort((a, b) => b.d - a.d)[0]
  if (!late) return { suspend: false, reason: '' }
  return { suspend: true, reason: `Invoice ${late.i.invoice_number || String(late.i._id).slice(0, 8)} unpaid ${late.d} days past due` }
}

async function runAutomation(db: Db, monitorId: string) {
  const list = (await db.collection('containers').find({ monitor_id: monitorId, controllable: true, state: { $ne: 'removed' } }).toArray()) as unknown as ContainerDoc[]
  for (const c of list) {
    if (await pendingFor(db, c._id)) continue
    if (c.auto_suspend && c.client_id) {
      const s = await suspensionFor(db, c.client_id, c.auto_suspend_days ?? 7)
      if (s.suspend && c.state === 'running') {
        await queue(db, c, 'stop', `Automatic: ${s.reason}`, null)
        await db.collection('containers').updateOne({ _id: c._id as never }, { $set: { auto_stopped: true, last_auto_action_at: nowIso() } })
        continue
      }
      if (!s.suspend && c.auto_stopped) {
        await queue(db, c, 'start', 'Automatic: account back in good standing', null)
        await db.collection('containers').updateOne({ _id: c._id as never }, { $set: { auto_stopped: false, last_auto_action_at: nowIso() } })
        continue
      }
      if (s.suspend) continue
    }
    if (c.auto_restart && c.expected_state === 'running' && !c.auto_stopped && (c.state === 'exited' || c.state === 'dead' || c.health === 'unhealthy')) {
      const last = c.last_auto_action_at ? new Date(c.last_auto_action_at).getTime() : 0
      if (Date.now() - last < RESTART_COOLDOWN_MS) continue
      await queue(db, c, c.health === 'unhealthy' && c.state === 'running' ? 'restart' : 'start', `Automatic: container was ${c.health === 'unhealthy' ? 'unhealthy' : c.state}`, null)
      await db.collection('containers').updateOne({ _id: c._id as never }, { $set: { last_auto_action_at: nowIso() } })
    }
  }
}

/** Called from the heartbeat: store containers, apply rules, and hand back commands for this server. */
export async function processAgentDocker(monitorId: string, server: string, input: unknown) {
  const db = await getDb()
  const reported = cleanContainers(input)
  if (reported) {
    await storeReport(db, monitorId, server, reported)
    await runAutomation(db, monitorId)
  }
  const cutoff = new Date(Date.now() - COMMAND_TTL_MS).toISOString()
  await db.collection('container_commands').updateMany({ monitor_id: monitorId, status: { $in: ['queued', 'sent'] }, created_at: { $lte: cutoff } }, { $set: { status: 'expired', finished_at: nowIso() } })
  const cmds = await db.collection('container_commands').find({ monitor_id: monitorId, status: 'queued' }).sort({ created_at: 1 }).limit(10).toArray()
  if (cmds.length) await db.collection('container_commands').updateMany({ _id: { $in: cmds.map((c) => c._id) } }, { $set: { status: 'sent', sent_at: nowIso() } })
  return cmds.map((c) => ({ id: String(c._id), action: c.action as DockerAction, name: String(c.name) })).filter((c) => ACTIONS.includes(c.action) && CONTAINER_NAME.test(c.name))
}

/** The agent reports what happened when it ran a command. */
export async function acceptCommandResult(monitorId: string, input: Record<string, unknown>) {
  const id = typeof input.id === 'string' ? input.id : ''
  if (!/^[\w-]{8,64}$/.test(id)) throw new HttpError(400, 'Invalid command')
  const db = await getDb()
  const cmd = await db.collection('container_commands').findOne({ _id: id as never, monitor_id: monitorId })
  if (!cmd) throw new HttpError(404, 'Unknown command')
  const ok = input.ok === true || input.ok === 'true'
  const output = clean(input.output, 500, /[^\w .:/@()+,%'"=-]/g)
  await db.collection('container_commands').updateOne({ _id: cmd._id }, { $set: { status: ok ? 'done' : 'failed', output, finished_at: nowIso() } })
  if (ok) {
    const state = cmd.action === 'stop' ? 'exited' : 'running'
    await db.collection('containers').updateOne({ _id: cmd.container_id as never }, { $set: { state, status_text: `${cmd.action === 'stop' ? 'Stopped' : 'Started'} from the portal`, last_seen_at: nowIso() } })
  }
  return { ok: true }
}
