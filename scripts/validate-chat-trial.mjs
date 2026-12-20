import assert from "node:assert/strict"
import handler from "../api/survey-assistant.ts"

const id = "12345678-1234-4234-8234-123456789012"
const metadata = {}
let plan = "free", writes = 0, now = 1800000000000
const start = now
const originalNow = Date.now, originalFetch = globalThis.fetch
Object.assign(process.env, {
  VITE_SURVEY_ASSISTANT_ENABLED: "true", SUPABASE_URL: "https://trial.invalid",
  VITE_SUPABASE_PUBLISHABLE_KEY: "fixture", SUPABASE_SECRET_KEY: "fixture-admin",
  AI_GATEWAY_MODEL: "",
})
Date.now = () => now
globalThis.fetch = async (url, opts) => {
  const path = new URL(url).pathname
  if (path === "/auth/v1/user") return Response.json({ id, app_metadata: metadata })
  if (path === "/rest/v1/profiles") return Response.json([{ plan }])
  assert.equal(path, "/auth/v1/admin/users/" + id)
  assert.equal(opts.method, "PUT")
  assert.equal(new Headers(opts.headers).get("apikey"), "fixture-admin")
  writes++
  Object.assign(metadata, JSON.parse(opts.body).app_metadata)
  return Response.json({ id, app_metadata: metadata })
}
async function ask(auth = true, content = "How do I import CSV?") {
  const res = { status(n) { this.code = n; return this }, json(data) { this.data = data }, setHeader() {} }
  await handler({ method: "POST", headers: auth ? { authorization: "Bearer fixture" } : {},
    body: { messages: [{ role: "user", content }] } }, res)
  return res
}
try {
  assert.equal((await ask(false)).code, 401)
  assert.equal((await ask(true, " ")).code, 400)
  plan = "pro"
  assert.equal((await ask()).code, 200)
  assert.equal(writes, 0)
  plan = "free"
  const first = await ask()
  assert.equal(first.code, 200)
  assert.equal(first.data.trialEndsAt, start + 604800000)
  now = first.data.trialEndsAt - 1
  assert.equal((await ask()).code, 200)
  now++
  const expired = await ask()
  assert.equal(expired.code, 403)
  assert.equal(expired.data.code, "chat_trial_expired")
  plan = "pro"
  assert.equal((await ask()).code, 200)
  assert.equal(writes, 1)
  console.log("Chat trial checks passed")
} finally {
  Date.now = originalNow
  globalThis.fetch = originalFetch
}
