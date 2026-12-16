import { setLanguage, useLanguage } from "../i18n/language"

export default function LanguageSwitch() {
  const language = useLanguage()
  return (
    <div role="group" aria-label={language === "tr" ? "Dil" : "Language"}
      className="inline-flex shrink-0 rounded-full border border-slate-600 bg-slate-950 p-0.5 text-xs font-semibold">
      {(["en", "tr"] as const).map(code => (
        <button type="button" key={code} lang={code} aria-pressed={language === code}
          title={code === "en" ? "English" : "Türkçe"} aria-label={code === "en" ? "English" : "Türkçe"}
          className={`min-h-8 min-w-9 cursor-pointer rounded-full px-2 focus-visible:outline-2 focus-visible:outline-white ${language === code ? "bg-cyan-300 text-slate-950" : "text-slate-300 hover:text-white"}`}
          onClick={() => setLanguage(code)}>{code.toUpperCase()}</button>
      ))}
    </div>
  )
}
