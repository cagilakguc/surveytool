import type { VercelRequest, VercelResponse } from "@vercel/node"
import { createClient } from "@supabase/supabase-js"
import Stripe from "stripe"

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

export function serverClients() {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SECRET_KEY
  const stripeKey = process.env.STRIPE_SECRET_KEY
  if (!url || !key || !stripeKey) throw new HttpError(503, "Billing is not set up yet. Please try again later.")
  if (process.env.VERCEL_ENV !== "production") {
    if (!/^(sk|rk)_test_/.test(stripeKey) || url !== process.env.BILLING_SANDBOX_SUPABASE_URL || url !== process.env.VITE_SUPABASE_URL) {
      throw new HttpError(503, "Preview billing requires Stripe test credentials and a dedicated sandbox database.")
    }
  } else if (!/^(sk|rk)_live_/.test(stripeKey)) {
    throw new HttpError(503, "Test billing is unavailable in production.")
  }
  return { supabase: createClient(url, key, { auth: { persistSession: false } }), stripe: new Stripe(stripeKey) }
}

export async function authenticatedUser(req: VercelRequest) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "")
  if (!token) throw new HttpError(401, "Please sign in first.")
  const { supabase } = serverClients()
  const { data, error } = await supabase.auth.getUser(token)
  if (error || !data.user) throw new HttpError(401, "Your session has expired. Please sign in again.")
  return data.user
}

export function siteOrigin(req: VercelRequest) {
  const host = req.headers.host
  if (process.env.VERCEL_ENV !== "production") {
    const preview = process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL
    if (!preview) return "http://localhost:3000"
    return `https://${preview}`
  }
  return (host === "surveytool.io" || host === "www.surveytool.io") ? `https://${host}` : "https://www.surveytool.io"
}

/** Only allow same-site paths such as "/tools/levelling", never "//evil.com" or full URLs. */
export function safeReturnPath(value: unknown, fallback = "/dashboard") {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback
  return value.split("?")[0].split("#")[0] || fallback
}

export function sendError(res: VercelResponse, error: unknown, fallback: string) {
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.message })
  console.error(error)
  return res.status(500).json({ error: fallback })
}
