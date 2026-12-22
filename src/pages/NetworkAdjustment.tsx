import { useTranslation } from "../i18n/language"
import { useLanguage, setLanguage } from "../i18n/language"
import { useMemo, useState } from "react"
import type { ChangeEvent } from "react"
import { Link } from "react-router-dom"
import { ArrowLeft, Download, Sigma, Upload } from "lucide-react"

import PageSeo from "../components/PageSeo"
import { adjustNetwork } from "../lib/networkAdjustment"
import type { InstrumentPrecision, NetworkAdjustmentResult } from "../lib/networkAdjustment"
import {
  buildClosureInput,
  buildNetworkInput,
  parseAliases,
  parseCoordinateTable,
} from "../lib/networkFromRaw"
import type { BuiltNetwork } from "../lib/networkFromRaw"
import { preAnalyse } from "../lib/networkPreAnalysis"
import type { PreAnalysis } from "../lib/networkPreAnalysis"
import { parseStarnetRaw } from "../lib/starnetRaw"
import type { RawTraverse } from "../lib/starnetRaw"
import { parseJobXmlObservations } from "../lib/jobXmlObservations"
import type { ObservationData } from "../lib/observationModel"
import { approximatePoints, mergeCoordinates, networkFromJobXml } from "../lib/networkFromJobXml"
import { buildTraverseChain } from "../lib/traverseChain"
import { parseRawCsv, pairsToCsv, readingsToCsv } from "../lib/rawCsv"
import { checkTraverseClosure } from "../lib/traverseClosure"
import type { TraverseClosureResult } from "../lib/traverseClosure"



