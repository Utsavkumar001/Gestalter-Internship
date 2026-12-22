import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
// null until the two values are set in .env, so public pages still work
export const supabase = url && key ? createClient(url, key) : null
