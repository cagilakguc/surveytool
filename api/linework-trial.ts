import type { VercelRequest, VercelResponse } from "@vercel/node"
import { createClient } from "@supabase/supabase-js"
import { authenticatedUser, HttpError } from "./_lib.js"

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "private, no-store")
  if (req.method !== "GET" && req.method !== "POST") return res.status(405).end()
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SECRET_KEY
  if (!url || !key) return res.status(503).end()
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  try {
    const user = await authenticatedUser(req, db)
    const { data, error } = await db.from("profiles").select("plan").eq("id", user.id).single()
    if (error || !data) return res.status(503).end()
    if (data.plan === "pro") return res.status(200).json({ access: "pro" })
    if (data.plan !== "free") return res.status(503).end()

    // GET never starts the clock. Only server-controlled metadata determines access.
    let end = user.app_metadata?.linework_trial_ends_at
    if (end === undefined) {
      if (req.method === "GET") return res.status(200).json({ access: "available" })
      end = Date.now() + 7 * 86400000
      const saved = await db.auth.admin.updateUserById(user.id, {
        app_metadata: { linework_trial_ends_at: end },
      })
      if (saved.error || saved.data.user?.app_metadata?.linework_trial_ends_at !== end) return res.status(503).end()
    }
    if (!Number.isSafeInteger(end)) return res.status(503).end()
    const remaining = end - Date.now()
    if (remaining <= 0) return res.status(200).json({ access: "expired" })
    return res.status(200).json({ access: "trial", end, remaining })
  } catch (err) {
    return res.status(err instanceof HttpError ? err.status : 503).end()
  }
}
