import type { AssistantMessage, AssistantReply } from "./assistantChat.js"
import { assistantToolGuides, helpGuides } from "./helpGuides.js"

export const surveyAssistantGuides = [...assistantToolGuides, ...helpGuides]

const guideTopics = {
  "/tools/as-built-check": ["as built", "asbuilt", "design tin", "design surface", "measured points", "upper tolerance", "lower tolerance"],
  "/tools/pavement-conformance": ["pavement", "fsl", "layer thickness", "minimum thickness", "bottom layer", "basecourse", "subbase"],
  "/tools/csv-to-dxf": ["csv to dxf", "txt to dxf", "point csv", "point txt", "easting northing columns", "code layers"],
  "/tools/landxml-viewer": ["landxml", "landxml viewer", "landxml import", "surface missing", "missing surface", "surface triangles"],
  "/tools/surface-compare": ["cut fill", "cut and fill", "two surfaces", "surface compare", "volume", "earthworks"],
  "/tools/cross-section": ["cross section", "section line", "sections", "chainage interval", "alignment section", "enkesit"],
  "/tools/dxf-hatch-converter": ["hatch", "road marking", "road markings", "filled arrows", "trimble access line markings"],
  "/tools/dbx-to-dxf": ["dbx", "leica dbx", "xcf", "x01"],
  "/tools/auto-linework": ["auto linework", "linework", "join points", "connect points", "join lines", "connect lines", "draw lines from codes", "manhole circle"],
  "/tools/jxl-to-dxf": ["jxl to dxf", "trimble jxl to dxf", "jobxml to dxf", "calculated grid points"],
  "/tools/contours-to-terrain": ["contour", "contours", "3d terrain", "terrain surface"],
  "/tools/levelling": ["levelling", "leveling", "backsight and foresight", "misclosure", "nivelman"],
  "/tools/network-adjustment": ["network adjustment", "traverse", "star net", "starnet", "least squares", "ag dengeleme"],
  "/tools/observation-plan": ["observation plan", "observations csv", "plot observations", "field book plan"],
  "/tools/coordinate-converter": ["coordinate converter", "coordinate conversion", "convert coordinates", "epsg", "reproject"],
  "/tools/gis-export": ["shapefile", "geopackage", "gis export", "polygon export"],
  "/downloads": ["auto resection", "offline resection", "identify control points", "match control points"],
  "/projects": ["saved projects", "save project", "project backup", "offline access"],
  "/app": ["install surveytool", "install app", "get the app"],
  "/dashboard": ["billing", "subscription", "pro plan", "pricing"],
} satisfies Record<string, string[]>

function matchGuide(question: string) {
  const words = question.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim()
  const text = ` ${words} `
  let bestPath: string | undefined
  let bestScore = 0
  for (const [path, phrases] of Object.entries(guideTopics)) {
    const score = phrases.reduce((sum, phrase) => sum + (text.includes(` ${phrase} `) ? phrase.split(" ").length : 0), 0)
    if (score > bestScore) {
      bestPath = path
      bestScore = score
    }
  }
  return bestPath
}

export function replyFromGuide(messages: AssistantMessage[], page?: string): AssistantReply {
  const path = matchGuide(messages.at(-1)?.content ?? "")
    ?? (page?.startsWith("/tools/") ? page : undefined)
    ?? matchGuide(messages.at(-3)?.content ?? "")
  const guide = surveyAssistantGuides.find((item) => item.to === path)
  if (!guide) {
    return {
      source: "guide",
      answer: "Tell me the SurveyTool feature, file format or error you’re working with so I can point you to the relevant guide.",
      links: [{ title: "Help & Feedback", to: "/help" }],
    }
  }
  return { source: "guide", answer: guide.text, links: [{ title: guide.title, to: guide.to }] }
}