const copy = {
  en: {
    back: "Back to tools",
    title: "Network Adjustment (3D)",
    intro:
      "Adjust a total-station network from a Leica or Trimble raw traverse file. Heights are included. Every reading is checked and can be left out on its own. Calculations run in your browser; no data is uploaded.",
    disclaimer:
      "Results are for checking and must be reviewed by a qualified surveyor before use in design or construction decisions.",
    language: "Language",
    rawFile: "Raw traverse file (.txt Starnet, .csv or .jxl field book)",
    jxlChain: "Detected traverse chain",
    jxlChainClosed: "closed",
    jxlChainOpen: "open",
    jxlClosureNote: "Traverse closure is not run from a field book yet. Use a raw traverse file for closure.",
    csvHint:
      "CSV columns: setup, target, hz, vz, sd, hi, ht (required); face, ppm (optional). Angles in gon, distances in metres. Comma or semicolon separated.",
    downloadReadings: "Download readings (CSV)",
    downloadPairs: "Download averaged pairs (CSV)",
    orPaste: "or paste the raw text",
    loaded: "Loaded",
    coordinates: "Coordinates (id, easting, northing, elevation, fixed)",
    coordinatesHint: "Fixed: XYZ, XY, Z, or blank for free. Header line is optional. Points that are not listed are added automatically.",
    aliases: "Name aliases (RAW = NAME, one per line)",
    aliasesHint: "Use this when the same physical point is written under two names.",
    excluded: "Excluded setups (comma separated)",
    instrument: "Instrument",
    angleSigma: "Angle σ (arc-seconds)",
    distanceConstant: "Distance constant (mm)",
    distancePpm: "Distance ppm",
    zenithSigma: "Zenith σ (arc-seconds)",
    zenithNote: "Enter the zenith σ separately. STAR*NET uses 1 mgon for zenith, which is 3.24 arc-seconds.",
    outlier: "Outlier threshold (|w|)",
    precisionMin: "Minimum traverse precision (1 : n)",
    traverse: "Traverse closure check",
    traverseEnabled: "Run traverse closure",
    sequence: "Station sequence: start, intermediate stations, end",
    startBack: "Start backsight point",
    endBack: "End backsight point",
    run: "Run adjustment",
    summary: "Summary",
    observations: "Observations",
    unknowns: "Unknowns",
    dof: "Degrees of freedom",
    sigma0: "A-posteriori σ0",
    flagged: "Flagged observations",
    points: "Adjusted points",
    point: "Point",
    easting: "Easting (m)",
    northing: "Northing (m)",
    elevation: "Elevation (m)",
    sE: "σE (m)",
    sN: "σN (m)",
    sH: "σH (m)",
    observationTable: "Observation residuals",
    index: "#",
    kind: "Type",
    residual: "Residual",
    stdDev: "σ",
    standardized: "w",
    redundancy: "r",
    flag: "Flag",
    yes: "Check",
    closure: "Traverse closure",
    linear: "Linear misclosure (m)",
    perimeter: "Perimeter (m)",
    precision: "Precision",
    angular: "Angular misclosure (arc-sec)",
    tolerance: "Tolerance (arc-sec)",
    ok: "OK",
    warn: "Check",
    qc: "Data checks",
    dropped: "Dropped from adjustment",
    headerAnomalies: "Header lines with a 1.00 correction",
    unpaired: "Setups with unequal face counts",
    skipped: "Unrecognised lines",
    download: "Download adjusted points (CSV)",
    errorTitle: "Could not run",
    warningsTitle: "Warnings",
    showingFirst: "Showing the first 300 observations.",
    none: "None",
    model: "Model",
    refraction: "Earth curvature and refraction",
    refractionK: "Refraction coefficient k",
    centeringInstrument: "Instrument centring (mm)",
    centeringTarget: "Target centring (mm)",
    heightSigma: "HI / HT measurement σ (mm)",
    method: "Estimation",
    methodRobust: "Robust (Danish), recommended",
    methodClassic: "Classic least squares",
    modelNote: "Every single reading is used. Each setup has its own Hz orientation, so repeated rounds and re-setups all count. Points missing from the coordinate table get approximate coordinates automatically; with no control at all, the first setup becomes a local datum.",
    globalTest: "Global test (χ², 95 %)",
    testPass: "Pass",
    testHigh: "Fail: worse than expected",
    testLow: "Pass: better than expected",
    preTitle: "Pre-check of repeated readings",
    preIntro: "Each line (setup → target) is compared with its own median before any adjustment. This finds wrong targets, reflectorless shots and wrongly recorded instrument or target heights.",
    preGross: "readings are more than 8σ from their line median.",
    preHeight: "reading groups have the same zenith angle but a different recorded HI/HT: the height record is probably wrong.",
    preRecip: "point pairs have forward, backward or repeated height differences outside tolerance.",
    preClean: "All repeated readings agree.",
    excludeGross: "Leave out gross readings",
    excludeGroup: "Leave out these zeniths",
    line: "Line",
    readings: "Readings",
    hzSpread: "Hz spread (″)",
    distSpread: "Distance spread (mm)",
    dhSpread: "ΔH spread (mm)",
    gross: "Gross readings",
    heightRecord: "Height record",
    heightRecordText: "gives a {d} mm different mark-to-mark ΔH than {ref}; the zenith differs by only {z} mm",
    heightRecordSuspect: ", recorded HI − HT differs by {r} mm → height record is probably wrong",
    recipTitle: "Forward, backward and repeated height differences",
    pair: "Point pair",
    distance: "Distance",
    groups: "Groups: ΔH first → second (m, count)",
    spread: "Spread (mm)",
    toleranceMm: "Tolerance (mm)",
    exceeds: "Exceeds",
    readingsTitle: "Readings: include, leave out, check",
    readingsIntro: "Untick Hz, V or SD to leave that part of a reading out; the adjustment runs again. w is the standardised residual, r the redundancy, f the robust weight.",
    show: "Show",
    showAuto: "Automatic",
    showAll: "All readings",
    showFlagged: "Only flagged",
    showOff: "Only left out",
    shownOf: "shown of",
    out: "left out",
    restoreAll: "Restore all readings",
    leaveOut: "Leave out",
    restore: "Restore",
    impactTitle: "What if a line is left out?",
    impactIntro: "Runs the adjustment once for every line (all its readings) left out or restored, with the current robust weights held. Shows how far the points move and how σ0 and the test change.",
    impactRun: "Run what-if analysis",
    impactBusy: "Calculating…",
    state: "Now",
    inside: "In",
    outside: "Out",
    maxW: "max |w|",
    shiftXY: "Max XY shift (mm)",
    shiftZ: "Max Z shift (mm)",
    newSigma0: "New σ0",
    newTest: "New test",
    newFlagged: "New flagged",
    cannotRemove: "Cannot leave out: part of the network would be undetermined",
    status: "Status",
    fixed: "Fixed",
    datum: "Local datum",
    auto: "Free (auto)",
    free: "Free",
    ellipse: "Ellipse a / b 95 % (mm)",
  },
  tr: {
    back: "Araçlara dön",
    title: "Ağ Dengelemesi (3B)",
    intro:
      "Leica veya Trimble ham poligon dosyasından total station ağını dengeleyin. Yükseklikler dahildir. Her okuma kontrol edilir ve tek başına dışarıda bırakılabilir. Hesaplar tarayıcınızda yapılır, veri yüklenmez.",
    disclaimer:
      "Sonuçlar kontrol amaçlıdır. Tasarım veya inşaat kararlarında kullanmadan önce yetkili bir surveyor tarafından incelenmelidir.",
    language: "Dil",
    rawFile: "Ham poligon dosyası (.txt Starnet, .csv veya .jxl saha defteri)",
    jxlChain: "Algılanan poligon zinciri",
    jxlChainClosed: "kapalı",
    jxlChainOpen: "açık",
    jxlClosureNote: "Saha defterinden poligon kapanış kontrolü henüz yapılmıyor. Kapanış için ham poligon dosyasını kullanın.",
    csvHint:
      "CSV sütunları: setup (istasyon), target (hedef), hz, vz, sd, hi, ht zorunlu; face (yüz), ppm isteğe bağlı. Açılar gon, mesafeler metre. Virgül veya noktalı virgülle ayrılabilir.",
    downloadReadings: "Ölçüleri indir (CSV)",
    downloadPairs: "Ortalama ölçüleri indir (CSV)",
    orPaste: "veya ham metni yapıştırın",
    loaded: "Yüklendi",
    coordinates: "Koordinatlar (id, doğu, kuzey, yükseklik, sabit)",
    coordinatesHint: "Sabit: XYZ, XY, Z; serbest için boş bırakın. Başlık satırı isteğe bağlıdır. Listede olmayan noktalar otomatik eklenir.",
    aliases: "Nokta adı eşlemesi (HAM = AD, her satırda bir tane)",
    aliasesHint: "Aynı noktanın iki farklı adla yazıldığı durumlarda kullanın.",
    excluded: "Dışlanacak kurulumlar (virgülle ayırın)",
    instrument: "Cihaz",
    angleSigma: "Açı σ (saniye)",
    distanceConstant: "Mesafe sabiti (mm)",
    distancePpm: "Mesafe ppm",
    zenithSigma: "Zenit σ (saniye)",
    zenithNote: "Zenit σ ayrıca girilir. STAR*NET zenit için 1 mgon kullanır, bu 3,24 saniyedir.",
    outlier: "Kaba hata eşiği (|w|)",
    precisionMin: "Minimum poligon hassasiyeti (1 : n)",
    traverse: "Poligon kapanış kontrolü",
    traverseEnabled: "Poligon kapanışını çalıştır",
    sequence: "İstasyon sırası: başlangıç, ara istasyonlar, bitiş",
    startBack: "Başlangıç geri nişan noktası",
    endBack: "Bitiş geri nişan noktası",
    run: "Dengelemeyi çalıştır",
    summary: "Özet",
    observations: "Gözlemler",
    unknowns: "Bilinmeyenler",
    dof: "Serbestlik derecesi",
    sigma0: "Sonsal σ0",
    flagged: "İşaretlenen gözlemler",
    points: "Dengelenmiş noktalar",
    point: "Nokta",
    easting: "Doğu (m)",
    northing: "Kuzey (m)",
    elevation: "Yükseklik (m)",
    sE: "σD (m)",
    sN: "σK (m)",
    sH: "σY (m)",
    observationTable: "Gözlem artıkları",
    index: "#",
    kind: "Tür",
    residual: "Artık",
    stdDev: "σ",
    standardized: "w",
    redundancy: "r",
    flag: "Durum",
    yes: "Kontrol",
    closure: "Poligon kapanışı",
    linear: "Doğrusal kapanma (m)",
    perimeter: "Çevre (m)",
    precision: "Hassasiyet",
    angular: "Açısal kapanma (saniye)",
    tolerance: "Tolerans (saniye)",
    ok: "Uygun",
    warn: "Kontrol",
    qc: "Veri kontrolleri",
    dropped: "Dengelemeden çıkarılanlar",
    headerAnomalies: "1.00 düzeltmesi içeren başlık satırları",
    unpaired: "Yüz sayıları eşit olmayan kurulumlar",
    skipped: "Tanınmayan satırlar",
    download: "Dengelenmiş noktaları indir (CSV)",
    errorTitle: "Çalıştırılamadı",
    warningsTitle: "Uyarılar",
    showingFirst: "İlk 300 gözlem gösteriliyor.",
    none: "Yok",
    model: "Model",
    refraction: "Yer eğriliği ve refraksiyon",
    refractionK: "Refraksiyon katsayısı k",
    centeringInstrument: "Alet merkezleme (mm)",
    centeringTarget: "Prizma merkezleme (mm)",
    heightSigma: "Alet / prizma yüksekliği σ (mm)",
    method: "Tahmin yöntemi",
    methodRobust: "Robust (Danimarka), önerilen",
    methodClassic: "Klasik en küçük kareler",
    modelNote: "Her okuma tek tek kullanılır. Her kurulumun kendi Hz oryantasyonu vardır; tekrarlı turlar ve yeniden kurulumlar da hesaba girer. Koordinat listesinde olmayan noktalara yaklaşık koordinat otomatik hesaplanır; hiç sabit nokta yoksa ilk kurulum yerel datum olur.",
    globalTest: "Global test (χ², %95)",
    testPass: "Geçti",
    testHigh: "Kaldı: beklenenden kötü",
    testLow: "Geçti: beklenenden iyi",
    preTitle: "Tekrarlı okumaların ön kontrolü",
    preIntro: "Dengelemeden önce her hattın (kurulum → hedef) okumaları kendi medyanıyla karşılaştırılır. Yanlış hedef, reflektörsüz ölçü ve yanlış kaydedilmiş alet ya da prizma yüksekliği burada görünür.",
    preGross: "okuma kendi hattının medyanından 8σ'dan fazla sapıyor.",
    preHeight: "okuma grubunda zenit açısı aynı ama kayıtlı HI/HT farklı: yükseklik kaydı büyük olasılıkla hatalı.",
    preRecip: "nokta çiftinde gidiş, dönüş ya da tekrar ΔH değerleri toleransı aşıyor.",
    preClean: "Bütün tekrarlı okumalar tutarlı.",
    excludeGross: "Kaba okumaları dışarı al",
    excludeGroup: "Bu zenitleri dışarı al",
    line: "Hat",
    readings: "Okuma",
    hzSpread: "Hz yayılımı (″)",
    distSpread: "Mesafe yayılımı (mm)",
    dhSpread: "ΔH yayılımı (mm)",
    gross: "Kaba okumalar",
    heightRecord: "Yükseklik kaydı",
    heightRecordText: "grubu {ref} grubuna göre {d} mm farklı ΔH veriyor; zenit farkı yalnızca {z} mm",
    heightRecordSuspect: ", kayıtlı HI − HT farkı {r} mm → yükseklik kaydı büyük olasılıkla hatalı",
    recipTitle: "Gidiş, dönüş ve tekrar ΔH kontrolü",
    pair: "Nokta çifti",
    distance: "Mesafe",
    groups: "Gruplar: ΔH ilk → ikinci (m, adet)",
    spread: "Yayılım (mm)",
    toleranceMm: "Tolerans (mm)",
    exceeds: "Aşıyor",
    readingsTitle: "Okumalar: ekle, çıkar, kontrol et",
    readingsIntro: "Bir okumanın o kısmını dışarıda bırakmak için Hz, V ya da SD kutusunu kaldırın; dengeleme yeniden çalışır. w standartlaştırılmış düzeltme, r redundans, f robust ağırlıktır.",
    show: "Göster",
    showAuto: "Otomatik",
    showAll: "Tüm okumalar",
    showFlagged: "Yalnız işaretliler",
    showOff: "Yalnız dışarıdakiler",
    shownOf: "gösteriliyor, toplam",
    out: "dışarıda",
    restoreAll: "Bütün okumaları geri al",
    leaveOut: "Çıkar",
    restore: "Geri al",
    impactTitle: "Bir hat çıkarılırsa ne olur?",
    impactIntro: "Her hat (bütün okumalarıyla) çıkarılarak ya da geri eklenerek dengeleme bir kez daha çalıştırılır; robust ağırlıklar sabit tutulur. Noktaların ne kadar kaydığını ve σ0 ile testin nasıl değiştiğini gösterir.",
    impactRun: "Etki analizini çalıştır",
    impactBusy: "Hesaplanıyor…",
    state: "Şu an",
    inside: "İçeride",
    outside: "Dışarıda",
    maxW: "max |w|",
    shiftXY: "Max XY kayma (mm)",
    shiftZ: "Max Z kayma (mm)",
    newSigma0: "Yeni σ0",
    newTest: "Yeni test",
    newFlagged: "Yeni işaretli",
    cannotRemove: "Çıkarılamaz: ağın bir kısmı belirsiz kalır",
    status: "Durum",
    fixed: "Sabit",
    datum: "Yerel datum",
    auto: "Serbest (otomatik)",
    free: "Serbest",
    ellipse: "Elips a / b %95 (mm)",
  },
} as const

