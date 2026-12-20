import { planReview } from "./_reviewIntent.js"
import { validAgentText } from "../src/lib/conformanceIntent.js"
import type { VercelRequest, VercelResponse } from "@vercel/node"
import { createClient } from "@supabase/supabase-js"
import { HttpError, authenticatedUser } from "./_lib.js"
import { assistantQuestionLimit, assistantAnswerLimit, assistantPriorTurns } from "../src/lib/assistantChat.js"
import type { AssistantMessage, AssistantReply } from "../src/lib/assistantChat.js"
import { replyFromGuide, surveyAssistantGuides } from "../src/lib/assistantGuideReply.js"

const guideTitles = new Map<string, string>()
for (const guide of surveyAssistantGuides) {
  if (!guideTitles.has(guide.to)) guideTitles.set(guide.to, guide.title)
}

const instructions = `You are the SurveyTool.io assistant for surveyors. Help users select and use the available tools and troubleshoot imports. Use the verified SurveyTool guides below for facts about the site. Answer in the language of the user's latest question. Keep replies concise and use numbered steps when useful. If a format or workflow is unclear, ask one focused question. If a tool cannot do what the user asks, suggest the closest documented workflow or Help & Feedback. For site navigation, select up to three relevant tool paths from the reply schema; the app displays links separately. Write the answer in plain text.

Only use the public tool guides and this chat. You have no access to files, fields, reports, account records or private projects. Ask users to describe the file format, error message or column headers without private details. Never invent a project tolerance, units, coordinate system, datum, measured value, or sign-off. For conformance and field decisions, guide the user to confirm their job specification and inputs and use the corresponding tool. Keep the conversation about surveying workflows on SurveyTool.

SurveyTool guides:
${surveyAssistantGuides.map(({ title, to, text }) => `- ${title} (${to}): ${text}`).join("\n")}`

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
  const page = "page" in value && typeof value.page === "string" && guideTitles.has(value.page) ? value.page : undefined
  return { messages, page }
}

function readReply(content: unknown): AssistantReply | null {
  if (typeof content !== "string") return null
  let reply: { answer?: unknown; toolPaths?: unknown } | null
  try {
    reply = JSON.parse(content)
  } catch {
    return null
  }
  if (typeof reply?.answer !== "string" || !reply.answer.trim() || reply.answer.length > assistantAnswerLimit || !Array.isArray(reply.toolPaths)) {
    return null
  }
  const links: AssistantReply["links"] = []
  for (const to of new Set(reply.toolPaths)) {
    const title = typeof to === "string" ? guideTitles.get(to) : undefined
    if (typeof to === "string" && title) links.push({ title, to })
    if (links.length === 3) break
  }
  return { answer: reply.answer.trim(), links }
}

