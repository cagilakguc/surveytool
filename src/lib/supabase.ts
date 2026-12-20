import { createClient } from "@supabase/supabase-js"
import { expiredEmailPath } from "./accountLinks"

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

export const isSupabaseConfigured = Boolean(url && publishableKey)

// Remove the failed callback before the router and auth client read the URL.
if (typeof window !== "undefined") {
  const recoveryPath = expiredEmailPath(window.location)
  if (recoveryPath) window.history.replaceState(window.history.state, "", recoveryPath)
}

export const supabase = isSupabaseConfigured
  ? createClient(url as string, publishableKey as string, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null
