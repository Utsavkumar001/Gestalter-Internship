import { createClient } from '@supabase/supabase-js'
import { watchedFetch } from './net'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
// null until the two values are set in .env, so public pages still work
// which sign-in methods are switched on in Supabase
export const googleEnabled = () => !url || !key ? Promise.resolve(false)
  : fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
    .then((r) => r.json()).then((s) => Boolean(s?.external?.google)).catch(() => false)

export const supabase = url && key ? createClient(url, key, { global: { fetch: watchedFetch } }) : null