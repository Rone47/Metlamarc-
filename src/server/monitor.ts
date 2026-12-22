import 'server-only'
import crypto from 'node:crypto'
import dns from 'node:dns/promises'
import net from 'node:net'
import type { Db } from 'mongodb'
import { newId } from './auth'
import { getDb } from './mongo'
import { containerIssues, processAgentDocker, type DockerAction } from './docker'

// ---------------------------------------------------------------------------
// Service health. Three kinds of monitor:
//   http       the server requests a URL and checks the status code (and an optional keyword)
//   tcp        the server opens a TCP connection to host:port (mail, SSH, databases behind a firewall)
//   heartbeat  a small agent on a server POSTs CPU, memory, disk and service states
//              (scripts/agent/metlamarc-agent.sh); missing heartbeats mean the server is down
// Results are real measurements only. Uptime is the share of recorded checks that passed.
// ---------------------------------------------------------------------------

export type Status = 'up' | 'degraded' | 'down' | 'unknown'
type Monitor = {
  _id: string
  name: string
  type: 'http' | 'tcp' | 'heartbeat'
  target?: string
  expected_status?: number
  keyword?: string
  timeout_ms?: number
  heartbeat_interval_s?: number
  enabled?: boolean
  last_status?: Status
  last_checked_at?: string
  last_heartbeat_at?: string
}
type CheckResult = { status: Status; latency_ms: number | null; http_status?: number | null; error?: string | null; metrics?: Metrics | null }
export type Metrics = { cpu_pct?: number; mem_pct?: number; disk_pct?: number; load1?: number; uptime_s?: number; services?: Record<string, string>; containers?: number }

const THRESHOLD = 90

// Never let a check reach the machine's own loopback, link-local (cloud metadata) or unspecified addresses.
function blockedIp(ip: string) {
  const v4 = ip.startsWith('::ffff:') ? ip.slice(7) : ip
  if (net.isIPv4(v4)) {
    const [a, b] = v4.split('.').map(Number)
    return a === 127 || a === 0 || (a === 169 && b === 254) || a >= 224
  }
  const v6 = ip.toLowerCase()
  return v6 === '::1' || v6 === '::' || v6.startsWith('fe80') || v6.startsWith('ff')
}

async function assertAllowedHost(host: string) {
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true })
  if (!addrs.length || addrs.some((a) => blockedIp(a.address))) throw new Error('This address is not allowed')
}

async function checkHttp(m: Monitor): Promise<CheckResult> {
  const timeout = m.timeout_ms || 8000
  const started = performance.now()
  try {
    const url = new URL(m.target || '')
    if (!/^https?:$/.test(url.protocol)) throw new Error('Only http and https are supported')
    await assertAllowedHost(url.hostname.replace(/^\[|\]$/g, ''))
    const res = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(timeout),
      headers: { 'User-Agent': 'MetlamarcHealthCheck/1.0' },
      cache: 'no-store',
    })
    const latency = Math.round(performance.now() - started)
    const expected = m.expected_status || 200
    const okStatus = expected === 200 ? res.status >= 200 && res.status < 300 : res.status === expected
    let keywordOk = true
    if (m.keyword && okStatus) {
      const text = (await res.text()).slice(0, 2_000_000)
      keywordOk = text.includes(m.keyword)
    } else {
      await res.body?.cancel()
    }
    if (!okStatus) return { status: 'down', latency_ms: latency, http_status: res.status, error: `Expected ${expected}, got ${res.status}` }
    if (!keywordOk) return { status: 'degraded', latency_ms: latency, http_status: res.status, error: 'Expected text not found on the page' }
    return { status: latency > timeout * 0.75 ? 'degraded' : 'up', latency_ms: latency, http_status: res.status, error: null }
  } catch (err) {
    const e = err as Error
    return { status: 'down', latency_ms: null, http_status: null, error: e.name === 'TimeoutError' ? `No response within ${timeout / 1000}s` : e.message.slice(0, 200) }
  }
}