async function requestAiReply(model: string, token: string, messages: AssistantMessage[], page?: string) {
  const title = page ? guideTitles.get(page) : undefined
  const systemMessage = title ? `${instructions}\n\nCurrent SurveyTool page: ${title}.` : instructions
  const reasoningEffort = process.env.AI_GATEWAY_REASONING_EFFORT?.trim()
  try {
    const response = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: systemMessage }, ...messages],
        max_tokens: 1800,
        ...(reasoningEffort ? { reasoning: { effort: reasoningEffort } } : {}),
        response_format: replyFormat,
      }),
      signal: AbortSignal.timeout(20_000),
    })
    if (!response.ok) {
      console.warn("SurveyTool Assistant gateway status", response.status)
      return null
    }
    const result = await response.json()
    const choice = result?.choices?.[0]
    const reply = readReply(choice?.message?.content)
    if (!reply) {
      console.warn("SurveyTool Assistant incomplete gateway reply", {
        finishReason: typeof choice?.finish_reason === "string" ? choice.finish_reason : "unknown",
        completionTokens: typeof result?.usage?.completion_tokens === "number" ? result.usage.completion_tokens : undefined,
      })
    }
    return reply
  } catch (error) {
    console.warn("SurveyTool Assistant gateway request failed", error instanceof Error ? error.name : "UnknownError")
    return null
  }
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
  const projectToken = (typeof requestOidcToken === "string" ? requestOidcToken.trim() : "")
    || process.env.VERCEL_OIDC_TOKEN?.trim()
  const token = projectToken || process.env.AI_GATEWAY_API_KEY?.trim()
  const pilotUsers = (process.env.CONFORMANCE_PILOT_USERS ?? "").split(",").map(id => id.trim()).filter(Boolean)
  const pilot = process.env.VITE_CONFORMANCE_AGENT_ENABLED === "true" && pilotUsers.length > 0
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const supabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (req.method === "GET") {
    const configured = Boolean(enabled && model && token && supabaseUrl && supabaseKey)
    return res.status(200).json({ configured, conformance: Boolean(configured && pilot && projectToken) })
  }
  if (!enabled) return res.status(404).json({ error: "SurveyTool Assistant is unavailable." })
  if (!/^Bearer\s+\S+$/i.test(req.headers.authorization ?? "")) {
    return res.status(401).json({ error: "Sign in to ask SurveyTool." })
  }
  const isReview = req.body?.mode === "review-fsl"
  if (isReview && (Object.keys(req.body).length !== 2 || !validAgentText(req.body.text))) {
    return res.status(400).json({ error: "Enter a short request without project data." })
  }
  const conversation = isReview ? { messages: [] as AssistantMessage[], page: undefined } : readConversation(req.body)
  if (!conversation) return res.status(400).json({ error: "Enter a question of up to 900 characters." })

  if (!supabaseUrl || !supabaseKey) {
    console.warn("SurveyTool Assistant account configuration incomplete")
    return res.status(503).json({ error: "The assistant is unavailable. You can find quick guides in Help & Feedback." })
  }

  try {
    const auth = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { Authorization: req.headers.authorization! } },
    })
    const user = await authenticatedUser(req, auth)
    const retryAfter = takeRequestSlot(user.id)
    if (retryAfter) {
      res.setHeader("Retry-After", String(retryAfter))
      return res.status(429).json({ error: "You’ve sent several questions recently. Try again in a few minutes." })
    }

    const { messages, page } = conversation
    if (isReview) {
      if (!pilot || (!pilotUsers.includes("authenticated") && !pilotUsers.includes(user.id))) {
        return res.status(403).json({ error: "Pilot access required." })
      }
      // Keep the same account access as the pavement tool when billing is enabled.
      if (process.env.VITE_BILLING_ENABLED === "true") {
        const { data, error } = await auth.from("profiles").select("plan").eq("id", user.id).maybeSingle()
        if (error || data?.plan !== "pro") return res.status(403).json({ error: "Pavement tool access required." })
      }
      // Only project OIDC is covered by the project's AI Gateway spend budget.
      if (!model || !projectToken) return res.status(503).json({ error: "Planner unavailable." })
      try {
        const view = await planReview(req.body.text, model, projectToken)
        return res.status(200).json({ view: view ?? "clarify" })
      } catch {
        return res.status(503).json({ error: "Planner unavailable." })
      }
    }
    // Auth.getUser reads server-controlled app metadata, even for an older JWT.
    // Chat access is independent of both Stripe's subscription trial and review-fsl.
    const { data: profile, error } = await auth.from("profiles").select("plan").eq("id", user.id).maybeSingle()
    if (error || !profile || !["pro", "free"].includes(profile.plan)) {
      return res.status(503).json({ error: "Could not verify chat access. Try again." })
    }
    let trialEndsAt: number | null = null
    if (profile.plan === "free") {
      const saved = user.app_metadata?.chat_trial_ends_at
      if (saved === undefined) {
        const secret = process.env.SUPABASE_SECRET_KEY
        if (!secret) return res.status(503).json({ error: "Chat trial unavailable." })
        const admin = createClient(supabaseUrl, secret, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        })
        trialEndsAt = Date.now() + 7 * 86_400_000
        const result = await admin.auth.admin.updateUserById(user.id, {
          app_metadata: { chat_trial_ends_at: trialEndsAt },
        })
        if (result.error || result.data.user?.app_metadata?.chat_trial_ends_at !== trialEndsAt) {
          return res.status(503).json({ error: "Could not start chat trial. Try again." })
        }
      } else if (typeof saved === "number" && Number.isSafeInteger(saved)) {
        trialEndsAt = saved
      } else {
        return res.status(503).json({ error: "Could not verify chat access." })
      }
      if (Date.now() >= trialEndsAt) {
        return res.status(403).json({ code: "chat_trial_expired", trialEndsAt, error: "Your free AI Chat trial has ended." })
      }
    }
    const reply = model && token ? await requestAiReply(model, token, messages, page) : null
    return res.status(200).json({ ...(reply ?? replyFromGuide(messages, page)), trialEndsAt })
  } catch (error) {
    if (error instanceof HttpError) return res.status(error.status).json({ error: error.message })
    console.warn("SurveyTool Assistant request failed")
    return res.status(502).json({ error: "The assistant could not reply. Try again." })
  }
}
