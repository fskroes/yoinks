import type {Answer, AnswerMode, Block, ParsedAnswer, Receipt, SkippableRegion} from '../../contracts/index.js'
import {timestampUrl} from '../media/index.js'
import {renderTranscript, stamp} from '../transcript/index.js'

const RECEIPT = /^(?:[-*•]\s+)?\[(?:(\d+):)?(\d+):(\d{2})]\s*(.+)$/

function normalizeWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(word => word.length >= 3),
  )
}

export function receiptOverlap(receiptText: string, blockText: string): number {
  const receiptWords = normalizeWords(receiptText)
  if (receiptWords.size === 0) return 0
  const blockWords = normalizeWords(blockText)
  let hits = 0
  for (const word of receiptWords) {
    if (blockWords.has(word)) hits += 1
  }
  return Math.round((hits / receiptWords.size) * 100) / 100
}

export function buildPrompt(opts: {
  title?: string
  url: string
  blocks: Block[]
  regions: SkippableRegion[]
  question: string
  mode?: AnswerMode
}): string {
  const mode = opts.mode ?? 'qa'
  const taskLine =
    mode === 'summary'
      ? 'Summarize the main points of this source, using only the transcript below.'
      : mode === 'chapters'
        ? 'Outline the main topics covered in this source in order, using only the transcript below.'
        : mode === 'quotes'
          ? 'Extract the sharpest verbatim quotes from this source, using only the transcript below.'
          : 'Answer a question about one source, using only the transcript below.'

  return [
    taskLine,
    '',
    'Rules:',
    '- Answer in plain prose, at most three sentences, with no timestamps in it. If the',
    '  transcript does not answer the question, say so in one sentence and write nothing else.',
    '- After the prose, back it with source lines. Each is one line beginning with the timestamp',
    '  it came from — copied exactly from the block it came from, in the form [m:ss] — followed',
    "  by the source's own words, quoted verbatim where possible. Quote the shortest span that",
    '  carries the point.',
    '- Give the fewest source lines that back the prose, and at most 5.',
    '- Write nothing before the prose and nothing after the source lines — no greeting,',
    '  no closing line.',
    '- State what the source says. Never rate it, recommend it, or say whether it is worth',
    '  watching — the person decides that.',
    '- Spans marked "skippable" are sponsor reads and sign-offs, not the source. Do not answer from them.',
    '',
    `Question: ${opts.question}`,
    '',
    'Transcript:',
    '',
    renderTranscript({title: opts.title, url: opts.url, blocks: opts.blocks, regions: opts.regions}),
  ].join('\n')
}

export function buildExpansionPrompt(receipt: Receipt): string {
  return [
    `Say more about this: [${stamp(receipt.at)}] ${receipt.text}`,
    '',
    'Answer from the transcript near that time and about its subject only.',
    'Same rules as before: prose of at most three sentences, then at most 5',
    'source lines with their exact timestamps.',
  ].join('\n')
}

export function buildFollowUpPrompt(question: string): string {
  return [
    `Question: ${question}`,
    '',
    'Answer from the same transcript, under the same rules as before.',
  ].join('\n')
}

export function parseAnswer(raw: string, blocks: Block[], url?: string): ParsedAnswer {
  const blockByStart = new Map(blocks.map(block => [block.start, block]))
  const receipts: Receipt[] = []
  const prose: string[] = []
  let dropped = 0

  for (const rawLine of raw.split('\n')) {
    const line = rawLine.trim()
    if (!line) continue
    const hit = RECEIPT.exec(line)
    if (!hit) {
      prose.push(line)
      continue
    }
    const at = (hit[1] ? Number(hit[1]) * 3600 : 0) + Number(hit[2]) * 60 + Number(hit[3])
    const block = blockByStart.get(at)
    if (!block) {
      dropped += 1
      continue
    }
    const text = hit[4]!.trim()
    if (url) {
      const jumpUrl = timestampUrl(url, at)
      receipts.push({
        at,
        text,
        overlap: receiptOverlap(text, block.text),
        ...(jumpUrl ? {jumpUrl} : {}),
      })
    } else {
      receipts.push({at, text})
    }
  }

  if (!receipts.length || !prose.length) return {answer: undefined, dropped}
  return {answer: {gist: prose.join(' '), receipts}, dropped}
}

export function renderAnswerMarkdown(opts: {
  title?: string
  url: string
  question: string
  answer: Answer
  dropped: number
}): string {
  const lines = [
    `# ${opts.title || opts.url}`,
    '',
    `Source: ${opts.url}`,
    `Question: ${opts.question}`,
    '',
    opts.answer.gist,
    '',
    '## Receipts',
    '',
    ...opts.answer.receipts.map(receipt => {
      const link = receipt.jumpUrl || timestampUrl(opts.url, receipt.at)
      const label = link ? `[${stamp(receipt.at)}](${link})` : `[${stamp(receipt.at)}]`
      return `- ${label} ${receipt.text}`
    }),
  ]
  if (opts.dropped > 0) {
    lines.push('', `> ${opts.dropped} unverified receipt(s) dropped by timestamp gate.`)
  }
  return `${lines.join('\n')}\n`
}