async function checkTcp(m: Monitor): Promise<CheckResult> {
  const timeout = m.timeout_ms || 8000
  const [host, portStr] = (m.target || '').split(/:(?=\d+$)/)
  const port = Number(portStr)
  const started = performance.now()
  try {
    if (!host || !port || port > 65535) throw new Error('Invalid host:port')
    await assertAllowedHost(host)
    await new Promise<void>((resolve, reject) => {
      const sock = net.connect({ host, port })
      const done = (err?: Error) => {
        sock.destroy()
        if (err) reject(err)
        else resolve()
      }
      sock.setTimeout(timeout, () => done(new Error(`No answer within ${timeout / 1000}s`)))
      sock.once('connect', () => done())
      sock.once('error', (e) => done(e))
    })
    return { status: 'up', latency_ms: Math.round(performance.now() - started), error: null }
  } catch (err) {
    return { status: 'down', latency_ms: null, error: (err as Error).message.slice(0, 200) }
  }
}

function heartbeatStale(m: Monitor, now = Date.now()) {
  const interval = (m.heartbeat_interval_s || 300) * 1000
  const last = m.last_heartbeat_at ? new Date(m.last_heartbeat_at).getTime() : 0
  return !last || now - last > interval * 2
}

export function statusFromMetrics(metrics: Metrics): { status: Status; error: string | null } {
  const issues: string[] = []
  if ((metrics.cpu_pct ?? 0) >= THRESHOLD) issues.push(`CPU ${metrics.cpu_pct}%`)
  if ((metrics.mem_pct ?? 0) >= THRESHOLD) issues.push(`memory ${metrics.mem_pct}%`)
  if ((metrics.disk_pct ?? 0) >= THRESHOLD) issues.push(`disk ${metrics.disk_pct}%`)
  for (const [name, state] of Object.entries(metrics.services || {})) if (state !== 'active') issues.push(`${name} ${state}`)
  return issues.length ? { status: 'degraded', error: `High or stopped: ${issues.join(', ')}` } : { status: 'up', error: null }
}

async function record(db: Db, m: Monitor, r: CheckResult, extra: Record<string, unknown> = {}) {
  const at = new Date()
  await db.collection('monitor_checks').insertOne({
    _id: newId() as never,
    monitor_id: m._id,
    at,
    status: r.status,
    latency_ms: r.latency_ms,
    http_status: r.http_status ?? null,
    error: r.error ?? null,
    metrics: r.metrics ?? null,
  })
  const changed = m.last_status !== r.status
  const set: Record<string, unknown> = {
    last_status: r.status,
    last_checked_at: at.toISOString(),
    last_latency_ms: r.latency_ms,
    last_error: r.error ?? null,
    ...extra,
  }
  if (r.metrics) set.last_metrics = r.metrics
  if (changed) {
    set.status_since = at.toISOString()
    await db.collection('monitor_events').insertOne({ _id: newId() as never, monitor_id: m._id, name: m.name, at, from: m.last_status || 'unknown', to: r.status, error: r.error ?? null })
  }
  await db.collection('monitors').updateOne({ _id: m._id as never }, { $set: set })
}

/** Runs every enabled check. Monitors checked in the last `minAgeSeconds` are skipped unless forced. */
export async function runChecks({ force = false, minAgeSeconds = 30 } = {}) {
  const db = await getDb()
  const monitors = (await db.collection('monitors').find({ enabled: true }).toArray()) as unknown as Monitor[]
  const now = Date.now()
  const due = monitors.filter((m) => force || !m.last_checked_at || now - new Date(m.last_checked_at).getTime() > minAgeSeconds * 1000)
  let ran = 0
  const queue = [...due]
  const worker = async () => {
    for (let m = queue.shift(); m; m = queue.shift()) {
      if (m.type === 'heartbeat') {
        // Heartbeats are recorded when they arrive; here we only notice when they stop.
        if (heartbeatStale(m, now) && m.last_status !== 'down') {
          await record(db, m, { status: 'down', latency_ms: null, error: m.last_heartbeat_at ? 'No heartbeat received recently' : 'Waiting for the first heartbeat' })
          ran++
        }
        continue
      }
      const r = m.type === 'tcp' ? await checkTcp(m) : await checkHttp(m)
      await record(db, m, r)
      ran++
    }
  }
  await Promise.all(Array.from({ length: Math.min(8, queue.length || 1) }, worker))
  return { checked: ran, total: monitors.length }
}

