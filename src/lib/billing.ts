import { supabase } from "./supabase"

/** The paywall stays off until VITE_BILLING_ENABLED=true is set in Vercel (after Stripe is configured). */
export const billingEnabled = import.meta.env.VITE_BILLING_ENABLED === "true"

export const TRIAL_DAYS = 7

export type BillingInterval = "month" | "year"

export const proPrices: Record<BillingInterval, { price: string; per: string; note?: string }> = {
  month: { price: "US$19", per: "month" },
  year: { price: "US$190", per: "year", note: "2 months free" },
}

/** Opens Stripe Checkout (new subscribers) or the Stripe billing portal (existing subscribers). */
export async function openBilling(endpoint: "create-checkout" | "customer-portal", options: { interval?: BillingInterval; returnPath?: string } = {}) {
  if (!supabase) throw new Error("Accounts are not configured yet.")
  const { data } = await supabase.auth.getSession()
  if (!data.session) throw new Error("Please sign in first.")
  const response = await fetch(`/api/${endpoint}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify(options),
  })
  const body = await response.json().catch(() => ({})) as { url?: string; error?: string }
  if (!body.url) throw new Error(body.error ?? "Billing could not be opened.")
  window.location.assign(body.url)
}
