export const signupPaths = ["/signup", "/sign-up", "/register"] as const

// Keep this exact URL in Supabase Auth > URL Configuration > Redirect URLs.
// A link opened on another device cannot rely on the original tab's state.
export const emailRedirectTo = "https://www.surveytool.io/dashboard"

// Only handle failed email verification here. Leave successful callbacks
// (including their fragments) completely untouched for the Supabase client.
export function expiredEmailPath({ search, hash }: Pick<Location, "search" | "hash">) {
  const query = new URLSearchParams(search)
  const fragment = new URLSearchParams(hash.slice(1))
  if (![fragment, query].some(params => params.get("error_code") === "otp_expired")) return null
  const lang = query.get("lang")
  const base = "/auth?mode=resend&reason=expired"
  return lang === "tr" || lang === "en" ? base + "&lang=" + lang : base
}

export function isSignup(pathname: string, params: URLSearchParams) {
  const path = pathname.toLowerCase().replace(/\/+$/, "")
  return signupPaths.some(alias => alias === path) || params.get("mode") === "signup"
}

// The account page is shareable. Only carry its language and local return path.
export function returnPath(value: string | null) {
  if (!value?.startsWith("/") || value.startsWith("//") || value.includes("\\") || Array.from(value).some(c => c.charCodeAt(0) < 32)) return "/dashboard"
  const url = new URL(value, "https://www.surveytool.io")
  if (url.origin !== "https://www.surveytool.io" || url.pathname.startsWith("//")) return "/dashboard"
  const path = url.pathname.toLowerCase().replace(/\/+$/, "")
  if (path === "/auth" || signupPaths.some(alias => alias === path)) return "/dashboard"
  return url.pathname + url.search + url.hash
}

export type AccountMode = "signup" | "signin" | "resend"

export function accountLink(mode: AccountMode, language: "en" | "tr", next?: string | null) {
  const params = new URLSearchParams()
  if (mode !== "signin") params.set("mode", mode)
  params.set("lang", language)
  if (next) params.set("next", returnPath(next))
  return "/auth?" + params.toString()
}