export async function runOne(id: string) {
  const db = await getDb()
  const m = (await db.collection('monitors').findOne({ _id: id as never })) as unknown as Monitor | null
  if (!m) return null
  if (m.type === 'heartbeat') return { status: m.last_status }
  const r = m.type === 'tcp' ? await checkTcp(m) : await checkHttp(m)
  await record(db, m, r)
  return r
}

const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex')

export async function issueHeartbeatToken(id: string) {
  const db = await getDb()
  const m = await db.collection('monitors').findOne({ _id: id as never })
  if (!m || m.type !== 'heartbeat') return null
  const token = `mmhb_${crypto.randomBytes(24).toString('base64url')}`
  await db.collection('monitors').updateOne({ _id: id as never }, { $set: { heartbeat_token_hash: hashToken(token), updated_at: new Date().toISOString() } })
  return token
}

const clamp = (v: unknown, max: number) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.round(Math.min(Math.max(n, 0), max) * 10) / 10 : undefined
}

export function cleanMetrics(input: unknown): Metrics {
  const i = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const services: Record<string, string> = {}
  if (i.services && typeof i.services === 'object') {
    for (const [k, v] of Object.entries(i.services as Record<string, unknown>).slice(0, 25)) {
      const name = k.replace(/[^\w.@-]/g, '').slice(0, 60)
      if (name) services[name] = String(v).replace(/[^\w-]/g, '').slice(0, 20) || 'unknown'
    }
  }
  return {
    cpu_pct: clamp(i.cpu_pct, 100),
    mem_pct: clamp(i.mem_pct, 100),
    disk_pct: clamp(i.disk_pct, 100),
    load1: clamp(i.load1, 1000),
    uptime_s: clamp(i.uptime_s, 1e10),
    services,
  }
}

/** The heartbeat monitor an agent token belongs to, or null. */
export async function monitorForToken(token: string) {
  if (!/^mmhb_[\w-]{20,60}$/.test(token)) return null
  const db = await getDb()
  const m = (await db.collection('monitors').findOne({ heartbeat_token_hash: hashToken(token), type: 'heartbeat' })) as unknown as Monitor | null
  return m && m.enabled !== false ? m : null
}

export async function acceptHeartbeat(token: string, body: unknown): Promise<{ monitor: string; status: Status; commands: { id: string; action: DockerAction; name: string }[] } | null> {
  const m = await monitorForToken(token)
  if (!m) return null
  const db = await getDb()
  const input = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const metrics = cleanMetrics(input)
  const commands = await processAgentDocker(m._id, m.name, input.containers)
  if (Array.isArray(input.containers)) metrics.containers = input.containers.length
  const s = statusFromMetrics(metrics)
  const dockerIssues = await containerIssues(m._id)
  const status: Status = dockerIssues.length && s.status === 'up' ? 'degraded' : s.status
  const error = [s.error, dockerIssues.length ? `Containers: ${dockerIssues.slice(0, 5).join(', ')}` : null].filter(Boolean).join(' · ') || null
  const at = new Date().toISOString()
  await record(db, m, { status, latency_ms: null, error, metrics }, { last_heartbeat_at: at })
  return { monitor: m._id, status, commands }
}

