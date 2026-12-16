// Run with Node 24. Keep simulated requests entirely in memory.
import { registerHooks, stripTypeScriptTypes } from "node:module"
import { readFileSync } from "node:fs"
import assert from "node:assert/strict"
import { Readable } from "node:stream"

const read = path => readFileSync(new URL(path, import.meta.url), "utf8")
registerHooks({
  resolve(name, ctx, next) {
    if (name === "stripe" || name === "@supabase/supabase-js") return { url: "mock:" + name, shortCircuit: true }
    return next(name === "./_lib.js" ? "./_lib.ts" : name, ctx)
  },
  load(url, ctx, next) {
    if (url.startsWith("mock:")) return { format: "module", shortCircuit: true,
      source: "export default class Stripe { constructor(){return globalThis.stripe} } export function createClient(){return globalThis.db}" }
    if (url.endsWith(".ts")) return { format: "module", shortCircuit: true,
      source: stripTypeScriptTypes(readFileSync(new URL(url), "utf8"), {mode:"transform"}) }
    return next(url, ctx)
  },
})
const checkout = (await import("../api/create-checkout.ts")).default
const webhook = (await import("../api/stripe-webhook.ts")).default
const portal = (await import("../api/customer-portal.ts")).default
Object.assign(process.env, {
  STRIPE_SECRET_KEY:"sk_test_fake", STRIPE_WEBHOOK_SECRET:"fake", VERCEL_ENV:"preview",
  VITE_BILLING_ENABLED:"true", VERCEL_BRANCH_URL:"sandbox.example", SUPABASE_SECRET_KEY:"fake",
  SUPABASE_URL:"sandbox", VITE_SUPABASE_URL:"sandbox", BILLING_SANDBOX_SUPABASE_URL:"sandbox",
  STRIPE_PRO_MONTHLY_PRICE_ID:"month", STRIPE_PRO_YEARLY_PRICE_ID:"year",
})
let saved, session, status, live = false, wrong = false
const profile = {id:"user",stripe_customer_id:"cus",plan:"free"}
globalThis.db = {
  auth:{getUser:()=>({data:{user:profile}})},
  from(table) { return {
    select(){return this}, eq(){return this}, single:()=>({data:profile}),
    maybeSingle:()=>({data:saved}), upsert(row){saved=row;return {}},
    update(row){assert.equal(table,"profiles");Object.assign(profile,row);return this},
  } },
}
globalThis.stripe = {
  prices:{retrieve(interval){
    const factor = interval === "year" ? 10 : 1
    return {active:true,recurring:{interval,interval_count:1},currency:"usd",unit_amount:1900*factor,
      currency_options:{nzd:{unit_amount: wrong ? 1 : 3500*factor}}}
  }},
  checkout:{sessions:{create(params){session=params;return {url:"test"}}}},
  billingPortal:{sessions:{create(params){return {url:params.return_url}}}},
  webhooks:{constructEvent:()=>({livemode:live,type:"customer.subscription.updated",data:{object:{id:"sub"}}})},
  subscriptions:{retrieve:()=>({id:"sub",customer:"cus",metadata:{user_id:"user"},status,items:{data:[{price:{id:"month"}}]}})},
}
async function call(handler,body={},expected=200) {
  const req=Object.assign(Readable.from(["test"]),{method:"POST",body,headers:{authorization:"Bearer fake","stripe-signature":"test"}})
  return handler(req,{status(code){assert.equal(code,expected);return this},json:x=>x,end(){}})
}
for (const interval of ["month","year"]) for (const currency of ["nzd","usd"]) {
  await call(checkout,{interval,currency})
  assert.equal(session.currency,currency)
  assert.equal(session.line_items[0].price,interval)
  assert.equal(session.subscription_data.trial_period_days,7)
  assert.equal(session.success_url,"https://sandbox.example/dashboard?upgrade=success")
}
const plan = {interval:"month",currency:"nzd"}
await call(checkout,{...plan,currency:"eur"},400)
wrong=true
await call(checkout,plan,503)
wrong=false
process.env.STRIPE_SECRET_KEY="sk_live_fake"
await call(checkout,plan,503)
process.env.STRIPE_SECRET_KEY="sk_test_fake"
live=true
await call(webhook,{},400)
live=false
for (status of ["trialing","active","canceled"]) {
  await call(webhook)
  assert.equal(profile.plan,status==="canceled"?"free":"pro")
  if (status!=="canceled") await call(checkout,plan,409)
}
await call(checkout,plan)
assert.equal(session.subscription_data.trial_period_days,undefined)
assert.equal((await call(portal)).url,"https://sandbox.example/dashboard")
assert.match(read("../src/App.tsx"),/path="\/downloads" element=\{<Suspense/)
assert.match(read("../src/pages/Downloads.tsx"),/auto-resection.html/)
console.log("Billing simulations passed")
