import { useEffect, useState } from 'react'
import { api } from '../lib/apiClient'
import { AuthContext } from './auth-context'

// Session state for the portal. The server keeps the session in an httpOnly
// cookie; the browser only learns who is signed in and their role.
export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let isMounted = true

    api.auth.getSession().then(({ data }) => {
      if (!isMounted) return
      setSession(data.session)
      setLoading(false)
    })

    const { data: subscription } = api.auth.onAuthStateChange((_event, nextSession) => {
      if (isMounted) setSession(nextSession)
    })

    return () => {
      isMounted = false
      subscription.subscription.unsubscribe()
    }
  }, [])

  const profile = session?.profile ?? null
  const value = {
    session,
    user: session?.user ?? null,
    profile,
    role: profile?.role ?? null,
    isSuperadmin: Boolean(profile?.superadmin),
    // Section access for administrators; null means full access.
    permissions: profile?.superadmin ? null : (profile?.permissions ?? null),
    loading,
    signOut: () => api.auth.signOut(),
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