/** Uptime per monitor over 24h / 7d / 30d, the last 60 checks, and recent status changes. */
export async function healthSummary() {
  const db = await getDb()
  const now = Date.now()
  const d1 = new Date(now - 86400000)
  const d7 = new Date(now - 7 * 86400000)
  const d30 = new Date(now - 30 * 86400000)
  const upExpr = { $cond: [{ $ne: ['$status', 'down'] }, 1, 0] }
  const agg = await db
    .collection('monitor_checks')
    .aggregate([
      { $match: { at: { $gte: d30 } } },
      {
        $group: {
          _id: '$monitor_id',
          total30: { $sum: 1 },
          up30: { $sum: upExpr },
          total7: { $sum: { $cond: [{ $gte: ['$at', d7] }, 1, 0] } },
          up7: { $sum: { $cond: [{ $gte: ['$at', d7] }, upExpr, 0] } },
          total1: { $sum: { $cond: [{ $gte: ['$at', d1] }, 1, 0] } },
          up1: { $sum: { $cond: [{ $gte: ['$at', d1] }, upExpr, 0] } },
          avgLatency1: { $avg: { $cond: [{ $gte: ['$at', d1] }, '$latency_ms', null] } },
        },
      },
    ])
    .toArray()
  const pct = (up: number, total: number) => (total ? Math.round((up / total) * 10000) / 100 : null)
  const monitors = await db.collection('monitors').find({}, { projection: { _id: 1 } }).toArray()
  const series: Record<string, unknown[]> = {}
  await Promise.all(
    monitors.map(async (m) => {
      const rows = await db
        .collection('monitor_checks')
        .find({ monitor_id: m._id }, { projection: { _id: 0, at: 1, status: 1, latency_ms: 1, metrics: 1 } })
        .sort({ at: -1 })
        .limit(60)
        .toArray()
      series[String(m._id)] = rows.reverse()
    }),
  )
  const uptime: Record<string, unknown> = {}
  for (const a of agg) {
    uptime[String(a._id)] = {
      h24: pct(a.up1, a.total1),
      d7: pct(a.up7, a.total7),
      d30: pct(a.up30, a.total30),
      checks30: a.total30,
      avg_latency_24h: a.avgLatency1 == null ? null : Math.round(a.avgLatency1),
    }
  }
  const events = await db.collection('monitor_events').find({}).sort({ at: -1 }).limit(30).toArray()
  return {
    uptime,
    series,
    events: events.map(({ _id, ...e }) => ({ id: _id, ...e })),
    generated_at: new Date().toISOString(),
  }
}

/** Public, sanitised view: names, status and 30-day uptime of monitors marked public. No targets or metrics. */
export async function publicStatus() {
  const db = await getDb()
  const monitors = await db.collection('monitors').find({ public: true, enabled: true }).sort({ service: 1, name: 1 }).toArray()
  if (!monitors.length) return []
  const d30 = new Date(Date.now() - 30 * 86400000)
  const agg = await db
    .collection('monitor_checks')
    .aggregate([
      { $match: { monitor_id: { $in: monitors.map((m) => m._id) }, at: { $gte: d30 } } },
      { $group: { _id: '$monitor_id', total: { $sum: 1 }, up: { $sum: { $cond: [{ $ne: ['$status', 'down'] }, 1, 0] } } } },
    ])
    .toArray()
  const byId = new Map(agg.map((a) => [String(a._id), a]))
  return monitors.map((m) => {
    const a = byId.get(String(m._id))
    return {
      name: (m.public_name as string) || (m.name as string),
      group: (m.service as string) || 'general',
      status: ((m.last_status as Status) || 'unknown') as Status,
      uptime_30d: a?.total ? Math.round((a.up / a.total) * 10000) / 100 : null,
      checked_at: (m.last_checked_at as string) || null,
    }
  })
}

export function cronAuthorized(req: Request) {
  const secret = process.env.MONITOR_CRON_SECRET
  const header = req.headers.get('authorization') || ''
  if (!secret || secret.length < 24 || !header.startsWith('Bearer ')) return false
  const given = Buffer.from(header.slice(7))
  const want = Buffer.from(secret)
  return given.length === want.length && crypto.timingSafeEqual(given, want)
}
