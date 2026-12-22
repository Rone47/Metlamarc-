import { useCallback, useEffect, useState } from 'react'
import { api } from '../../lib/apiClient'
import { clearBillingSettingsCache } from '../../lib/billingSettings'

// Shared by Settings and Pricing & Quotes: load, edit and save one settings record.

const merge = (defaults, saved) => {
  if (!saved || typeof saved !== 'object') return structuredClone(defaults)
  const out = structuredClone(defaults)
  for (const [k, v] of Object.entries(saved)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) out[k] = merge(out[k], v)
    else out[k] = v
  }
  return out
}

export function setPath(obj, path, value) {
  const next = structuredClone(obj)
  const keys = path.split('.')
  let cur = next
  for (const k of keys.slice(0, -1)) cur = cur[k]
  cur[keys.at(-1)] = value
  return next
}

export function SaveBar({ dirty, saving, onSave, onReset, savedAt }) {
  return (
    <div className="settings-card-foot">
      <button className="btn btn-primary btn-sm" type="button" onClick={onSave} disabled={!dirty || saving}>
        {saving ? 'Saving…' : 'Save changes'}
      </button>
      {dirty ? (
        <button className="btn btn-ghost btn-sm" type="button" onClick={onReset}>
          Discard
        </button>
      ) : null}
      <span className="settings-hint">{dirty ? 'Unsaved changes' : savedAt ? `Saved ${new Date(savedAt).toLocaleString()}` : 'Using default values'}</span>
    </div>
  )
}

export function useSettings(key, defaults) {
  const [saved, setSaved] = useState(null)
  const [draft, setDraft] = useState(defaults)
  const [savedAt, setSavedAt] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [ok, setOk] = useState(null)

  const load = useCallback(async () => {
    const { data, error: e } = await api.from('settings').select('*').eq('key', key).maybeSingle()
    if (e) return setError(e.message)
    const value = merge(defaults, data?.data)
    setSaved(value)
    setDraft(value)
    setSavedAt(data?.updated_at || null)
  }, [key, defaults])

  useEffect(() => {
    Promise.resolve().then(load)
  }, [load])

  const save = async () => {
    setSaving(true)
    setError(null)
    const { data, error: e } = await api.from('settings').upsert({ key, data: draft }).select().single()
    setSaving(false)
    if (e) return setError(e.message)
    if (key === 'billing') clearBillingSettingsCache()
    const value = merge(defaults, data?.data)
    setSaved(value)
    setDraft(value)
    setSavedAt(data?.updated_at || new Date().toISOString())
    setOk('Saved. The website updates within a few seconds.')
    setTimeout(() => setOk(null), 4000)
  }

  const bind = (path, kind) => ({
    value: kind === 'check' ? undefined : (path.split('.').reduce((o, k) => o?.[k], draft) ?? ''),
    checked: kind === 'check' ? Boolean(path.split('.').reduce((o, k) => o?.[k], draft)) : undefined,
    onChange: (e) => setDraft((d) => setPath(d, path, kind === 'check' ? e.target.checked : kind === 'number' ? Number(e.target.value) : e.target.value)),
  })

  return { saved, draft, setDraft, dirty: JSON.stringify(saved) !== JSON.stringify(draft), saving, save, reset: () => setDraft(saved), bind, savedAt, error, ok }
}

