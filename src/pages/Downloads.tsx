import { useTranslation } from "../i18n/language"
import { Link } from "react-router-dom"
import { ArrowLeft, Download, ExternalLink, WifiOff } from "lucide-react"
import Navbar from "../components/Navbar"
import Footer from "../components/Footer"
import PageSeo from "../components/PageSeo"

type DownloadItem = {
  title: string
  file: string
  fileName: string
  summary: string
  details: string[]
  steps: string[]
}

const downloads: DownloadItem[] = [
  {
    title: "Auto Resection",
    file: "/downloads/auto-resection.html",
    fileName: "auto-resection.html",
    summary:
      "Identify which control points you are looking at by measuring them. Enter HA, VA and SD to a few prisms from a temporary station and the tool matches them against your control list, then gives the point names, an approximate station position and residuals.",
    details: [
      "Works on any data collector or phone with a browser, including Trimble TSC5 controllers without the Auto Resection feature.",
      "Single HTML file. Runs fully offline once downloaded; nothing is uploaded.",
      "Control list from CSV or TXT with selectable columns. Angles in DMS, decimal degrees or gons.",
      "Measure at least three targets with distances for a reliable match.",
    ],
    steps: [
      "Download the file and copy it to the controller (USB, email or cloud).",
      "Open it with Chrome from the file manager and add it to the home screen.",
      "Load your control points once; they stay on the device.",
      "In the field, set up on a temporary station, measure visible prisms and enter the readings.",
      "Use the matched point names for a normal resection in your field software.",
    ],
  },
]

export default function Downloads() {
  const tr = useTranslation()
  return (
    <div className="relative z-10 min-h-screen">
      <PageSeo
        title={tr("Downloads | Offline Surveying Tools for Data Collectors")}
        description={tr("Download standalone offline surveying tools for field controllers and phones, including Auto Resection to identify control points from measurements.")}
        canonicalUrl="https://www.surveytool.io/downloads"
      />
      <Navbar />
      <section className="mx-auto max-w-4xl px-6 pb-20 pt-32 lg:px-8">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> {tr("Back to tools")}
        </Link>
        <h1 className="mt-6 text-4xl font-bold tracking-tight">{tr("Downloads")}</h1>
        <p className="mt-4 max-w-2xl leading-7 text-slate-300">
          {tr("Standalone field tools you can keep on a data collector or phone. Each one is a single file that works without an internet connection, or you can open it online from this page.")}
        </p>

        <div className="mt-10 space-y-6">
          {downloads.map((item) => (
            <article key={item.file} className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 sm:p-8">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-2xl font-semibold">{tr(item.title)}</h2>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300/30 px-3 py-1 text-xs text-emerald-200">
                  <WifiOff className="h-3.5 w-3.5" /> {tr("Works offline")}
                </span>
              </div>
              <p className="mt-4 leading-7 text-slate-300">{tr(item.summary)}</p>
              <ul className="mt-4 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-400">
                {item.details.map((line) => <li key={line}>{tr(line)}</li>)}
              </ul>
              <div className="mt-6 flex flex-wrap gap-3">
                <a
                  href={item.file}
                  download={item.fileName}
                  className="inline-flex items-center gap-2 rounded-full bg-cyan-400 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300"
                >
                  <Download className="h-4 w-4" /> {tr("Download")} {item.fileName}
                </a>
                <a
                  href={item.file}
                  target="_blank"
                  rel="noopener"
                  className="inline-flex items-center gap-2 rounded-full border border-cyan-300/40 px-5 py-2.5 text-sm font-semibold text-cyan-200 hover:bg-cyan-300/10"
                >
                  <ExternalLink className="h-4 w-4" /> {tr("Open online")}
                </a>
              </div>
              <h3 className="mt-8 text-sm font-semibold uppercase tracking-wider text-slate-400">{tr("Using it on a controller")}</h3>
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm leading-6 text-slate-300">
                {item.steps.map((line) => <li key={line}>{tr(line)}</li>)}
              </ol>
            </article>
          ))}
        </div>
      </section>
      <Footer />
    </div>
  )
}
