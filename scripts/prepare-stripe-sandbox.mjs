// Run from the repository root with STRIPE_SECRET_KEY supplied by a secret store.
// Uses stable lookup keys so that a second run reuses existing sandbox prices.
import Stripe from "stripe"

const key = process.env.STRIPE_SECRET_KEY
if (!/^(sk|rk)_test_/.test(key ?? "") || process.env.VERCEL_ENV === "production") {
  throw new Error("Use a Stripe sandbox key outside production.")
}
const stripe = new Stripe(key)
const product = "surveytool_pro_sandbox_v1"
for (const interval of ["month", "year"]) {
  const lookup_key = product + "_" + interval
  const factor = interval === "month" ? 1 : 10
  const usd = 1900 * factor
  const nzd = 3500 * factor
  const found = await stripe.prices.list({ lookup_keys: [lookup_key], expand: ["data.currency_options"] })
  let price = found.data[0]
  if (!price) {
    try {
      await stripe.products.retrieve(product)
    } catch (error) {
      if (error.code !== "resource_missing") throw error
      await stripe.products.create({ id: product, name: "SurveyTool Pro" }, { idempotencyKey: product })
    }
    price = await stripe.prices.create({
      product, lookup_key, currency: "usd", unit_amount: usd,
      currency_options: { nzd: { unit_amount: nzd } }, recurring: { interval },
      expand: ["currency_options"],
    }, { idempotencyKey: lookup_key })
  }
  if (price.livemode || !price.active || price.product !== product || price.currency !== "usd" ||
      price.unit_amount !== usd || price.currency_options?.nzd?.unit_amount !== nzd ||
      price.recurring?.interval !== interval || price.recurring?.interval_count !== 1) {
    throw new Error("Unexpected sandbox price for " + interval)
  }
  console.log("STRIPE_PRO_" + interval.toUpperCase() + "LY_PRICE_ID=" + price.id)
}
