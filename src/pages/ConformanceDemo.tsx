import { useState } from "react"
import { Link } from "react-router-dom"
import { ArrowRight, Download, RotateCcw } from "lucide-react"
import Navbar from "../components/Navbar"
import PageSeo from "../components/PageSeo"
import ConformanceAgent from "../components/ConformanceAgent"
import { useLanguage } from "../i18n/language"
import { checkPavementDesign } from "../lib/pavementDesign"
import type { PavementDesignResult } from "../lib/pavementDesign"
import { parseLandXml } from "../lib/landxml"
import { parseDelimited } from "../lib/surveyPoints"
import { downloadReportBlob } from "../lib/surveyReports"
import { trackToolAction } from "../lib/toolUsage"
import csv from "../examples/asbuilt-demo.csv?raw"
import xml from "../examples/road-demo.xml?raw"

// This public page accepts only the two bundled, synthetic files.
const { points } = parseDelimited(csv, "asbuilt-demo.csv")
const { surfaces, alignments } = parseLandXml(xml, "road-demo.xml")
const swatches: Record<string, string> = { HIGH: "#ffbf61", LOW: "#ff868d", PASS: "#48e3c6", OUTSIDE: "#c5cfe0" }
const action = "inline-flex cursor-pointer items-center gap-1.5 text-sm font-medium text-cyan-200 underline-offset-4 hover:underline"

function RoadPlan({ result, tr }: { result: PavementDesignResult | null; tr: boolean }) {
  return <figure className="mb-4 rounded-2xl border border-white/10 bg-slate-950/50 px-3 py-3 sm:px-6 sm:py-4">
    <figcaption className="flex items-center justify-between text-xs text-slate-300">
      <span className="font-semibold text-slate-100">MC01 · 60 m</span>
      {tr ? "Plan görünümü" : "Plan view"}
    </figcaption>
    <svg className="mt-1 w-full" viewBox="0 0 650 178" role="img"
      aria-label={tr ? "İki üçgenli proje yüzeyinde 17 nokta, dışında bir nokta." : "Seventeen points on the two-triangle surface. One point outside."}>
      <rect x="25" y="32" width="600" height="100" fill="#122d41" stroke="#64cadd" strokeWidth="1.4" rx="1" />
      <path d="M25 132 L625 32" stroke="#286078" />
      <path d="M25 82 H625" stroke="#90bdcb" strokeDasharray="8 7"/>
      {[0,10,20,30,40,50,60].map(m=><g key={m} transform={`translate(${25+m*10},0)`}>
        <text x="0" y="18" textAnchor="middle" fill="#afc6d8" fontSize="17">{1200+m}</text>
        <path d="M0 26 V32 M0 132 V138" stroke="#75a9bc"/>
      </g>)}
      {points.map((p,i)=>{
        const row = result?.rows[i]
        const colour = row ? swatches[row.status] : "#abe6fd"
        const label = row ? (row.differenceMm === null ? "—" : (row.differenceMm > 0 ? "+" : "") + Math.round(row.differenceMm)) : p.id
        const x = 25 + (p.easting - 1000) * 10, y = 82 - (p.northing - 5000) * 10
        return <g key={p.id} transform={`translate(${x},${y})`}>
          <title>{p.id} · {row ? row.status + " " + label + (row.differenceMm === null ? "" : " mm") : p.elevation.toFixed(3) + " m"}</title>
          <rect x="-28" y="-13" width="56" height="26" rx="7" stroke={colour} strokeOpacity={row && row.status !== "PASS" ? 1 : .28} fill="#071c2b"/>
          <text y="7" textAnchor="middle" fill={colour} fontSize="20" fontWeight="600">{label}</text>
        </g>
      })}
      <text x="25" y="159" fill="#afc6d8" fontSize="18">{result ? (tr ? "Ölçülen kot − FSL (mm)" : "As-built − FSL (mm)") : (tr ? "Nokta numarası" : "Point ID")}</text>
    </svg>
  </figure>
}

