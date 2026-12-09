export type Block = {
  start: number
  text: string
}

export type SkipKind = 'sponsor' | 'outro' | 'subscribe'

export type SkippableRegion = {
  start: number
  end: number
  kind: SkipKind
  cues: string[]
}

export type TranscriptFormat = 'txt' | 'md' | 'json' | 'srt'
