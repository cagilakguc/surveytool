import type { VercelRequest, VercelResponse } from "@vercel/node"
import { HttpError, authenticatedUser, safeReturnPath, sendError, serverClients, siteOrigin } from "./_lib.js"

const TRIAL_DAYS = 7

function priceFor(interval: unknown) {
  const price = interval === "year"
    ? process.env.STRIPE_PRO_YEARLY_PRICE_ID
    : process.env.STRIPE_PRO_MONTHLY_PRICE_ID ?? process.env.STRIPE_PRO_PRICE_ID
  if (!price) throw new HttpError(503, "This plan is not available yet. Please try again later.")
  return price
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." })
  try {
    const body = (typeof req.body === "object" && req.body) ? req.body as Record<string, unknown> : {}
    if (process.env.VITE_BILLING_ENABLED !== "true") throw new HttpError(503, "Subscriptions are closed.")
    const { interval, currency } = body
    if ((interval !== "month" && interval !== "year") || (currency !== "usd" && currency !== "nzd")) {
      throw new HttpError(400, "Please refresh and choose a valid plan.")
    }
    const price = priceFor(interval)
    const returnPath = safeReturnPath(body.returnPath)
    const user = await authenticatedUser(req)
    const { stripe, supabase } = serverClients()

    // One subscription per account: send existing subscribers to the billing portal instead.
    const { data: existing, error: subscriptionError } = await supabase.from("subscriptions").select("status").eq("user_id", user.id).maybeSingle()
    if (subscriptionError) throw subscriptionError
    if (existing && ["active", "trialing", "past_due"].includes(existing.status)) {
      throw new HttpError(409, "You already have SurveyTool Pro. Use Manage billing on your dashboard to change plan.")
    }

    const rate = await stripe.prices.retrieve(price, { expand: ["currency_options"] })
    const expected = (currency === "nzd" ? 3500 : 1900) * (interval === "year" ? 10 : 1)
    const amount = rate.currency === currency ? rate.unit_amount : rate.currency_options?.[currency]?.unit_amount
    if (!rate.active || rate.recurring?.interval !== interval || rate.recurring.interval_count !== 1 || amount !== expected) {
      throw new HttpError(503, "The advertised price is unavailable. Please try again later.")
    }
    const { data: profile, error: profileError } = await supabase.from("profiles").select("stripe_customer_id").eq("id", user.id).single()
    if (profileError || !profile) throw new HttpError(503, "Account unavailable.")
    let customer = profile?.stripe_customer_id as string | null | undefined
    if (!customer) {
      const created = await stripe.customers.create({ email: user.email, metadata: { user_id: user.id } })
      customer = created.id
      const saved = await supabase.from("profiles").update({ stripe_customer_id: customer }).eq("id", user.id)
      if (saved.error) throw saved.error
    }

    const origin = siteOrigin(req)
    const session = await stripe.checkout.sessions.create({
      customer,
      mode: "subscription",
      currency,
      line_items: [{ price, quantity: 1 }],
      allow_promotion_codes: true,
      success_url: `${origin}${returnPath}?upgrade=success`,
      cancel_url: `${origin}${returnPath}?upgrade=cancelled`,
      client_reference_id: user.id,
      metadata: { user_id: user.id },
      subscription_data: {
        metadata: { user_id: user.id },
        // The free week is only for accounts that have never subscribed before.
        ...(existing ? {} : { trial_period_days: TRIAL_DAYS }),
      },
    })
    return res.status(200).json({ url: session.url })
  } catch (error) { return sendError(res, error, "Checkout could not be started. Please try again.") }
}