type Copy = Record<keyof (typeof copy)["en"], string>

type Preset = {
  label: string
  angleSigma: number
  zenithSigma: number
  distanceConstant: number
  distancePpm: number
}

const presets: Record<string, Preset> = {
  ts16: { label: 'Leica TS16 1" (ISO 1σ)', angleSigma: 1, zenithSigma: 1, distanceConstant: 1, distancePpm: 1.5 },
  s7Iso: { label: 'Trimble S7 1" (ISO 1σ)', angleSigma: 1, zenithSigma: 1, distanceConstant: 1, distancePpm: 2 },
  s7Rmse: { label: 'Trimble S7 1" (RMSE, conservative)', angleSigma: 1, zenithSigma: 1, distanceConstant: 2, distancePpm: 2 },
  // STAR*NET project options: 0.5 mgon angles (1 mgon = 3.24 arc-seconds), 1 mgon zenith, 1 mm + 1.5 ppm.
  // Centering errors (2 mm) are not part of this model.
  starnet: { label: "STAR*NET project (0.5 mgon angle, 1 mgon zenith)", angleSigma: 1.62, zenithSigma: 3.24, distanceConstant: 1, distancePpm: 1.5 },
  custom: { label: "Custom", angleSigma: 1, zenithSigma: 1, distanceConstant: 1, distancePpm: 2 },
}

type Run = {
  raw: RawTraverse
  built: BuiltNetwork
  adjustment: NetworkAdjustmentResult
  closure: TraverseClosureResult | null
  closureError: string | null
  pre: PreAnalysis | null
  /** Rebuilds and adjusts with a different set of left-out readings (for the what-if table). */
  rerun: ((excluded: Set<string>, weights: Map<string, number>) => NetworkAdjustmentResult) | null
}

type ModelSettings = {
  refraction: boolean
  refractionK: number
  robust: boolean
}

/** CSV when the file name ends in .csv, or when the first data line is a comma/semicolon header and not a Starnet line. */
function looksLikeCsv(text: string, fileName: string) {
  if (fileName.toLowerCase().endsWith(".csv")) return true;
  const firstLine = text.split(/\r?\n/).find((line) => line.trim() && !line.trim().startsWith("#"));
  return firstLine !== undefined && /[,;]/.test(firstLine) && !/^\s*(DB|DM)\s/.test(firstLine);
}

