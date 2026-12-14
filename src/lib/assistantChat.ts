export const assistantQuestionLimit = 900
export const assistantAnswerLimit = 2400
export const assistantPriorTurns = 3

export type AssistantMessage = {
  role: "user" | "assistant"
  content: string
}

export type AssistantReply = {
  answer: string
  links: { title: string; to: string }[]
  source?: "guide"
}
