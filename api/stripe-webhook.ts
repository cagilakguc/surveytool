import type { VercelRequest, VercelResponse } from "@vercel/node"
import type Stripe from "stripe"
import { serverClients } from "./_lib.js"

export const config = { api: { bodyParser: false } }

const PRO_STATUSES = ["active", "trialing", "past_due"]

async function rawBody(req: VercelRequest) { const chunks: Buffer[] = []; for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)); return Buffer.concat(chunks) }

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return res.status(405).end()
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  const signature = req.headers["stripe-signature"]
  if (!secret || !signature || Array.isArray(signature)) return res.status(400).json({ error: "Webhook configuration is incomplete." })

  let event: Stripe.Event
  let clients: ReturnType<typeof serverClients>
  try {
    clients = serverClients()
    event = clients.stripe.webhooks.constructEvent(await rawBody(req), signature, secret)
  } catch (error) {
    return res.status(400).json({ error: error instanceof Error ? error.message : "Invalid webhook." })
  }

  try {
    if (event.type.startsWith("customer.subscription.")) {
      const { supabase } = clients
      const subscription = event.data.object as Stripe.Subscription
      const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id
      let userId: string | undefined = subscription.metadata.user_id
      if (!userId) { const { data } = await supabase.from("profiles").select("id").eq("stripe_customer_id", customerId).maybeSingle(); userId = data?.id }
      if (!userId) return res.status(200).json({ received: true, ignored: "unknown customer" })

      // Ignore late events about an old subscription when the account already has a different, current one.
      const { data: stored } = await supabase.from("subscriptions").select("stripe_subscription_id, status").eq("user_id", userId).maybeSingle()
      const isPro = PRO_STATUSES.includes(subscription.status)
      if (stored && stored.stripe_subscription_id !== subscription.id && PRO_STATUSES.includes(stored.status) && !isPro) {
        return res.status(200).json({ received: true, ignored: "stale subscription" })
      }

      const periodEnd = subscription.items.data[0]?.current_period_end
      const now = new Date().toISOString()
      const saved = await supabase.from("subscriptions").upsert({ user_id: userId, stripe_customer_id: customerId, stripe_subscription_id: subscription.id, status: subscription.status, current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null, updated_at: now })
      if (saved.error) throw saved.error
      const updated = await supabase.from("profiles").update({ plan: isPro ? "pro" : "free", updated_at: now }).eq("id", userId)
      if (updated.error) throw updated.error
    }
    return res.status(200).json({ received: true })
  } catch (error) {
    console.error(error)
    // 500 makes Stripe retry the event later.
    return res.status(500).json({ error: "Webhook processing failed." })
  }
}
