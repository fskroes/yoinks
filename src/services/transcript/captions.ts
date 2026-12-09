import type {Block} from '../../contracts/index.js'

const CUE_START = /^(?:(\d\d):)?(\d\d):(\d\d)\.\d{3} --> /
const TAG = /<[^>]+>/g
const HEADER = /^(WEBVTT|Kind:|Language:)/
const PARAGRAPH_SECONDS = 45

type Cue = {start: number; words: string[]}

function readCues(vtt: string): Cue[] {
  const cues: Cue[] = []
  let start: number | undefined
  let buffer: string[] = []

  const flush = () => {
    if (start !== undefined && buffer.length) cues.push({start, words: buffer.join(' ').split(/\s+/)})
  }

  for (const raw of vtt.split(/\r?\n/)) {
    const at = CUE_START.exec(raw)
    if (at) {
      flush()
      const hours = at[1] ? Number(at[1]) : 0
      start = hours * 3600 + Number(at[2]) * 60 + Number(at[3])
      buffer = []
      continue
    }
    const line = raw.replace(TAG, '').trim()
    if (line && !HEADER.test(line)) buffer.push(line)
  }
  flush()
  return cues
}

function stripRollingOverlap(cues: Cue[]): Cue[] {
  const fresh: Cue[] = []
  let previous: string[] = []
  for (const {start, words} of cues) {
    let overlap = 0
    for (let k = Math.min(previous.length, words.length); k > 0; k--) {
      if (previous.slice(-k).every((word, i) => word === words[i])) {
        overlap = k
        break
      }
    }
    const rest = words.slice(overlap)
    if (rest.length) fresh.push({start, words: rest})
    previous = words
  }
  return fresh
}

function paragraphs(cues: Cue[]): Block[] {
  const blocks: Block[] = []
  let start: number | undefined
  let words: string[] = []
  for (const cue of cues) {
    if (start === undefined) start = cue.start
    words.push(...cue.words)
    if (cue.start - start >= PARAGRAPH_SECONDS) {
      blocks.push({start, text: words.join(' ')})
      start = undefined
      words = []
    }
  }
  if (start !== undefined && words.length) blocks.push({start, text: words.join(' ')})
  return blocks
}

export function parseCaptions(vtt: string): Block[] {
  return paragraphs(stripRollingOverlap(readCues(vtt)))
}
