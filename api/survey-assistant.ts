import type { VercelRequest, VercelResponse } from "@vercel/node"
import { createClient } from "@supabase/supabase-js"
import { HttpError, authenticatedUser } from "./_lib.js"
import { assistantQuestionLimit, assistantAnswerLimit, assistantPriorTurns } from "../src/lib/assistantChat.js"
import type { AssistantMessage, AssistantReply } from "../src/lib/assistantChat.js"
import { assistantToolGuides, helpGuides } from "../src/lib/helpGuides.js"

const guides = [...assistantToolGuides, ...helpGuides]
const guideTitles = new Map<string, string>()
for (const guide of guides) {
  if (!guideTitles.has(guide.to)) guideTitles.set(guide.to, guide.title)
}

const instructions = `You are the SurveyTool.io assistant for surveyors. Help users select and use the available tools and troubleshoot imports. Use the verified SurveyTool guides below for facts about the site. Answer in the language of the user's latest question. Keep replies concise and use numbered steps when useful. If a format or workflow is unclear, ask one focused question. If a tool cannot do what the user asks, suggest the closest documented workflow or Help & Feedback. For site navigation, select up to three relevant tool paths from the reply schema; the app displays links separately. Write the answer in plain text.

Only use the public tool guides and this chat. You have no access to files, fields, reports, account records or private projects. Ask users to describe the file format, error message or column headers without private details. Never invent a project tolerance, units, coordinate system, datum, measured value, or sign-off. For conformance and field decisions, guide the user to confirm their job specification and inputs and use the corresponding tool. Keep the conversation about surveying workflows on SurveyTool.

SurveyTool guides:
${guides.map(({ title, to, text }) => `- ${title} (${to}): ${text}`).join("\n")}`

const replyFormat = {
  type: "json_schema",
  json_schema: {
    name: "surveytool_reply",
    strict: true,
    schema: {
      type: "object",
      properties: {
        answer: { type: "string" },
        toolPaths: { type: "array", items: { type: "string", enum: [...guideTitles.keys()] } },
      },
      required: ["answer", "toolPaths"],
      additionalProperties: false,
    },
  },
}

const limitWindowMs = 5 * 60_000
const requestsPerWindow = 12
const accountWindows = new Map<string, { count: number; expires: number }>()

function takeRequestSlot(account: string) {
  const now = Date.now()
  const current = accountWindows.get(account)
  if (current && current.expires > now) {
    if (current.count >= requestsPerWindow) return Math.ceil((current.expires - now) / 1000)
    current.count++
    return 0
  }
  // Bound this cache per function instance and discard completed windows.
  if (accountWindows.size >= 1024) {
    for (const [id, window] of accountWindows) {
      if (window.expires <= now) accountWindows.delete(id)
    }
    if (accountWindows.size >= 1024) return 60
  }
  accountWindows.set(account, { count: 1, expires: now + limitWindowMs })
  return 0
}

function readConversation(value: unknown) {
  if (!value || typeof value !== "object" || !("messages" in value)) return null
  const input: unknown = value.messages
  if (!Array.isArray(input) || input.length % 2 !== 1 || input.length > assistantPriorTurns * 2 + 1) return null

  const messages: AssistantMessage[] = []
  for (const item of input) {
    const role = messages.length % 2 === 0 ? "user" : "assistant"
    const limit = role === "user" ? assistantQuestionLimit : assistantAnswerLimit
    if (item?.role !== role || typeof item.content !== "string" || item.content.length > limit) return null
    const content = item.content.trim()
    if (!content) return null
    messages.push({ role, content })
  }
  const page = "page" in value && typeof value.page === "string" ? guideTitles.get(value.page) : undefined
  return { messages, page }
}

function readReply(content: unknown): AssistantReply {
  const invalidReply = () => new HttpError(502, "The assistant could not finish its reply. Try again.")
  if (typeof content !== "string") throw invalidReply()
  let reply: { answer?: unknown; toolPaths?: unknown } | null
  try {
    reply = JSON.parse(content)
  } catch {
    throw invalidReply()
  }
  if (typeof reply?.answer !== "string" || !reply.answer.trim() || reply.answer.length > assistantAnswerLimit || !Array.isArray(reply.toolPaths)) {
    throw invalidReply()
  }
  const links: AssistantReply["links"] = []
  for (const to of new Set(reply.toolPaths)) {
    const title = typeof to === "string" ? guideTitles.get(to) : undefined
    if (typeof to === "string" && title) links.push({ title, to })
    if (links.length === 3) break
  }
  return { answer: reply.answer.trim(), links }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store")
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST")
    return res.status(405).json({ error: "Method not allowed." })
  }

  const enabled = process.env.VITE_SURVEY_ASSISTANT_ENABLED === "true"
  const model = process.env.AI_GATEWAY_MODEL?.trim()
  // Vercel supplies the runtime OIDC token on the request, separate from the build environment.
  const requestOidcToken = req.headers["x-vercel-oidc-token"]
  const token = process.env.AI_GATEWAY_API_KEY?.trim()
    || (typeof requestOidcToken === "string" ? requestOidcToken.trim() : "")
    || process.env.VERCEL_OIDC_TOKEN?.trim()
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const supabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (req.method === "GET") {
    return res.status(200).json({ configured: Boolean(enabled && model && token && supabaseUrl && supabaseKey) })
  }
  if (!enabled) return res.status(404).json({ error: "SurveyTool Assistant is unavailable." })
  if (!/^Bearer\s+\S+$/i.test(req.headers.authorization ?? "")) {
    return res.status(401).json({ error: "Sign in to ask SurveyTool." })
  }
  const conversation = readConversation(req.body)
  if (!conversation) return res.status(400).json({ error: "Enter a question of up to 900 characters." })

  if (!model || !token || !supabaseUrl || !supabaseKey) {
    console.warn("SurveyTool Assistant configuration incomplete", {
      model: Boolean(model),
      gatewayCredential: Boolean(token),
      supabaseUrl: Boolean(supabaseUrl),
      supabasePublishableKey: Boolean(supabaseKey),
    })
    return res.status(503).json({ error: "The assistant is unavailable. You can find quick guides in Help & Feedback." })
  }

  try {
    const auth = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    const user = await authenticatedUser(req, auth)
    const retryAfter = takeRequestSlot(user.id)
    if (retryAfter) {
      res.setHeader("Retry-After", String(retryAfter))
      return res.status(429).json({ error: "You’ve sent several questions recently. Try again in a few minutes." })
    }

    const systemMessage = conversation.page ? `${instructions}\n\nCurrent SurveyTool page: ${conversation.page}.` : instructions
    const response = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: systemMessage }, ...conversation.messages],
        max_tokens: 1000,
        response_format: replyFormat,
      }),
      signal: AbortSignal.timeout(20_000),
    })
    if (!response.ok) {
      console.warn("SurveyTool Assistant gateway status", response.status)
      throw new HttpError(503, "The assistant is temporarily unavailable. Try again later.")
    }
    const result = await response.json()
    return res.status(200).json(readReply(result?.choices?.[0]?.message?.content))
  } catch (error) {
    if (error instanceof HttpError) return res.status(error.status).json({ error: error.message })
    if (error instanceof Error && error.name === "TimeoutError") {
      return res.status(504).json({ error: "The reply took too long. Try again." })
    }
    console.warn("SurveyTool Assistant request failed")
    return res.status(502).json({ error: "The assistant could not reply. Try again." })
  }
}
