// Neither the model nor the prompt may change the confirmed surface, limits or datum.
export const views = ["review", "all", "fail", "high", "low", "unassessed", "outside"] as const
export type ReviewView = (typeof views)[number]
export function isView(value: unknown): value is ReviewView {
  return typeof value === "string" && (views as readonly string[]).includes(value)
}
export function parseView(input: unknown): ReviewView | null {
  if (!input || typeof input !== "object" || Object.keys(input).length !== 1 || !("view" in input)) return null
  return isView(input.view) ? input.view : null
}
export function validAgentText(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 190 &&
    /^[\p{L} ?!.,'’-]+$/u.test(value) && /\p{L}/u.test(value)
}
function normalise(value: string) {
  return value.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ı","i")
    .replace(/[?!.,]+$/g,"").replace(/\s+/g," ")
}
const phrases: Record<ReviewView, string[]> = {
  review: ["check levels","review levels","check as-built vs fsl","check asbuilt vs fsl","compare levels","check fsl","check points","show points to review","kotlari kontrol et","kot kontrolu yap","kontrol et","kontrol edilecek noktalari goster","kotlari karsilastir"],
  all: ["show all","show all points","all points","all","tum noktalari goster","hepsini goster","tum noktalar"],
  fail: ["show failed points","show out of tolerance points","show failures","show fails","failed points","fail","tolerans disindakileri goster","tolerans disi noktalari goster","tolerans disi","tolerans disindaki noktalari goster"],
  high: ["show high points","high points","high","yuksek noktalari goster","yuksekler","yuksek","yuksek olanlari goster"],
  low: ["show low points","low points","low","dusuk noktalari goster","dusukler","dusuk","dusuk olanlari goster"],
  unassessed: ["unassessed","show unassessed points","unassessed points","degerlendirilemeyenleri goster","degerlendirilemeyenler","degerlendirilemeyen noktalari goster"],
  outside: ["outside","show outside points","outside the tin","show points outside the tin","yuzey disindaki noktalari goster","yuzey disindakileri goster","yuzey disi"],
}
export function localView(input: string, lower?: number, upper?: number): ReviewView | null {
  // A numeric prompt is local-only and must match both limits explicitly shown in the UI.
  const original = normalise(input)
  const tolerance = /(?:±|\+\/-)\s*(\d+(?:[.,]\d+)?)\s*mm/u.exec(original)
  if (tolerance) {
    const mm = Number(tolerance[1].replace(",","."))
    if (!Number.isFinite(mm) || lower !== -mm || upper !== mm) return null
    const remaining = original.replace(tolerance[0],"").replace(/\s+/g," ").trim()
    if (["","check levels at","check levels","tolerans uygula","toleransla kontrol et","ile kontrol et","kotlari kontrol et","ile kotlari kontrol et"].includes(remaining)) return "review"
    return null
  }
  const text = original.replace(/^(?:please |sadece |yalnizca )/,"").replace(/^show (?:only |me )/,"show ")
  return views.find(view => phrases[view].includes(text)) ?? null
}
