import type {CookieBrowser} from './media.js'
import type {TranscriptFormat} from './transcript.js'

export type YoinksConfig = {
  outDir: string
  lang: string
  cookies: CookieBrowser
  assistant: string
  whisperModel: string
  transcriptFormat: TranscriptFormat
  theme: 'auto' | 'light' | 'dark'
  timeoutMs: number
}

export type RecentRow = {
  id?: string
  url: string
  title: string
  artifact: string
  at: string
  filepath?: string
}

export type Asked =
  | {kind: 'question'; question: string}
  | {kind: 'expansion'; second: number}
  | {kind: 'summary'}
  | {kind: 'chapters'}
  | {kind: 'quotes'}

export type Ask = {
  at: string
  url: string
  title: string
  receipts: number
  dropped: number
} & Asked
