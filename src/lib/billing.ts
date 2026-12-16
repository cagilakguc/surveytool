import { supabase } from "./supabase"

/** The paywall stays off until VITE_BILLING_ENABLED=true is set in Vercel (after Stripe is configured). */
export const billingEnabled = import.meta.env.VITE_BILLING_ENABLED === "true"

export const TRIAL_DAYS = 7

export type BillingInterval = "month" | "year"

/** Visitors in New Zealand see (and Stripe Checkout charges) NZD; everyone else sees USD. */
function inNewZealand() {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (zone === "Pacific/Auckland" || zone === "Pacific/Chatham") return true
  } catch { /* fall back to language */ }
  return typeof navigator !== "undefined" && navigator.languages?.some((lang) => lang.toLowerCase().endsWith("-nz"))
}

const pricesByCurrency = {
  usd: { month: { price: "US$19", per: "month" }, year: { price: "US$190", per: "year", note: "2 months free" } },
  nzd: { month: { price: "NZ$35", per: "month" }, year: { price: "NZ$350", per: "year", note: "2 months free" } },
} satisfies Record<string, Record<BillingInterval, { price: string; per: string; note?: string }>>

const currency = inNewZealand() ? "nzd" : "usd"
export const proPrices: Record<BillingInterval, { price: string; per: string; note?: string }> = pricesByCurrency[currency]

/** Opens Stripe Checkout (new subscribers) or the Stripe billing portal (existing subscribers). */
export async function openBilling(endpoint: "create-checkout" | "customer-portal", options: { interval?: BillingInterval; returnPath?: string } = {}) {
  if (!supabase) throw new Error("Accounts are not configured yet.")
  const { data } = await supabase.auth.getSession()
  if (!data.session) throw new Error("Please sign in first.")
  const response = await fetch(`/api/${endpoint}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ...options, currency }),
  })
  const body = await response.json().catch(() => ({})) as { url?: string; error?: string }
  if (!body.url) throw new Error(body.error ?? "Billing could not be opened.")
  window.location.assign(body.url)
}