function saveCsv(fileName: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

function formatNumber(value: number, digits: number) {
  return Number.isFinite(value) ? value.toFixed(digits) : "—"
}

export default function NetworkAdjustment() {
  const tr = useTranslation()
  const language = useLanguage()
  const t: Copy = copy[language]

  const [rawText, setRawText] = useState("")
  const [jobXml, setJobXml] = useState<ObservationData | null>(null)
  const [fileName, setFileName] = useState("")
  const [coordinatesText, setCoordinatesText] = useState("")
  const [aliasText, setAliasText] = useState("")
  const [excludedText, setExcludedText] = useState("")

  const [presetKey, setPresetKey] = useState("ts16")
  const [angleSigma, setAngleSigma] = useState(presets.ts16.angleSigma)
  const [zenithSigma, setZenithSigma] = useState(presets.ts16.zenithSigma)
  const [distanceConstant, setDistanceConstant] = useState(presets.ts16.distanceConstant)
  const [distancePpm, setDistancePpm] = useState(presets.ts16.distancePpm)
  const [outlierThreshold, setOutlierThreshold] = useState(3)
  const [minimumPrecision, setMinimumPrecision] = useState(5000)

  const [traverseEnabled, setTraverseEnabled] = useState(false)
  const [sequenceText, setSequenceText] = useState("")
  const [startBacksight, setStartBacksight] = useState("")
  const [endBacksight, setEndBacksight] = useState("")

  const [instrumentCentering, setInstrumentCentering] = useState(1)
  const [targetCentering, setTargetCentering] = useState(1.5)
  const [heightSigma, setHeightSigma] = useState(1)
  const [refraction, setRefraction] = useState(true)
  const [refractionK, setRefractionK] = useState(0.13)
  const [robust, setRobust] = useState(true)
  const [excludedReadings, setExcludedReadings] = useState<Set<string>>(() => new Set())

  const [run, setRun] = useState<Run | null>(null)
  const [error, setError] = useState<string | null>(null)

  const applyPreset = (key: string) => {
    setPresetKey(key)
    const preset = presets[key]
    setAngleSigma(preset.angleSigma)
    setZenithSigma(preset.zenithSigma)
    setDistanceConstant(preset.distanceConstant)
    setDistancePpm(preset.distancePpm)
  }

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    setFileName(file.name)
    setError(null)
    setRun(null)
    setExcludedReadings(new Set())
    const text = await file.text()
    if (/\.(jxl|xml)$/i.test(file.name)) {
      try {
        setJobXml(parseJobXmlObservations(text))
        setRawText("")
      } catch (failure) {
        setJobXml(null)
        setError(failure instanceof Error ? failure.message : String(failure))
      }
      return
    }
    setJobXml(null)
    setRawText(text)
  }

  const precision: InstrumentPrecision = {
    distanceConstantM: distanceConstant / 1000,
    distancePpm,
    angleStdDevSec: angleSigma,
    zenithStdDevSec: zenithSigma,
    instrumentCenteringM: instrumentCentering / 1000,
    targetCenteringM: targetCentering / 1000,
    heightStdDevM: heightSigma / 1000,
  }
  const model: ModelSettings = { refraction, refractionK, robust }
  const adjustmentOptions = {
    outlierThreshold,
    refractionK: model.refraction ? model.refractionK : undefined,
    robust: model.robust ? ("danish" as const) : ("none" as const),
  }

  const changeExcluded = (next: Set<string>) => {
    setExcludedReadings(next)
    runAdjustment(next)
  }

  const runAdjustment = (excluded: Set<string> = excludedReadings) => {
    setError(null)
    try {
      const coordinates = parseCoordinateTable(coordinatesText)
      const aliases = parseAliases(aliasText)
      const excludedSetups = new Set(
        excludedText.split(",").map((s) => s.trim()).filter(Boolean),
      )
      if (jobXml) {
        const merged = mergeCoordinates(coordinates, approximatePoints(jobXml))
        const built = networkFromJobXml(jobXml, { aliases, excludedSetups, coordinates: merged, precision, includeDeleted: false })
        const adjustment = adjustNetwork(built.points, built.observations, precision, adjustmentOptions)
        const emptyRaw: RawTraverse = {
          readings: [],
          pairs: [],
          qc: { job: fileName, readingCount: 0, headerCorrectionAnomalies: [], skippedLines: [], unpairedFaces: [] },
        }
        setRun({ raw: emptyRaw, built, adjustment, closure: null, closureError: null, pre: null, rerun: null })
        return
      }
      if (!rawText.trim()) throw new Error("Load or paste a raw traverse file first.")
      const raw = looksLikeCsv(rawText, fileName) ? parseRawCsv(rawText) : parseStarnetRaw(rawText)
      const options = { aliases, excludedSetups, coordinates, precision, refractionK }
      const built = buildNetworkInput(raw, { ...options, excludedReadings: excluded })
      const pre = preAnalyse(
        built.readings.map((r) => ({ key: r.key, setup: r.setup, target: r.target, rawSetup: r.rawSetup, rawTarget: r.rawTarget, hz: r.hz, vz: r.vz, sd: r.sd, hi: r.hi, ht: r.ht })),
        {
          angleSec: angleSigma,
          zenithSec: zenithSigma,
          distanceConstantM: distanceConstant / 1000,
          distancePpm,
          centeringM: Math.max(instrumentCentering, targetCentering) / 1000,
          heightM: heightSigma / 1000,
        },
        refractionK,
      )
      // Robust estimation starts with the gross readings of the pre-check at zero weight,
      // so a kilometre-sized blunder cannot drag the first solution.
      const grossKeys = new Set(pre.lines.flatMap((l) => l.gross.flatMap((g) => g.components.map((c) => `${g.key}:${c}`))))
      const initialWeights = model.robust ? built.observations.map((o) => (o.source && grossKeys.has(o.source) ? 1e-10 : 1)) : undefined
      const adjustment = adjustNetwork(built.points, built.observations, precision, {
        ...adjustmentOptions,
        initialWeights,
        fixedOrientationSet: built.fixedOrientationSet,
      })
      const rerun = (nextExcluded: Set<string>, weights: Map<string, number>) => {
        // Observations the robust solution already gave (almost) no weight are left out,
        // so a what-if run cannot become numerically singular on them.
        const out = new Set(nextExcluded)
        for (const [source, weight] of weights) if (weight < 0.01) out.add(source)
        const next = buildNetworkInput(raw, { ...options, excludedReadings: out })
        return adjustNetwork(next.points, next.observations, precision, {
          outlierThreshold,
          refractionK: adjustmentOptions.refractionK,
          robust: "none",
          initialWeights: next.observations.map((o) => weights.get(o.source ?? "") ?? 1),
          fixedOrientationSet: next.fixedOrientationSet,
        })
      }

      let closure: TraverseClosureResult | null = null
      let closureError: string | null = null
      if (traverseEnabled) {
        try {
          const sequence = sequenceText.split(",").map((s) => s.trim()).filter(Boolean)
          const closureOptions = buildClosureInput(raw, options, {
            sequence,
            startBacksight: startBacksight.trim(),
            endBacksight: endBacksight.trim(),
            angleStdDevSec: angleSigma,
            minimumPrecisionDenominator: minimumPrecision,
          })
          closure = checkTraverseClosure(closureOptions)
        } catch (closureFailure) {
          closureError = closureFailure instanceof Error ? closureFailure.message : String(closureFailure)
        }
      }
      setRun({ raw, built, adjustment, closure, closureError, pre, rerun })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const downloadCsv = () => {
    if (!run) return
    const rows = [
      ["id", "easting", "northing", "elevation", "sigma_e", "sigma_n", "sigma_h", "fixed"],
      ...run.adjustment.points.map((p) => [
        p.id,
        p.easting.toFixed(4),
        p.northing.toFixed(4),
        p.elevation.toFixed(4),
        p.eastingStdDev.toFixed(4),
        p.northingStdDev.toFixed(4),
        p.elevationStdDev.toFixed(4),
        `${p.fixedHorizontal ? "XY" : ""}${p.fixedHeight ? "Z" : ""}`,
      ]),
    ]
    const csv = rows.map((row) => row.join(",")).join("\n")
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }))
    const link = document.createElement("a")
    link.href = url
    link.download = "adjusted-points.csv"
    link.click()
    URL.revokeObjectURL(url)
  }

  const downloadReadings = () => {
    if (run) saveCsv("measurements-readings.csv", readingsToCsv(run.raw.readings))
  }

  const downloadPairs = () => {
    if (run) saveCsv("measurements-averaged-pairs.csv", pairsToCsv(run.raw.pairs))
  }

  const input =
    "w-full rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
  const label = "block text-xs font-medium uppercase tracking-wide text-slate-400"
  const card = "rounded-2xl border border-white/10 bg-white/5 p-5"

  return (
    <div className="relative z-10 mx-auto max-w-6xl px-6 py-12 text-slate-100">
      <PageSeo
        title={tr("Network Adjustment (3D) | Survey Tool")}
        description={tr("Least-squares adjustment of total-station networks with heights, traverse closure and Starnet raw file import.")}
        canonicalUrl="https://www.surveytool.io/tools/network-adjustment"
      />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white">
          <ArrowLeft size={16} /> {t.back}
        </Link>
        <div className="inline-flex rounded-xl border border-white/10 p-1 text-sm">
          {(["en", "tr"] as const).map((code) => (
            <button
              key={code}
              type="button"
              aria-pressed={language === code}
              onClick={() => setLanguage(code)}
              className={`rounded-lg px-3 py-1 ${language === code ? "bg-cyan-400/20 text-cyan-100" : "text-slate-400 hover:text-white"}`}
            >
              {code === "en" ? "English" : "Türkçe"}
            </button>
          ))}
        </div>
      </div>

      <header className="mt-8 flex items-start gap-4">
        <Sigma className="mt-1 text-cyan-300" size={28} />
        <div>
          <h1 className="text-3xl font-semibold">{t.title}</h1>
          <p className="mt-2 max-w-3xl text-slate-300">{t.intro}</p>
          <p className="mt-3 rounded-xl border border-orange-300/30 bg-orange-300/10 px-4 py-2 text-sm text-orange-100">
            {t.disclaimer}
          </p>
        </div>
      </header>

      <section className="mt-8 grid gap-6 lg:grid-cols-2">
        <div className={card}>
          <label className={label}>{t.rawFile}</label>
          <label className="mt-2 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-white/20 px-4 py-3 text-sm text-slate-300 hover:border-cyan-300/50">
            <Upload size={16} />
            <span>{fileName ? `${t.loaded}: ${fileName}` : t.rawFile}</span>
            <input type="file" accept=".txt,.csv,.jxl,.xml" className="sr-only" onChange={onFile} />
          </label>
          {jobXml && <JobXmlChain data={jobXml} t={t} />}
          {jobXml && traverseEnabled && <p className="mt-3 text-xs text-amber-200">{t.jxlClosureNote}</p>}
          <p className="mt-4 text-xs text-slate-500">{t.orPaste}</p>
          <p className="mt-1 text-xs text-slate-500">{t.csvHint}</p>
          <textarea
            className={`${input} mt-2 h-32 font-mono text-xs`}
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value)
              setJobXml(null)
            }}
            placeholder="# Starnet Traverse ..."
          />
        </div>

        <div className={card}>
          <label className={label}>{t.coordinates}</label>
          <p className="mt-1 text-xs text-slate-500">{t.coordinatesHint}</p>
          <textarea
            className={`${input} mt-2 h-32 font-mono text-xs`}
            value={coordinatesText}
            onChange={(e) => setCoordinatesText(e.target.value)}
            placeholder={"id,easting,northing,elevation,fixed\nMPS7T,1000.000,2000.000,10.000,XYZ\nTRAV01,1005.000,2003.000,10.200,"}
          />
          <label className={`${label} mt-4 block`}>{t.aliases}</label>
          <p className="mt-1 text-xs text-slate-500">{t.aliasesHint}</p>
          <textarea
            className={`${input} mt-2 h-20 font-mono text-xs`}
            value={aliasText}
            onChange={(e) => setAliasText(e.target.value)}
            placeholder="TRAV69A = TRAV69"
          />
          <label className={`${label} mt-4 block`}>{t.excluded}</label>
          <input className={`${input} mt-2`} value={excludedText} onChange={(e) => setExcludedText(e.target.value)} />
        </div>
      </section>

      <section className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className={card}>
          <h2 className="text-lg font-semibold">{t.instrument}</h2>
          <select
            className={`${input} mt-3`}
            value={presetKey}
            onChange={(e) => applyPreset(e.target.value)}
          >
            {Object.entries(presets).map(([key, preset]) => (
              <option key={key} value={key}>
                {preset.label}
              </option>
            ))}
          </select>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className={label}>{t.angleSigma}</label>
              <input type="number" step="0.1" min="0" className={`${input} mt-2`} value={angleSigma} onChange={(e) => { setPresetKey("custom"); setAngleSigma(Number(e.target.value)) }} />
            </div>
            <div>
              <label className={label}>{t.zenithSigma}</label>
              <input type="number" step="0.1" min="0" className={`${input} mt-2`} value={zenithSigma} onChange={(e) => { setPresetKey("custom"); setZenithSigma(Number(e.target.value)) }} />
            </div>
            <div>
              <label className={label}>{t.distanceConstant}</label>
              <input type="number" step="0.1" min="0" className={`${input} mt-2`} value={distanceConstant} onChange={(e) => { setPresetKey("custom"); setDistanceConstant(Number(e.target.value)) }} />
            </div>
            <div>
              <label className={label}>{t.distancePpm}</label>
              <input type="number" step="0.1" min="0" className={`${input} mt-2`} value={distancePpm} onChange={(e) => { setPresetKey("custom"); setDistancePpm(Number(e.target.value)) }} />
            </div>
            <div>
              <label className={label}>{t.outlier}</label>
              <input type="number" step="0.5" min="1" className={`${input} mt-2`} value={outlierThreshold} onChange={(e) => setOutlierThreshold(Number(e.target.value))} />
            </div>
            <div>
              <label className={label}>{t.centeringInstrument}</label>
              <input type="number" step="0.1" min="0" className={`${input} mt-2`} value={instrumentCentering} onChange={(e) => setInstrumentCentering(Number(e.target.value))} />
            </div>
            <div>
              <label className={label}>{t.centeringTarget}</label>
              <input type="number" step="0.1" min="0" className={`${input} mt-2`} value={targetCentering} onChange={(e) => setTargetCentering(Number(e.target.value))} />
            </div>
            <div>
              <label className={label}>{t.heightSigma}</label>
              <input type="number" step="0.1" min="0" className={`${input} mt-2`} value={heightSigma} onChange={(e) => setHeightSigma(Number(e.target.value))} />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">{t.zenithNote}</p>
          <h3 className="mt-6 text-base font-semibold">{t.model}</h3>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div>
              <label className={label}>{t.method}</label>
              <select className={`${input} mt-2`} value={robust ? "robust" : "classic"} onChange={(e) => setRobust(e.target.value === "robust")}>
                <option value="robust">{t.methodRobust}</option>
                <option value="classic">{t.methodClassic}</option>
              </select>
            </div>
            <div>
              <label className="flex items-center gap-2 text-sm text-slate-200">
                <input type="checkbox" checked={refraction} onChange={(e) => setRefraction(e.target.checked)} />
                {t.refraction}
              </label>
              <label className={`${label} mt-3`}>{t.refractionK}</label>
              <input type="number" step="0.01" className={`${input} mt-2`} value={refractionK} disabled={!refraction} onChange={(e) => setRefractionK(Number(e.target.value))} />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">{t.modelNote}</p>
        </div>

        <div className={card}>
          <label className="flex items-center gap-2 text-lg font-semibold">
            <input type="checkbox" checked={traverseEnabled} onChange={(e) => setTraverseEnabled(e.target.checked)} />
            {t.traverse}
          </label>
          <div className="mt-4 space-y-4">
            <div>
              <label className={label}>{t.sequence}</label>
              <input className={`${input} mt-2`} value={sequenceText} onChange={(e) => setSequenceText(e.target.value)} placeholder="A, D, E, B" disabled={!traverseEnabled} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={label}>{t.startBack}</label>
                <input className={`${input} mt-2`} value={startBacksight} onChange={(e) => setStartBacksight(e.target.value)} disabled={!traverseEnabled} />
              </div>
              <div>
                <label className={label}>{t.endBack}</label>
                <input className={`${input} mt-2`} value={endBacksight} onChange={(e) => setEndBacksight(e.target.value)} disabled={!traverseEnabled} />
              </div>
            </div>
            <div>
              <label className={label}>{t.precisionMin}</label>
              <input type="number" min="1" className={`${input} mt-2`} value={minimumPrecision} onChange={(e) => setMinimumPrecision(Number(e.target.value))} disabled={!traverseEnabled} />
            </div>
          </div>
        </div>
      </section>

      <div className="mt-6 flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => runAdjustment()}
          className="rounded-xl bg-cyan-400 px-6 py-3 font-semibold text-slate-950 hover:bg-cyan-300"
        >
          {t.run}
        </button>
        {run && (
          <button type="button" onClick={downloadCsv} className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-3 text-sm hover:border-cyan-300/50">
            <Download size={16} /> {t.download}
          </button>
        )}
        {run && (
          <>
            <button type="button" onClick={downloadReadings} className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-3 text-sm hover:border-cyan-300/50">
              <Download size={16} /> {t.downloadReadings}
            </button>
            <button type="button" onClick={downloadPairs} className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-3 text-sm hover:border-cyan-300/50">
              <Download size={16} /> {t.downloadPairs}
            </button>
          </>
        )}
      </div>

      {error && (
        <div role="alert" className="mt-6 rounded-xl border border-rose-400/40 bg-rose-400/10 p-4 text-rose-100">
          <p className="font-semibold">{t.errorTitle}</p>
          <p className="mt-1 text-sm">{error}</p>
        </div>
      )}

      {run && <Results run={run} t={t} card={card} excluded={excludedReadings} onExcluded={changeExcluded} threshold={outlierThreshold} />}
    </div>
  )
}

