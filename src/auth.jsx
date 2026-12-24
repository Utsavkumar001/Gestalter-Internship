import { createContext, useContext, useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { supabase } from './supabase'
import { PageLoading } from './ui'
import { keptFor } from './kept'

const Ctx = createContext(null)
export const useAuth = () => useContext(Ctx)
export const homeFor = (role) =>
  role === 'main_admin' ? '/admin' : role === 'domain_admin' ? '/domain-admin' : '/dashboard'

export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined) // undefined = still checking
  const [profile, setProfile] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!supabase) { setSession(null); return }
    const take = (s) => { keptFor(s?.user?.id ?? null); setSession(s) }
    supabase.auth.getSession().then(({ data }) => take(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, s) => take(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user?.id
  const reload = async () => {
    if (!userId) return
    const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).single()
    setError(error ? error.message : '')
    setProfile(data)
  }
  useEffect(() => { setProfile(null); setError(''); reload() }, [userId])

  return <Ctx.Provider value={{ session, profile, error, reload }}>{children}</Ctx.Provider>
}

// Screen guard only. The real protection is the row level security in schema.sql.
export function Guard({ role, children }) {
  const { session, profile, error } = useAuth()
  const { pathname } = useLocation()
  if (session === undefined) return <PageLoading />
  if (!session) return <Navigate to="/login" state={{ from: pathname }} replace />
  if (error) return <p className="wrap page err">Could not load your account: {error}</p>
  if (!profile) return <PageLoading />
  if (role && profile.role !== role) return <Navigate to={homeFor(profile.role)} replace />
  return children
}