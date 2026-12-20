import assert from "node:assert/strict"
import { accountLink, isSignup, returnPath, signupPaths, expiredEmailPath, emailRedirectTo } from "../src/lib/accountLinks.ts"

for (const language of ["en", "tr"]) {
  for (const signup of [true, false]) {
    const origin = "https://www.surveytool.io"
    const next = "/tools/pavement-conformance"
    const url = new URL(accountLink(signup ? "signup" : "signin", language, next), origin)
    assert.equal(url.origin, origin)
    assert.equal(url.searchParams.get("lang"), language)
    assert.equal(url.searchParams.get("next"), next)
    assert.equal(isSignup(url.pathname, url.searchParams), signup)
    const reloaded = new URL(url.href)
    assert.equal(isSignup(reloaded.pathname, reloaded.searchParams), signup)
    const switched = new URL(accountLink(signup ? "signin" : "signup", language, url.searchParams.get("next")), origin)
    assert.equal(isSignup(switched.pathname, switched.searchParams), !signup)
    assert.equal(switched.searchParams.get("next"), next)
  }
}
for (const alias of signupPaths) assert.equal(isSignup(alias + "/", new URLSearchParams()), true)
for (const input of [null, "", "/auth", "/register", "/signup", "https://example.invalid", "//example.invalid"])
  assert.equal(returnPath(input), "/dashboard")
assert.equal(returnPath("/tools/landxml-viewer?lang=tr"), "/tools/landxml-viewer?lang=tr")
assert.equal(emailRedirectTo, "https://www.surveytool.io/dashboard")
const failure = "error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired&sb="
for (const lang of ["tr", "en"]) {
  assert.equal(accountLink("resend", lang), "/auth?mode=resend&lang=" + lang)
  const expected = "/auth?mode=resend&reason=expired&lang=" + lang
  assert.equal(expiredEmailPath({ search: "?lang=" + lang, hash: "#" + failure }), expected)
  assert.equal(expiredEmailPath({ search: "?" + failure + "&lang=" + lang, hash: "" }), expected)
}
assert.equal(expiredEmailPath({ search: "", hash: "#" + failure }), "/auth?mode=resend&reason=expired")
for (const hash of ["#tools", "#access_token=sample&type=signup", "#error=access_denied", ""])
  assert.equal(expiredEmailPath({ search: "?lang=tr", hash }), null)
console.log("PASS · signup, sign-in, clean expired links, resend, successful callbacks and local return paths")
