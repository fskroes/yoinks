export type Receipt = {
  at: number
  text: string
  overlap?: number
  jumpUrl?: string
}

export type Answer = {
  gist: string
  receipts: Receipt[]
}

export type ParsedAnswer = {
  answer: Answer | undefined
  dropped: number
}

export type AnswerMode = 'qa' | 'summary' | 'chapters' | 'quotes'

export type Turn = {
  text: string
  conversation: string
}

export type Assistant = {
  id: string
  name: string
  command: string
  argsFor: () => string[]
  resumeArgsFor: (conversation: string) => string[]
  parse: (stdout: string) => Turn
}
