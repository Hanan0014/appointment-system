import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { api, getSession, onSignedOut, setSession, type Session } from './api'

type Auth = {
  session: Session | null
  login: (email: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<Auth | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setState] = useState(getSession)

  useEffect(() => onSignedOut(() => setState(null)), [])

  function update(value: Session | null) {
    setSession(value)
    setState(value)
  }

  async function login(email: string, password: string) {
    const reply = await api<{ access_token: string; name: string }>('/auth/login', {
      method: 'POST',
      body: { email, password },
    })
    update({ token: reply.access_token, name: reply.name })
  }

  return (
    <AuthContext value={{ session, login, logout: () => update(null) }}>{children}</AuthContext>
  )
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth needs an AuthProvider above it')
  return auth
}

/** Send signed-out users to login, and remember the page they wanted. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  const location = useLocation()
  if (!session) return <Navigate to="/login" state={{ from: location.pathname }} replace />
  return children
}
