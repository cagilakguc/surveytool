import assert from "node:assert/strict"
import handler from "../api/linework-trial.ts"

const id = "12345678-1234-4234-8234-123456789012"
const metadata = { chat_trial_ends_at: 123 }
let plan = "free", writes = 0, now = 1800000000000
const start = now
const originalNow = Date.now, originalFetch = globalThis.fetch
Object.assign(process.env, {
  SUPABASE_URL: "https://trial.invalid",
  SUPABASE_SECRET_KEY: "fixture-admin",
})
Date.now = () => now
globalThis.fetch = async (url, opts) => {
  const path = new URL(url).pathname
  if (path === "/auth/v1/user") return Response.json({ id, app_metadata: metadata })
  if (path === "/rest/v1/profiles") return Response.json({ plan })
  assert.equal(path, "/auth/v1/admin/users/" + id)
  assert.equal(opts.method, "PUT")
  assert.equal(new Headers(opts.headers).get("apikey"), "fixture-admin")
  writes++
  Object.assign(metadata, JSON.parse(opts.body).app_metadata)
  return Response.json({ id, app_metadata: metadata })
}
async function request(method, auth = true) {
  const res = { setHeader() {}, status(n) { this.code = n; return this }, end() {}, json(data) { this.data = data } }
  await handler({ method, headers: auth ? { authorization: "Bearer fixture" } : {} }, res)
  return res
}
try {
  assert.equal((await request("POST", false)).code, 401)
  assert.equal((await request("GET")).data.access, "available")
  plan = "pro"
  assert.equal((await request("POST")).data.access, "pro")
  assert.equal(writes, 0)
  plan = "free"
  const result = await request("POST")
  assert.equal(result.data.end, start + 604800000)
  assert.equal(metadata.chat_trial_ends_at, 123)
  now = result.data.end - 1
  assert.equal((await request("GET")).data.remaining, 1)
  now++
  assert.equal((await request("POST")).data.access, "expired")
  assert.equal((await request("GET")).data.access, "expired")
  assert.equal(writes, 1)
  plan = "pro"
  assert.equal((await request("GET")).data.access, "pro")
  console.log("Linework trial checks passed")
} finally {
  Date.now = originalNow
  globalThis.fetch = originalFetch
}