export default function ConformanceDemo() {
  const tr = useLanguage() === "tr"
  const t = (en: string, turkish: string) => tr ? turkish : en
  const [result, setResult] = useState<PavementDesignResult | null>(null)
  const [iteration, setIteration] = useState(0)
  function run() {
    setResult(checkPavementDesign({points, alignment:alignments[0], surface:surfaces[0], lowerMm:-10, upperMm:10}))
    trackToolAction("pavement","demo_open",{source:"demo"})
  }
  return <>
    <PageSeo title={t("As-built vs LandXML level check | SurveyTool.io", "LandXML ile kot kontrolü | SurveyTool.io")}
      description={t("Compare 18 sample road survey points with a LandXML surface. Inspect chainages, offsets and level differences, then export a CSV.", "18 örnek yol ölçüsünü LandXML proje yüzeyiyle karşılaştır. Kilometrajı, ofseti ve kot farkını incele, CSV indir.")}
      canonicalUrl="https://www.surveytool.io/conformance-demo"/>
    <Navbar />
    <div className="relative z-10 mx-auto max-w-3xl px-4 pt-28 pb-44 sm:px-8 sm:pt-32">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-[.15em] text-cyan-300">{t("Road survey · Free demo","Yol ölçümü · Ücretsiz demo")}</p>
        {result && <button type="button" className={action} onClick={()=>{setResult(null);setIteration(v=>v+1)}}><RotateCcw size={14}/>{t("Reset","Başa dön")}</button>}
      </div>
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("Which points need a second look?", "Hangi noktaları tekrar kontrol ederdin?")}</h1>
      <p className="mt-3 mb-5 text-base leading-6 text-slate-300">{t("Compare 18 sample points with a LandXML surface at ±10 mm. No sign-in or upload.", "18 örnek ölçüyü LandXML proje yüzeyiyle ±10 mm toleransta karşılaştır. Giriş yapmadan, dosya yüklemeden dene.")}</p>
      <RoadPlan tr={tr} result={result}/>
      <ConformanceAgent key={iteration} tr={tr} ready busy={false} scope={t("Sample road · FSL","Örnek yol · FSL")} lower={-10} upper={10} result={result}
        onRun={run} onExport={()=>trackToolAction("pavement","export_prepared",{source:"demo",format:"csv"})}/>
      {result && <div className="mt-5 rounded-xl border-l-2 border-amber-300 bg-amber-300/5 p-4 text-sm leading-6 text-slate-200">
        <strong>{t("Why is P18 separate?", "P18 neden ayrı?")}</strong>{" "}
        {t("It sits 2 m beyond the surface edge. Check coverage before asking the crew to remeasure it. Choose “Out of tolerance” to download just P06, P11 and P13.", "Nokta, yüzey sınırının 2 m dışında. Yeniden ölçüm istemeden önce yüzey kapsamını kontrol et. Sadece P06, P11 ve P13’ü indirmek için “Tolerans dışı” filtresini seç.")}
      </div>}
      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Link to="/tools/pavement-conformance" className="inline-flex items-center gap-2 rounded-full bg-cyan-300 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-cyan-200">
          {t("Check your own files","Kendi dosyalarını kontrol et")} <ArrowRight size={17}/>
        </Link>
        <Link className={action} to="/help">{t("Suggest an improvement","Görüşünü paylaş")}</Link>
      </div>
      <p className="mt-6 text-sm leading-6 text-slate-400">{t("The example uses synthetic survey data and preset commands. In the full tool, set the limits from your job specification. Signed-in users can also ask AI to suggest a filter.", "Demoda temsili ölçüler ve hazır komutlar kullanılır. Asıl araçta toleransı proje şartnamene göre gir. Giriş yaptıktan sonra AI’dan filtre önerisi de isteyebilirsin.")}</p>
      <div className="mt-3 flex flex-wrap gap-5">
        <button className={action} type="button" onClick={()=>downloadReportBlob(csv,"text/csv","asbuilt-demo.csv")}><Download size={15}/> {t("Sample CSV","Örnek CSV")}</button>
        <button className={action} type="button" onClick={()=>downloadReportBlob(xml,"application/xml","road-demo.xml")}><Download size={15}/> {t("Sample LandXML","Örnek LandXML")}</button>
      </div>
    </div>
  </>
}
