import { useCallback, useEffect, useState } from 'react'
import { api } from '../../lib/apiClient'
import { isMissingTable } from '../../components/Tickets'
import { removeImage, uploadImage, validateImage } from '../../lib/mediaUpload'
import { mediaSlots } from '../../../content/mediaSlots'

// Photos for the named places on the public website. An empty slot shows
// nothing on the site, so pages always look finished.

function SlotCard({ slot, current, onChanged }) {
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [alt, setAlt] = useState(current?.alt || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!file) return undefined
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const pick = (e) => {
    const f = e.target.files?.[0]
    const problem = validateImage(f)
    if (problem) {
      setError(problem)
      e.target.value = ''
      return
    }
    setError(null)
    setFile(f)
  }

  const save = async () => {
    if (!file && !current) return setError('Choose an image first.')
    if (!alt.trim()) return setError('Describe the photo in a few words (needed for accessibility and search).')
    setBusy(true)
    setError(null)
    try {
      const image_url = file ? await uploadImage(file, slot.slot) : current.image_url
      const { error: saveError } = await api.from('site_media').upsert({ slot: slot.slot, image_url, alt: alt.trim() })
      if (saveError) throw saveError
      if (file && current?.image_url) await removeImage(current.image_url)
      setFile(null)
      setPreview('')
      onChanged()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const clear = async () => {
    if (!confirm(`Remove the photo from “${slot.label}” on the ${slot.page} page?`)) return
    setBusy(true)
    const { error: deleteError } = await api.from('site_media').delete().eq('slot', slot.slot)
    if (deleteError) setError(deleteError.message)
    else {
      await removeImage(current.image_url)
      setAlt('')
      onChanged()
    }
    setBusy(false)
  }

  const shown = preview || current?.image_url

  return (
    <div className="portal-card media-slot">
      <div className="media-preview">{shown ? <img src={shown} alt="" /> : <span>No photo. Nothing is shown on the site.</span>}</div>
      <div className="media-slot-body">
        <p className="admin-sidebar-label" style={{ margin: 0 }}>{slot.page} page</p>
        <h3>{slot.label}</h3>
        <p className="form-note">{slot.hint}</p>
        <label>
          Photo description
          <input value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={160} placeholder="e.g. Metlamarc engineers reviewing a deployment" />
        </label>
        {error ? <p className="form-error">{error}</p> : null}
        <div className="btn-row">
          <label className="btn btn-ghost btn-sm">
            {shown ? 'Replace photo' : 'Choose photo'}
            <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={pick} hidden />
          </label>
          <button className="btn btn-primary btn-sm" type="button" onClick={save} disabled={busy || (!file && !current)}>
            {busy ? 'Saving…' : file ? 'Publish photo' : 'Save description'}
          </button>
          {current ? (
            <button className="btn btn-danger btn-sm" type="button" onClick={clear} disabled={busy}>
              Remove
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function MediaTab() {
  const [media, setMedia] = useState({})
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState(false)
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    const { data, error: loadError } = await api.from('site_media').select('*')
    if (isMissingTable(loadError)) setUnavailable(true)
    else if (loadError) setError(loadError.message)
    else setMedia(Object.fromEntries((data || []).map((m) => [m.slot, m])))
    setLoading(false)
  }, [])

  useEffect(() => {
    Promise.resolve().then(load)
  }, [load])

  if (unavailable) {
    return (
      <div className="portal-card">
        <h2>Website photos</h2>
        <p className="form-error">This feature is not available yet. Contact your developer.</p>
      </div>
    )
  }

  return (
    <div>
      <div className="section-toolbar">
        <div>
          <h2>Website photos</h2>
          <p className="form-note" style={{ margin: 0 }}>
            Photos go live on the website as soon as you publish them. Use real photos of Metlamarc people and premises only, with their consent.
            Wide images (21:9, at least 2000 px across) look best.
          </p>
        </div>
      </div>
      {error ? <p className="form-error">{error}</p> : null}
      {loading ? (
        <p className="empty-state">Loading…</p>
      ) : (
        <div className="media-grid">
          {mediaSlots.map((slot) => (
            <SlotCard key={`${slot.slot}:${media[slot.slot]?.image_url || ''}`} slot={slot} current={media[slot.slot]} onChanged={load} />
          ))}
        </div>
      )}
    </div>
  )
}

export default MediaTab
