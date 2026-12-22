import { api } from './apiClient'

// True when the database has not had migration-v4.sql applied yet.
export function isMissingFunction(error) {
  return Boolean(
    error && (error.code === 'PGRST202' || error.code === '42883' || /could not find the function/i.test(error.message || '')),
  )
}

// Calls a transactional database function (migration-v4.sql).
// Returns { ok: true, id } on success, { missing: true } if the function does
// not exist yet (callers then fall back to the previous save logic), or
// { error } for any other failure.
export async function callAtomic(fn, args) {
  const { data, error } = await api.rpc(fn, args)
  if (!error) return { ok: true, id: data }
  if (isMissingFunction(error)) return { ok: false, missing: true }
  return { ok: false, error }
}
