import { requireAdmin } from '@/server/auth'
import { requireSection } from '@/server/access'
import { HttpError, assertSameOrigin, clientIp, handle, json, rateLimit, readJson } from '@/server/http'
import { acceptHeartbeat, cronAuthorized, healthSummary, issueHeartbeatToken, monitorForToken, runChecks, runOne } from '@/server/monitor'
import { acceptCommandResult } from '@/server/docker'

// Service health API.
//   GET  summary     admin: uptime, recent checks and status changes
//   POST run         admin, or a scheduler with "Authorization: Bearer $MONITOR_CRON_SECRET"
//   POST check       admin: run one monitor now        { id }
//   POST token       admin: new agent token, shown once { id }
//   POST heartbeat   server agent with "Authorization: Bearer mmhb_..." and metrics JSON (plus containers).
//                    Replies with queued Docker commands; "?format=lines" gives "CMD <id> <action> <name>" lines for shell agents.
//   POST command-result  server agent reports the outcome of a Docker command { id, ok, output }

export const GET = handle(async (_req: Request, ctx: { params: Promise<{ action: string }> }) => {
  const { action } = await ctx.params
  if (action !== 'summary') throw new HttpError(404, 'Not found')
  requireSection(await requireAdmin(), ['health', 'services', 'containers'], 'view')
  return json(await healthSummary())
})

export const POST = handle(async (req: Request, ctx: { params: Promise<{ action: string }> }) => {
  const { action } = await ctx.params

  if (action === 'heartbeat') {
    const auth = req.headers.get('authorization') || ''
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
    await rateLimit(`hb-ip:${clientIp(req)}`, 120, 600)
    const body = await readJson(req, 20_000)
    const result = await acceptHeartbeat(token, body)
    if (!result) throw new HttpError(401, 'Unknown or disabled agent token')
    if (new URL(req.url).searchParams.get('format') === 'lines') {
      const lines = [`OK ${result.status}`, ...result.commands.map((c) => `CMD ${c.id} ${c.action} ${c.name}`)]
      return new Response(lines.join('\n') + '\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
    }
    return json({ ok: true, status: result.status, commands: result.commands })
  }

  if (action === 'command-result') {
    const auth = req.headers.get('authorization') || ''
    await rateLimit(`hb-ip:${clientIp(req)}`, 120, 600)
    const m = await monitorForToken(auth.startsWith('Bearer ') ? auth.slice(7).trim() : '')
    if (!m) throw new HttpError(401, 'Unknown or disabled agent token')
    return json(await acceptCommandResult(m._id, await readJson(req, 5_000)))
  }

  if (action === 'run' && cronAuthorized(req)) {
    return json(await runChecks())
  }

  assertSameOrigin(req)
  requireSection(await requireAdmin(), 'health')
  const body = await readJson<{ id?: string; force?: boolean }>(req, 5_000)

  if (action === 'run') return json(await runChecks({ force: Boolean(body.force) }))
  if (action === 'check') {
    if (typeof body.id !== 'string') throw new HttpError(400, 'Missing monitor')
    const r = await runOne(body.id)
    if (!r) throw new HttpError(404, 'Monitor not found')
    return json(r)
  }
  if (action === 'token') {
    if (typeof body.id !== 'string') throw new HttpError(400, 'Missing monitor')
    const token = await issueHeartbeatToken(body.id)
    if (!token) throw new HttpError(400, 'Tokens are only for server agent (heartbeat) monitors')
    return json({ token })
  }
  throw new HttpError(404, 'Not found')
})
