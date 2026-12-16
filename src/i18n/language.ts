import { useSyncExternalStore } from "react"
import { turkish } from "./tr"

type Language = "en" | "tr"
const key = "surveytool.locale"
const valid = (value: unknown): value is Language => value === "en" || value === "tr"
const listeners = new Set<() => void>()

function initial(): Language {
  if (typeof window === "undefined") return "en"
  const param = new URLSearchParams(location.search).get("lang")
  if (valid(param)) return param
  try {
    const saved = localStorage.getItem(key)
    if (valid(saved)) return saved
  } catch { /* Storage can be disabled. */ }
  return "en"
}

let language = initial()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function apply(next: Language) {
  language = next
  document.documentElement.lang = next
  try { localStorage.setItem(key, next) } catch { /* Keep session preference in memory. */ }
  listeners.forEach(listener => listener())
}

export function setLanguage(next: Language) {
  const url = new URL(location.href)
  url.searchParams.set("lang", next)
  history.replaceState(history.state, "", url)
  apply(next)
}

if (typeof window !== "undefined") {
  apply(language)
  window.addEventListener("popstate", () => apply(initial()))
}

export function useLanguage() {
  return useSyncExternalStore(subscribe, () => language, () => "en" as const)
}

function translate(message: string) {
  return Object.hasOwn(turkish, message) ? turkish[message] : message
}
const english = (message: string) => message
export function useTranslation() {
  return useLanguage() === "tr" ? translate : english
}
