// Browser client for the portal's own API (MongoDB behind it).
// It keeps the same call style the portal used with Supabase
// (api.from('table').select().eq().order(), api.rpc(), api.auth.*), so
// pages did not need rewriting. All access rules are enforced on the server.

async function call(path, body, { method = 'POST' } = {}) {
  try {
    const res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
    const payload = await res.json().catch(() => ({}))
    if (!res.ok) return { data: null, error: payload.error || { message: `Request failed (${res.status})`, status: res.status }, status: res.status }
    return { ...payload, error: null, status: res.status }
  } catch {
    return { data: null, error: { message: 'Failed to fetch', code: 'network' } }
  }
}

class Query {
  constructor(table) {
    this.table = table
    this.req = { op: 'select', filters: [], order: [] }
  }

  select(columns = '*') {
    if (this.req.op === 'select') this.req.columns = columns
    return this
  }

  insert(values) {
    this.req.op = 'insert'
    this.req.values = values
    return this
  }

  upsert(values) {
    this.req.op = 'upsert'
    this.req.values = values
    return this
  }

  update(values) {
    this.req.op = 'update'
    this.req.values = values
    return this
  }

  delete() {
    this.req.op = 'delete'
    return this
  }

  eq(column, value) {
    this.req.filters.push([column, value])
    return this
  }

  order(column, { ascending = true } = {}) {
    this.req.order.push({ column, ascending })
    return this
  }

  limit(n) {
    this.req.limit = n
    return this
  }

  single() {
    this.req.single = 'single'
    return this
  }

  maybeSingle() {
    this.req.single = 'maybe'
    return this
  }

  async run() {
    const { data, error } = await call(`/api/db/${encodeURIComponent(this.table)}/`, this.req)
    return { data: error ? null : data, error }
  }

  then(resolve, reject) {
    return this.run().then(resolve, reject)
  }
}

// ---------------------------------------------------------------------------
// Auth (sessions are httpOnly cookies set by the server)
// ---------------------------------------------------------------------------
const listeners = new Set()
let current = null // { user, profile, aal }

function emit(event, session) {
  current = session
  for (const cb of listeners) cb(event, session)
}

async function refreshSession(event = 'TOKEN_REFRESHED') {
  const { session, error } = await call('/api/auth/session/', null, { method: 'GET' })
  if (!error) emit(event, session || null)
  return { session: error ? current : session || null, error }
}

const auth = {
  async getSession() {
    const { session, error } = await call('/api/auth/session/', null, { method: 'GET' })
    current = error ? null : session || null
    return { data: { session: current }, error }
  },

  async getUser() {
    if (!current) await auth.getSession()
    return { data: { user: current?.user ?? null }, error: null }
  },

  onAuthStateChange(cb) {
    listeners.add(cb)
    return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } }
  },

  async signInWithPassword({ email, password }) {
    const { session, error } = await call('/api/auth/signin/', { email, password })
    if (!error) emit('SIGNED_IN', session)
    return { data: { session: session ?? null }, error }
  },

  async signUp({ email, password, options }) {
    const res = await call('/api/auth/signup/', { email, password, full_name: options?.data?.full_name })
    return { data: { emailSent: Boolean(res.emailSent) }, error: res.error }
  },

  async signOut() {
    await call('/api/auth/signout/', {})
    emit('SIGNED_OUT', null)
    return { error: null }
  },

  async resetPasswordForEmail(email) {
    const res = await call('/api/auth/reset-request/', { email })
    return { data: { emailConfigured: res.emailConfigured }, error: res.error }
  },

  async confirmPasswordReset(token, password) {
    const res = await call('/api/auth/reset-confirm/', { token, password })
    return { error: res.error }
  },

  async updateUser({ password }) {
    const res = await call('/api/auth/update-password/', { password })
    return { data: {}, error: res.error }
  },

  mfa: {
    async getAuthenticatorAssuranceLevel() {
      const { session, error } = await call('/api/auth/session/', null, { method: 'GET' })
      if (error || !session) return { data: null, error: error || { message: 'Not signed in' } }
      return { data: session.aal, error: null }
    },

    async listFactors() {
      const res = await call('/api/auth/mfa-factors/', {})
      return { data: res.error ? null : { all: res.all, totp: res.totp }, error: res.error }
    },

    async enroll({ friendlyName } = {}) {
      const res = await call('/api/auth/mfa-enroll/', { friendlyName })
      if (res.error) return { data: null, error: res.error }
      const { error: _e, status: _s, ...factor } = res
      return { data: factor, error: null }
    },

    async challengeAndVerify({ factorId, code }) {
      const res = await call('/api/auth/mfa-verify/', { factorId, code })
      if (!res.error) await refreshSession('MFA_CHALLENGE_VERIFIED')
      return { data: res.error ? null : res.aal, error: res.error }
    },

    async unenroll({ factorId }) {
      const res = await call('/api/auth/mfa-unenroll/', { factorId })
      return { data: null, error: res.error }
    },
  },
}

export const api = {
  from: (table) => new Query(table),
  async rpc(fn, args) {
    const res = await call(`/api/rpc/${encodeURIComponent(fn)}/`, args)
    return { data: res.error ? null : res.data, error: res.error }
  },
  auth,
}

// Always available: the portal talks to this site's own server.
export const isApiConfigured = true

// Password reset links look like /portal/login/?reset=<token>
export const resetTokenFromUrl = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('reset') : null

export async function uploadFile(action, formData) {
  try {
    const res = await fetch(`/api/storage/${action}/`, { method: 'POST', body: formData, credentials: 'same-origin' })
    const payload = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(payload.error?.message || `Upload failed (${res.status})`)
    return payload
  } catch (err) {
    throw new Error(err.message === 'Failed to fetch' ? 'Upload failed: the server could not be reached.' : err.message)
  }
}

export async function storageAction(action, body) {
  const res = await call(`/api/storage/${action}/`, body)
  if (res.error) throw new Error(res.error.message)
  return res
}
