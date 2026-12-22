import { revalidateTag } from 'next/cache'
import { getAuth } from '@/server/auth'
import { runData, type DataRequest } from '@/server/dataApi'
import { assertSameOrigin, handle, json, readJson } from '@/server/http'
import { SITE_CONTENT_TAG } from '@/server/siteConfig'

// Tables whose changes appear on the public website straight away.
const SITE_TABLES = new Set(['services', 'settings', 'hardware_items', 'monitors', 'projects', 'clients', 'learn_resources'])

// Portal data API. Access rules live in src/server/tables.ts.
export const POST = handle(async (req: Request, ctx: { params: Promise<{ table: string }> }) => {
  assertSameOrigin(req)
  const { table } = await ctx.params
  const body = await readJson<DataRequest>(req, 1_000_000)
  const auth = await getAuth()
  const data = await runData(table, body, auth)
  if (body.op !== 'select' && SITE_TABLES.has(table)) revalidateTag(SITE_CONTENT_TAG, { expire: 0 })
  return json({ data })
})