/** Summary of the traverse chain found in a field book, shown under the file picker. */
function JobXmlChain({ data, t }: { data: ObservationData; t: Copy }) {
  const chain = useMemo(() => buildTraverseChain(data, { includeDeleted: false }), [data])
  if (chain.stations.length === 0) return null
  return (
    <div className="mt-3 rounded-xl border border-white/10 bg-slate-900/60 p-3 text-xs text-slate-300">
      <p className="text-slate-400">
        {t.jxlChain} ({chain.closed ? t.jxlChainClosed : t.jxlChainOpen})
      </p>
      <p className="mt-1 font-mono">
        {chain.stations.map((s) => s.name).join(" → ")}
      </p>
      {chain.warnings.map((w) => (
        <p key={w} className="mt-1 text-amber-200">
          {w}
        </p>
      ))}
    </div>
  )
}

type Props = { run: Run; t: Copy; card: string; excluded: Set<string>; onExcluded: (next: Set<string>) => void; threshold: number }

const fill = (template: string, values: Record<string, string>) => template.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? "")

function Results({ run, t, card, excluded, onExcluded, threshold }: Props) {
  const { adjustment, closure, closureError, built, raw, pre } = run
  const warnings = [...built.warnings, ...adjustment.warnings, ...(closure?.warnings ?? [])]
  const dropped = built.dropped
  const headerAnomalies = raw.qc.headerCorrectionAnomalies.length
  const unpaired = raw.qc.unpairedFaces
  const skipped = raw.qc.skippedLines.length
  const testLabel = adjustment.globalTest === "pass" ? t.testPass : adjustment.globalTest === "high" ? t.testHigh : t.testLow

  return (
    <div className="mt-10 space-y-6">
      <section className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {[
          [t.observations, adjustment.observationCount],
          [t.unknowns, adjustment.unknownCount],
          [t.dof, adjustment.degreesOfFreedom],
          [t.sigma0, formatNumber(adjustment.sigma0, 3)],
          [t.globalTest, testLabel],
          [t.flagged, adjustment.flaggedCount],
        ].map(([name, value]) => (
          <div key={String(name)} className={card}>
            <p className="text-xs uppercase tracking-wide text-slate-400">{name}</p>
            <p className={`mt-2 font-semibold ${typeof value === "string" && value.length > 8 ? "text-base" : "text-2xl"} ${name === t.globalTest ? (adjustment.globalTest === "high" ? "text-orange-200" : "text-emerald-200") : ""}`}>{value}</p>
          </div>
        ))}
      </section>

      {warnings.length > 0 && (
        <section className="rounded-xl border border-orange-300/30 bg-orange-300/10 p-4 text-sm text-orange-100">
          <p className="font-semibold">{t.warningsTitle}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {warnings.map((w) => <li key={w}>{w}</li>)}
          </ul>
        </section>
      )}

      {closureError && (
        <section className="rounded-xl border border-rose-400/40 bg-rose-400/10 p-4 text-sm text-rose-100">
          {t.closure}: {closureError}
        </section>
      )}

      {closure && (
        <section className={card}>
          <h2 className="text-lg font-semibold">{t.closure}</h2>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div><dt className="text-slate-400">{t.linear}</dt><dd className="mt-1 font-mono">{formatNumber(closure.linearMisclosure, 4)}</dd></div>
            <div><dt className="text-slate-400">{t.perimeter}</dt><dd className="mt-1 font-mono">{formatNumber(closure.perimeter, 2)}</dd></div>
            <div><dt className="text-slate-400">{t.precision}</dt><dd className="mt-1 font-mono">{Number.isFinite(closure.precisionDenominator) ? `1 : ${Math.round(closure.precisionDenominator)}` : "1 : ∞"}</dd></div>
            <div><dt className="text-slate-400">{t.angular}</dt><dd className="mt-1 font-mono">{formatNumber(closure.angularMisclosureSec, 1)} ({closure.angularWarning || closure.precisionWarning ? t.warn : t.ok})</dd></div>
            <div><dt className="text-slate-400">{t.tolerance}</dt><dd className="mt-1 font-mono">{formatNumber(closure.angularToleranceSec, 1)}</dd></div>
          </dl>
        </section>
      )}

      {pre && <PreCheck pre={pre} t={t} card={card} excluded={excluded} onExcluded={onExcluded} />}

      <section className={card}>
        <h2 className="text-lg font-semibold">{t.points}</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-400">
              <tr>
                {[t.point, t.status, t.easting, t.northing, t.elevation, t.sE, t.sN, t.sH, t.ellipse].map((h) => (
                  <th key={h} className="whitespace-nowrap py-2 pr-4 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {adjustment.points.map((p) => {
                const status = built.datumPoints.includes(p.id) ? t.datum : p.fixedHorizontal || p.fixedHeight ? t.fixed : built.autoPoints.includes(p.id) ? t.auto : t.free
                return (
                  <tr key={p.id} className="border-t border-white/5">
                    <td className="py-2 pr-4 font-mono">{p.id}</td>
                    <td className="py-2 pr-4 text-xs text-slate-300">{status}</td>
                    <td className="py-2 pr-4 font-mono">{formatNumber(p.easting, 4)}</td>
                    <td className="py-2 pr-4 font-mono">{formatNumber(p.northing, 4)}</td>
                    <td className="py-2 pr-4 font-mono">{formatNumber(p.elevation, 4)}</td>
                    <td className="py-2 pr-4 font-mono">{formatNumber(p.eastingStdDev, 4)}</td>
                    <td className="py-2 pr-4 font-mono">{formatNumber(p.northingStdDev, 4)}</td>
                    <td className="py-2 pr-4 font-mono">{formatNumber(p.elevationStdDev, 4)}</td>
                    <td className="py-2 pr-4 font-mono">{p.fixedHorizontal ? "—" : `${formatNumber(p.ellipseMajor * 2447.7, 1)} / ${formatNumber(p.ellipseMinor * 2447.7, 1)}`}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      {built.readings.length > 0 ? (
        <ReadingsTable run={run} t={t} card={card} excluded={excluded} onExcluded={onExcluded} threshold={threshold} />
      ) : (
        <ObservationTable adjustment={adjustment} t={t} card={card} />
      )}

      {run.rerun && built.readings.length > 0 && <Impact run={run} t={t} card={card} excluded={excluded} onExcluded={onExcluded} threshold={threshold} />}

      <section className={card}>
        <h2 className="text-lg font-semibold">{t.qc}</h2>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-400">{t.headerAnomalies}</dt>
            <dd className="mt-1">{headerAnomalies}</dd>
          </div>
          <div>
            <dt className="text-slate-400">{t.skipped}</dt>
            <dd className="mt-1">{skipped}</dd>
          </div>
          <div>
            <dt className="text-slate-400">{t.unpaired}</dt>
            <dd className="mt-1">
              {unpaired.length === 0 ? t.none : unpaired.map((u) => `${u.setup} → ${u.target} (${u.face1}/${u.face2})`).join("; ")}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400">{t.dropped}</dt>
            <dd className="mt-1">{dropped.length === 0 ? t.none : dropped.join("; ")}</dd>
          </div>
        </dl>
      </section>
    </div>
  )
}

function PreCheck({ pre, t, card, excluded, onExcluded }: { pre: PreAnalysis; t: Copy; card: string; excluded: Set<string>; onExcluded: (next: Set<string>) => void }) {
  const lines = pre.lines.filter((l) => l.gross.length || l.heightGroups.length)
  const recip = pre.reciprocal.filter((r) => r.exceeds)
  const addKeys = (keys: string[]) => onExcluded(new Set([...excluded, ...keys]))
  const grossKeys = pre.lines.flatMap((l) => l.gross.flatMap((g) => g.components.map((c) => `${g.key}:${c}`)))
  const button = "rounded-lg border border-white/15 px-3 py-1.5 text-xs hover:border-cyan-300/50"
  return (
    <section className={card}>
      <h2 className="text-lg font-semibold">{t.preTitle}</h2>
      <p className="mt-1 text-xs text-slate-400">{t.preIntro}</p>
      <ul className="mt-3 space-y-1 text-sm">
        {pre.grossCount > 0 && <li className="text-orange-200"><b>{pre.grossCount}</b> {t.preGross}</li>}
        {pre.heightRecordCount > 0 && <li className="text-orange-200"><b>{pre.heightRecordCount}</b> {t.preHeight}</li>}
        {recip.length > 0 && <li className="text-orange-200"><b>{recip.length}</b> {t.preRecip}</li>}
        {!pre.grossCount && !pre.heightRecordCount && !recip.length && <li className="text-emerald-200">{t.preClean}</li>}
      </ul>
      {grossKeys.length > 0 && <button type="button" className={`${button} mt-3`} onClick={() => addKeys(grossKeys)}>{t.excludeGross}</button>}
      {lines.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-xs">
            <thead className="uppercase tracking-wide text-slate-400">
              <tr>{[t.line, t.readings, t.hzSpread, t.distSpread, t.dhSpread, t.gross, t.heightRecord].map((h) => <th key={h} className="whitespace-nowrap py-2 pr-4 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={`${l.setup}>${l.target}`} className="border-t border-white/5 align-top text-slate-300">
                  <td className="py-2 pr-4 font-mono">{l.setup} → {l.target}</td>
                  <td className="py-2 pr-4">{l.count}</td>
                  <td className="py-2 pr-4 font-mono">{formatNumber(l.hzSpreadSec, 1)}</td>
                  <td className="py-2 pr-4 font-mono">{l.distanceSpreadMm === null ? "—" : formatNumber(l.distanceSpreadMm, 1)}</td>
                  <td className="py-2 pr-4 font-mono">{l.heightSpreadMm === null ? "—" : formatNumber(l.heightSpreadMm, 1)}</td>
                  <td className="py-2 pr-4">
                    {l.gross.length === 0 ? "—" : l.gross.map((g) => (
                      <p key={g.key} className="text-orange-200">#{g.key}: {[Math.abs(g.hz) > 8 && `Hz ${g.hz.toFixed(0)}σ`, Math.abs(g.distance) > 8 && `SD ${g.distance.toFixed(0)}σ`, Math.abs(g.height) > 8 && `ΔH ${g.height.toFixed(0)}σ`].filter(Boolean).join(", ")}</p>
                    ))}
                  </td>
                  <td className="max-w-md py-2 pr-4">
                    {l.heightGroups.length === 0 ? "—" : l.heightGroups.map((g) => {
                      const keys = g.keys.map((k) => `${k}:v`)
                      const allOut = keys.every((k) => excluded.has(k))
                      return (
                        <p key={g.label} className={`mb-2 ${g.suspicious ? "text-orange-200" : ""}`}>
                          <span className="font-mono">{g.label}</span> ({g.count}) {fill(t.heightRecordText, { ref: g.reference, d: g.heightDifferenceMm.toFixed(1), z: g.zenithDifferenceMm.toFixed(1) })}
                          {g.suspicious ? fill(t.heightRecordSuspect, { r: g.recordedDifferenceMm.toFixed(1) }) : ""}.{" "}
                          {!allOut && <button type="button" className={button} onClick={() => addKeys(keys)}>{t.excludeGroup}</button>}
                        </p>
                      )
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {recip.length > 0 && (
        <>
          <h3 className="mt-6 text-sm font-semibold">{t.recipTitle}</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="min-w-full text-left text-xs">
              <thead className="uppercase tracking-wide text-slate-400">
                <tr>{[t.pair, t.distance, t.groups, t.spread, t.toleranceMm].map((h) => <th key={h} className="whitespace-nowrap py-2 pr-4 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {recip.map((r) => (
                  <tr key={`${r.a}|${r.b}`} className="border-t border-white/5 align-top text-slate-300">
                    <td className="py-2 pr-4 font-mono">{r.a} ↔ {r.b}</td>
                    <td className="py-2 pr-4 font-mono">{formatNumber(r.distance, 0)} m</td>
                    <td className="py-2 pr-4 font-mono">{r.groups.map((g) => <p key={g.label}>{g.label}: {g.heightDifference.toFixed(4)} ({g.count})</p>)}</td>
                    <td className="py-2 pr-4 font-mono text-orange-200">{formatNumber(r.spreadMm, 1)}</td>
                    <td className="py-2 pr-4 font-mono">{formatNumber(r.toleranceMm, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}

type Cell = { residual: number; unit: "m" | "arcsec"; w: number | null; r: number; f: number; flagged: boolean }

function readingCells(adjustment: NetworkAdjustmentResult) {
  const cells = new Map<string, Cell>()
  for (const o of adjustment.observations) {
    if (!o.source) continue
    cells.set(o.source, { residual: o.residual, unit: o.unit, w: o.standardized, r: o.redundancy, f: o.weightFactor, flagged: o.flagged })
  }
  return cells
}

function ReadingsTable({ run, t, card, excluded, onExcluded, threshold }: Props) {
  const [filter, setFilter] = useState("auto")
  const cells = useMemo(() => readingCells(run.adjustment), [run.adjustment])
  const readings = run.built.readings
  const isFlagged = (key: string) => ["h", "v", "s"].some((c) => cells.get(`${key}:${c}`)?.flagged)
  const isOut = (key: string) => ["h", "v", "s"].some((c) => excluded.has(`${key}:${c}`))
  const mode = filter === "auto" ? (readings.length > 60 ? "flag" : "all") : filter
  const shown = readings.filter((r) => mode === "all" || (mode === "flag" && isFlagged(r.key)) || (mode === "off" && isOut(r.key)))
  const toggle = (key: string) => {
    const next = new Set(excluded)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    onExcluded(next)
  }
  const toggleReading = (key: string, sd: number) => {
    const keys = ["h", "v", ...(sd > 0 ? ["s"] : [])].map((c) => `${key}:${c}`)
    const next = new Set(excluded)
    const anyOut = keys.some((k) => next.has(k))
    for (const k of keys) {
      if (anyOut) next.delete(k)
      else next.add(k)
    }
    onExcluded(next)
  }
  const cell = (key: string, component: string) => {
    const k = `${key}:${component}`
    const on = !excluded.has(k)
    const c = cells.get(k)
    return (
      <>
        <td className="py-1.5 pl-3"><input type="checkbox" checked={on} onChange={() => toggle(k)} aria-label={k} /></td>
        {on && c ? (
          <>
            <td className="py-1.5 pr-2 font-mono">{formatNumber(c.unit === "m" ? c.residual * 1000 : c.residual, 1)}{c.unit === "m" ? " mm" : "″"}</td>
            <td className={`py-1.5 pr-2 font-mono ${c.w !== null && Math.abs(c.w) > threshold ? "font-semibold text-orange-200" : ""}`}>{c.w === null ? "—" : formatNumber(c.w, 1)}</td>
            <td className="py-1.5 pr-3 font-mono text-slate-400">{formatNumber(c.r, 2)}</td>
          </>
        ) : (
          <td colSpan={3} className="py-1.5 pr-3 text-slate-500">{t.out}</td>
        )}
      </>
    )
  }
  const shownRows = shown.slice(0, 300)
  return (
    <section className={card}>
      <h2 className="text-lg font-semibold">{t.readingsTitle}</h2>
      <p className="mt-1 text-xs text-slate-400">{t.readingsIntro}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
        <label className="text-slate-400">{t.show}</label>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className="rounded-lg border border-white/10 bg-slate-900 px-2 py-1.5 text-sm">
          <option value="auto">{t.showAuto}</option>
          <option value="all">{t.showAll}</option>
          <option value="flag">{t.showFlagged}</option>
          <option value="off">{t.showOff}</option>
        </select>
        <span className="text-xs text-slate-400">{shown.length} {t.shownOf} {readings.length}</span>
        {excluded.size > 0 && <button type="button" onClick={() => onExcluded(new Set())} className="rounded-lg border border-white/15 px-3 py-1.5 text-xs hover:border-cyan-300/50">{t.restoreAll}</button>}
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="min-w-full text-left text-xs">
          <thead className="uppercase tracking-wide text-slate-400">
            <tr>
              <th className="py-2 pr-3 font-medium">#</th>
              <th className="py-2 pr-3 font-medium">{t.line}</th>
              {["Hz", "V", "SD"].map((h) => <th key={h} colSpan={4} className="py-2 pl-3 pr-3 font-medium">{h}: v · w · r</th>)}
              <th className="py-2 pr-3 font-medium">f</th>
              <th className="py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {shownRows.map((r) => {
              const fMin = Math.min(...["h", "v", "s"].map((c) => cells.get(`${r.key}:${c}`)?.f ?? 1))
              return (
                <tr key={r.key} className={`border-t border-white/5 ${isFlagged(r.key) ? "bg-orange-300/10 text-orange-100" : "text-slate-300"}`}>
                  <td className="py-1.5 pr-3 font-mono text-slate-400">{r.key}</td>
                  <td className="whitespace-nowrap py-1.5 pr-3 font-mono">{r.setup} → {r.target}</td>
                  {cell(r.key, "h")}
                  {cell(r.key, "v")}
                  {r.sd > 0 ? cell(r.key, "s") : <td colSpan={4} />}
                  <td className={`py-1.5 pr-3 font-mono ${fMin < 0.5 ? "text-orange-200" : "text-slate-400"}`}>{formatNumber(fMin, 2)}</td>
                  <td className="py-1.5"><button type="button" onClick={() => toggleReading(r.key, r.sd)} className="rounded-lg border border-white/15 px-2 py-1 hover:border-cyan-300/50">{isOut(r.key) ? t.restore : t.leaveOut}</button></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {shown.length > 300 && <p className="mt-2 text-xs text-slate-500">{t.showingFirst}</p>}
    </section>
  )
}

function ObservationTable({ adjustment, t, card }: { adjustment: NetworkAdjustmentResult; t: Copy; card: string }) {
  const shownObservations = adjustment.observations.slice(0, 300)
  return (
    <section className={card}>
      <h2 className="text-lg font-semibold">{t.observationTable}</h2>
      <p className="mt-1 text-xs text-slate-500">{adjustment.observations.length > 300 ? t.showingFirst : ""}</p>
      <div className="mt-4 overflow-x-auto">
        <table className="min-w-full text-left text-xs">
          <thead className="uppercase tracking-wide text-slate-400">
            <tr>
              {[t.index, t.kind, t.residual, t.stdDev, t.standardized, t.redundancy, t.flag].map((h) => (
                <th key={h} className="whitespace-nowrap py-2 pr-4 font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shownObservations.map((o) => (
              <tr key={o.index} className={`border-t border-white/5 ${o.flagged ? "bg-orange-300/10 text-orange-100" : "text-slate-300"}`}>
                <td className="py-1.5 pr-4 font-mono">{o.index + 1}</td>
                <td className="py-1.5 pr-4">{o.kind}</td>
                <td className="py-1.5 pr-4 font-mono">{formatNumber(o.residual, o.unit === "m" ? 5 : 2)} {o.unit}</td>
                <td className="py-1.5 pr-4 font-mono">{formatNumber(o.stdDev, o.unit === "m" ? 5 : 2)}</td>
                <td className="py-1.5 pr-4 font-mono">{o.standardized === null ? "—" : formatNumber(o.standardized, 2)}</td>
                <td className="py-1.5 pr-4 font-mono">{formatNumber(o.redundancy, 2)}</td>
                <td className="py-1.5 pr-4">{o.flagged ? t.yes : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

type ImpactRow = { line: string; label: string; count: number; inside: boolean; maxW: number; shiftXY: number | null; shiftZ: number | null; sigma0: number | null; test: string | null; flagged: number | null }

function Impact({ run, t, card, excluded, onExcluded, threshold }: Props) {
  const [rows, setRows] = useState<ImpactRow[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [forRun, setForRun] = useState<Run | null>(null)
  if (forRun !== run && rows) {
    setRows(null)
    setForRun(null)
  }

  const calculate = () => {
    setBusy(true)
    // Let the button repaint before the loop blocks the page.
    window.setTimeout(() => {
      const { built, adjustment, rerun } = run
      const weights = new Map<string, number>()
      const wByKey = new Map<string, number>()
      for (const o of adjustment.observations) {
        if (!o.source) continue
        weights.set(o.source, o.weightFactor)
        wByKey.set(o.source, Math.abs(o.standardized ?? 0))
      }
      const lines = new Map<string, typeof built.readings>()
      for (const r of built.readings) {
        const key = `${r.setup} → ${r.target}`
        const list = lines.get(key)
        if (list) list.push(r)
        else lines.set(key, [r])
      }
      // Single readings as well: in a traverse every whole line is essential, but one
      // reading of a repeated set can always be left out. The 40 worst are tried.
      const readingW = (key: string) => Math.max(0, ...["h", "v", "s"].map((c) => wByKey.get(`${key}:${c}`) ?? 0))
      const singles = built.readings
        .filter((r) => (lines.get(`${r.setup} → ${r.target}`)?.length ?? 0) > 1 && (readingW(r.key) > threshold || ["h", "v", "s"].some((c) => excluded.has(`${r.key}:${c}`))))
        .sort((a, b) => readingW(b.key) - readingW(a.key))
        .slice(0, 40)
      for (const r of singles) lines.set(`${r.setup} → ${r.target} #${r.key}`, [r])
      const base = new Map(adjustment.points.map((p) => [p.id, p]))
      const result: ImpactRow[] = []
      for (const [label, list] of lines) {
        const keys = list.flatMap((r) => ["h", "v", ...(r.sd > 0 ? ["s"] : [])].map((c) => `${r.key}:${c}`))
        const inside = keys.every((k) => !excluded.has(k))
        const next = new Set(excluded)
        for (const k of keys) {
          if (inside) next.add(k)
          else next.delete(k)
        }
        const maxW = Math.max(0, ...keys.map((k) => wByKey.get(k) ?? 0))
        try {
          const other = rerun!(next, weights)
          let shiftXY = 0
          let shiftZ = 0
          for (const p of other.points) {
            const b = base.get(p.id)
            if (!b) continue
            shiftXY = Math.max(shiftXY, Math.hypot(p.easting - b.easting, p.northing - b.northing))
            shiftZ = Math.max(shiftZ, Math.abs(p.elevation - b.elevation))
          }
          const test = other.globalTest === "pass" ? t.testPass : other.globalTest === "high" ? t.testHigh : t.testLow
          result.push({ line: label, label, count: list.length, inside, maxW, shiftXY: shiftXY * 1000, shiftZ: shiftZ * 1000, sigma0: other.sigma0, test, flagged: other.flaggedCount })
        } catch {
          result.push({ line: label, label, count: list.length, inside, maxW, shiftXY: null, shiftZ: null, sigma0: null, test: null, flagged: null })
        }
      }
      result.sort((a, b) => b.maxW - a.maxW)
      setRows(result)
      setForRun(run)
      setBusy(false)
    }, 30)
  }

  const toggleLine = (label: string) => {
    const single = label.match(/#(\S+)$/)
    const keys = run.built.readings.filter((r) => (single ? r.key === single[1] : `${r.setup} → ${r.target}` === label)).flatMap((r) => ["h", "v", ...(r.sd > 0 ? ["s"] : [])].map((c) => `${r.key}:${c}`))
    const inside = keys.every((k) => !excluded.has(k))
    const next = new Set(excluded)
    for (const k of keys) {
      if (inside) next.add(k)
      else next.delete(k)
    }
    onExcluded(next)
  }

  return (
    <section className={card}>
      <h2 className="text-lg font-semibold">{t.impactTitle}</h2>
      <p className="mt-1 text-xs text-slate-400">{t.impactIntro}</p>
      <button type="button" disabled={busy} onClick={calculate} className="mt-3 rounded-lg border border-white/15 px-4 py-2 text-sm hover:border-cyan-300/50 disabled:opacity-50">{busy ? t.impactBusy : t.impactRun}</button>
      {rows && (
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-xs">
            <thead className="uppercase tracking-wide text-slate-400">
              <tr>{[t.line, t.readings, t.state, t.maxW, t.shiftXY, t.shiftZ, t.newSigma0, t.newTest, t.newFlagged, ""].map((h, i) => <th key={i} className="whitespace-nowrap py-2 pr-4 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.line} className="border-t border-white/5 text-slate-300">
                  <td className="whitespace-nowrap py-1.5 pr-4 font-mono">{r.label}</td>
                  <td className="py-1.5 pr-4">{r.count}</td>
                  <td className="py-1.5 pr-4">{r.inside ? t.inside : t.outside}</td>
                  <td className={`py-1.5 pr-4 font-mono ${r.maxW > threshold ? "text-orange-200" : ""}`}>{r.inside ? formatNumber(r.maxW, 1) : "—"}</td>
                  {r.sigma0 === null ? (
                    <td colSpan={5} className="py-1.5 pr-4 text-slate-500">{t.cannotRemove}</td>
                  ) : (
                    <>
                      <td className="py-1.5 pr-4 font-mono">{formatNumber(r.shiftXY ?? NaN, 1)}</td>
                      <td className="py-1.5 pr-4 font-mono">{formatNumber(r.shiftZ ?? NaN, 1)}</td>
                      <td className="py-1.5 pr-4 font-mono">{formatNumber(r.sigma0, 2)}</td>
                      <td className="py-1.5 pr-4">{r.test}</td>
                      <td className="py-1.5 pr-4">{r.flagged}</td>
                    </>
                  )}
                  <td className="py-1.5"><button type="button" onClick={() => toggleLine(r.line)} className="rounded-lg border border-white/15 px-2 py-1 hover:border-cyan-300/50">{r.inside ? t.leaveOut : t.restore}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
