import { useLanguage, useTranslation } from "../i18n/language"
import { useEffect, useRef, useState } from "react"
import type { FormEvent } from "react"
import { ArrowRight, Send, Sparkles, X } from "lucide-react"
import { Link, useLocation } from "react-router-dom"
import { useAuth } from "../context/AuthContext"
import { assistantPriorTurns, assistantQuestionLimit } from "../lib/assistantChat"
import type { AssistantMessage, AssistantReply } from "../lib/assistantChat"

const starterQuestions = [
  "How do I check as-built points against a design TIN?",
  "How do I convert a point CSV to DXF?",
  "Why is my surface missing from the LandXML Viewer?",
]

type Turn = { question: string; reply: AssistantReply }

export default function SurveyAssistant() {
  const { session } = useAuth()
  return <AssistantChat key={session?.user.id ?? "guest"} token={session?.access_token} />
}

function AssistantChat({ token }: { token?: string }) {
  const tr = useTranslation()
  const turkish = useLanguage() === "tr"
  const { profile, session } = useAuth()
  const [end, setEnd] = useState<number | undefined>(() => session?.user.app_metadata?.chat_trial_ends_at)
  const [expired, setExpired] = useState(() => !!end && Date.now() >= end)
  const free = profile?.plan !== "pro"
  useEffect(() => {
    if (!end) return
    const timer = window.setTimeout(() => setExpired(true), Math.max(0, end - Date.now()))
    return () => window.clearTimeout(timer)
  }, [end])
  const { pathname } = useLocation()
  const dialog = useRef<HTMLDialogElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const request = useRef<AbortController | null>(null)
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState("")
  const [pending, setPending] = useState("")
  const [error, setError] = useState("")

  useEffect(() => () => {
    const controller = request.current
    request.current = null
    controller?.abort()
  }, [])
  useEffect(() => {
    if (log.current && dialog.current?.open) log.current.scrollTop = log.current.scrollHeight
  }, [turns, pending])

  function close() {
    dialog.current?.close()
  }

  async function send(question: string) {
    const content = question.trim()
    if (!content || content.length > assistantQuestionLimit || !token || request.current) return

    const messages = turns.slice(-assistantPriorTurns).flatMap<AssistantMessage>(({ question, reply }) => [
      { role: "user", content: question },
      { role: "assistant", content: reply.answer },
    ])
    messages.push({ role: "user", content })

    const controller = new AbortController()
    request.current = controller
    const timeout = window.setTimeout(() => controller.abort(), 25_000)
    setDraft("")
    setError("")
    setPending(content)
    try {
      const response = await fetch("/api/survey-assistant", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messages, page: pathname }),
        signal: controller.signal,
      })
      const reply = await response.json().catch(() => null)
      if (request.current !== controller) return
      if (typeof reply?.trialEndsAt === "number") setEnd(reply.trialEndsAt)
      if (response.status === 403 && reply?.code === "chat_trial_expired") {
        setExpired(true)
        setDraft(content)
        return
      }
      if (!response.ok || typeof reply?.answer !== "string" || !Array.isArray(reply?.links)) {
        setError(typeof reply?.error === "string" ? reply.error : "The assistant could not reply. Try again.")
        setDraft(content)
        return
      }
      setTurns((current) => [...current.slice(-19), { question: content, reply }])
    } catch {
      if (request.current === controller) {
        setError("The connection was interrupted. Try sending your question again.")
        setDraft(content)
      }
    } finally {
      window.clearTimeout(timeout)
      if (request.current === controller) {
        request.current = null
        setPending("")
      }
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void send(draft)
  }

  if (pathname === "/auth") return null
  return (
    <>
      <button
        type="button"
        aria-label={tr("Ask SurveyTool")}
        aria-haspopup="dialog"
        aria-controls="surveytool-assistant"
        onClick={() => {
          dialog.current?.showModal()
          if (log.current) log.current.scrollTop = log.current.scrollHeight
        }}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-cyan-300 px-4 py-3 text-sm font-semibold text-slate-950 shadow-xl shadow-black/30 transition hover:bg-cyan-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300"
      >
        <Sparkles aria-hidden="true" size={18} />
        <span className="hidden sm:inline">{tr("Ask SurveyTool")}</span>
      </button>

      <dialog
        id="surveytool-assistant"
        ref={dialog}
        aria-labelledby="surveytool-assistant-title"
        className="fixed inset-auto right-4 bottom-4 m-0 w-[29rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-3xl border border-cyan-300/30 bg-slate-950 p-0 text-slate-100 shadow-2xl shadow-black/50 backdrop:bg-slate-950/45"
      >
        <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
          <header className="flex flex-none items-center gap-3 border-b border-white/10 bg-slate-900 px-5 py-4">
            <Sparkles aria-hidden="true" size={23} className="text-cyan-300" />
            <h2 id="surveytool-assistant-title" className="flex-1 text-lg font-semibold">{tr("Ask SurveyTool")}</h2>
            <button type="button" onClick={close} aria-label={tr("Close assistant")} className="rounded-full p-2 text-slate-300 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-cyan-300">
              <X aria-hidden="true" size={20} />
            </button>
          </header>

          {token ? (
            <>
              <div ref={log} role="log" aria-label={tr("Conversation")} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
                {turns.length === 0 && !pending && !(free && expired) && (
                  <div className="space-y-3">
                    <p className="text-sm leading-6 text-slate-300">{tr("Find the right tool or get help with an import or a survey check.")}</p>
                    {starterQuestions.map((question) => (
                      <button key={question} type="button" onClick={() => void send(tr(question))} className="block w-full rounded-xl border border-white/10 px-3 py-2.5 text-left text-sm text-cyan-100 hover:border-cyan-300/60 hover:bg-cyan-300/5 focus-visible:outline-2 focus-visible:outline-cyan-300">
                        {tr(question)}
                      </button>
                    ))}
                  </div>
                )}
                {turns.map(({ question, reply }, index) => (
                  <div key={index} className="space-y-3">
                    <p className="ml-7 rounded-2xl bg-cyan-300/10 px-4 py-3 text-sm leading-6 wrap-anywhere">{question}</p>
                    <div className="mr-4 rounded-2xl bg-slate-900 px-4 py-3 text-sm leading-6 text-slate-200">
                      {reply.source === "guide" && (
                        <p className="mb-2 text-xs text-slate-400">{tr("From SurveyTool’s guides · Live AI unavailable")}</p>
                      )}
                      <p className="whitespace-pre-wrap wrap-anywhere">{reply.answer}</p>
                      {reply.links.length > 0 && (
                        <ul className="mt-3 flex flex-wrap gap-2">
                          {reply.links.map(({ title, to }) => (
                            <li key={to}>
                              <Link to={to} onClick={close} className="inline-flex items-center gap-1.5 rounded-full border border-cyan-300/25 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-300/10 focus-visible:outline-2 focus-visible:outline-cyan-300">
                                {title}<ArrowRight aria-hidden="true" size={13} />
                              </Link>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                ))}
                {pending && (
                  <>
                    <p className="ml-7 rounded-2xl bg-cyan-300/10 px-4 py-3 text-sm leading-6 wrap-anywhere">{pending}</p>
                    <p role="status" className="text-sm text-slate-400">{tr("Looking up your question…")}</p>
                  </>
                )}
              </div>

              {free && expired ? (
                <div className="border-t border-white/10 p-4 text-sm">
                  <p>{turkish ? "7 günlük ücretsiz AI Chat denemen sona erdi." : "Your 7-day free AI Chat trial has ended."}</p>
                  <Link to="/dashboard" onClick={close} className="mt-3 inline-block font-semibold text-cyan-200 underline">
                    {turkish ? "Pro planlarını incele" : "View Pro plans"}
                  </Link>
                </div>
              ) : (
              <form onSubmit={submit} className="flex-none space-y-3 border-t border-white/10 p-4">
                {free && <p className="text-xs leading-5 text-cyan-200" role="status">
                  {end ? (turkish ? "Ücretsiz AI Chat denemesinin bitişi " : "Free AI Chat ends ") +
                    new Date(end).toLocaleString(turkish ? "tr-TR" : "en-NZ", { dateStyle: "medium", timeStyle: "short" })
                    : turkish ? "İlk sorunla 7 günlük ücretsiz AI Chat denemen başlar. Kart gerekmez."
                      : "Your first question starts 7 days of free AI Chat. No card required."}
                </p>}
                {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}
                <label htmlFor="surveytool-question" className="sr-only">{tr("Your question")}</label>
                <div className="flex items-end gap-2">
                  <textarea id="surveytool-question" value={draft} onChange={(event) => setDraft(event.target.value)} readOnly={Boolean(pending)} maxLength={assistantQuestionLimit} rows={2} placeholder={tr("Ask a surveying question…")} aria-describedby="surveytool-privacy" className="min-w-0 flex-1 resize-none rounded-xl border border-white/15 bg-slate-900 px-3 py-2 leading-6 outline-none focus:border-cyan-300" />
                  <button type="submit" disabled={!draft.trim() || Boolean(pending)} aria-label={tr("Send question")} className="grid size-11 shrink-0 place-items-center rounded-xl bg-cyan-300 text-slate-950 hover:bg-cyan-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 disabled:opacity-40">
                    <Send aria-hidden="true" size={17} />
                  </button>
                </div>
                <p id="surveytool-privacy" className="text-xs leading-5 text-slate-400">{tr("AI receives your message and current tool page. Remove private project details before sending.")}</p>
              </form>
              )}
            </>
          ) : (
            <div className="overflow-y-auto p-5">
              <p className="text-sm leading-6 text-slate-300">{tr("Sign in to ask about tools, file imports and survey checks.")}</p>
              <Link to={`/auth?next=${encodeURIComponent(pathname)}`} onClick={close} className="mt-4 inline-flex rounded-full bg-cyan-300 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-200">{tr("Sign in")}</Link>
            </div>
          )}
          <div className="flex-none border-t border-white/10 px-5 py-3">
            <Link to="/help" onClick={close} className="text-xs font-semibold text-cyan-200 hover:underline">{tr("Help & Feedback")}</Link>
          </div>
        </div>
      </dialog>
    </>
  )
}
