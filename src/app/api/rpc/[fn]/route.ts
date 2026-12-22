import { requireAdmin } from '@/server/auth'
import { requireSection } from '@/server/access'
import { HttpError, assertSameOrigin, handle, json, readJson } from '@/server/http'
import { RPC } from '@/server/rpc'

export const POST = handle(async (req: Request, ctx: { params: Promise<{ fn: string }> }) => {
  assertSameOrigin(req)
  const { fn } = await ctx.params
  const impl = Object.prototype.hasOwnProperty.call(RPC, fn) ? RPC[fn] : undefined
  if (!impl) throw new HttpError(404, `Unknown function ${fn}`, 'PGRST202')
  const auth = await requireAdmin()
  // Quotes need the quotes section; anything touching invoices needs the invoices section.
  if (fn === 'save_quote' || fn === 'convert_quote_to_invoice') requireSection(auth, 'quotes')
  if (fn === 'save_invoice' || fn === 'convert_quote_to_invoice') requireSection(auth, 'invoices')
  const args = await readJson(req, 500_000)
  return json({ data: await impl(auth, args) })
})
