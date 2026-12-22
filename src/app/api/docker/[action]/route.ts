import { requireAdmin } from '@/server/auth'
import { requireSection } from '@/server/access'
import { HttpError, assertSameOrigin, handle, json, readJson } from '@/server/http'
import { requestCommand } from '@/server/docker'

// Docker control from the admin portal.
//   POST command  { id, action: start | stop | restart, reason? }  queues a command for the server agent

export const POST = handle(async (req: Request, ctx: { params: Promise<{ action: string }> }) => {
  const { action } = await ctx.params
  assertSameOrigin(req)
  const admin = await requireAdmin()
  requireSection(admin, 'containers')
  if (action !== 'command') throw new HttpError(404, 'Not found')
  const body = await readJson<{ id?: unknown; action?: unknown; reason?: unknown }>(req, 5_000)
  return json(await requestCommand(admin, body.id, body.action, body.reason))
})
