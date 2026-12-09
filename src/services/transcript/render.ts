import type {Block, Chapter, SkippableRegion, TranscriptFormat} from '../../contracts/index.js'
import {timestampUrl} from '../media/index.js'

export function stamp(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = String(seconds % 60).padStart(2, '0')
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`
}

function srtStamp(seconds: number): string {
  const hours = String(Math.floor(seconds / 3600)).padStart(2, '0')
  const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')
  const rest = String(Math.floor(seconds % 60)).padStart(2, '0')
  return `${hours}:${minutes}:${rest},000`
}

function header(opts: {title?: string; url: string}): string {
  return [opts.title, opts.url].filter(Boolean).join('\n')
}

export function renderTranscript(opts: {
  title?: string
  url: string
  blocks: Block[]
  regions: SkippableRegion[]
}): string {
  const marked = new Map(opts.regions.map(region => [region.start, region]))
  const lastStart = opts.blocks.at(-1)?.start ?? 0

  const body = opts.blocks.map(block => {
    const region = marked.get(block.start)
    const until = region && region.end > lastStart ? 'end' : region ? stamp(region.end) : ''
    const mark = region
      ? `--- skippable · ${region.kind} · ${stamp(region.start)}–${until}\n` +
        `    ${region.cues.map(cue => `"${cue}"`).join(', ')}\n`
      : ''
    return `${mark}[${stamp(block.start)}] ${block.text}`
  })

  return `${header(opts)}\n\n${body.join('\n\n')}\n`
}

export function renderTranscriptFormat(
  opts: {
    title?: string
    url: string
    blocks: Block[]
    regions: SkippableRegion[]
    chapters?: Chapter[]
    language?: string
  },
  format: TranscriptFormat = 'txt',
): string {
  if (format === 'txt') return renderTranscript(opts)

  if (format === 'json') {
    return `${JSON.stringify(
      {
        title: opts.title ?? null,
        url: opts.url,
        language: opts.language ?? null,
        chapters: opts.chapters ?? [],
        skippableRegions: opts.regions,
        blocks: opts.blocks.map(block => ({
          start: block.start,
          stamp: stamp(block.start),
          jumpUrl: timestampUrl(opts.url, block.start) ?? null,
          text: block.text,
        })),
      },
      null,
      2,
    )}\n`
  }

  if (format === 'srt') {
    const lines = opts.blocks.map((block, index) => {
      const end = opts.blocks[index + 1]?.start ?? block.start + 45
      return `${index + 1}\n${srtStamp(block.start)} --> ${srtStamp(end)}\n${block.text}`
    })
    return `${lines.join('\n\n')}\n`
  }

  const marked = new Map(opts.regions.map(region => [region.start, region]))
  const lastStart = opts.blocks.at(-1)?.start ?? 0
  const heading = opts.title ? `# ${opts.title}\n\n${opts.url}` : `# Transcript\n\n${opts.url}`
  const chaptersSection =
    opts.chapters && opts.chapters.length > 0
      ? `\n\n## Chapters\n\n${opts.chapters
          .map(ch => {
            const link = timestampUrl(opts.url, ch.startTime)
            const timeLabel = link ? `[${stamp(ch.startTime)}](${link})` : `\`${stamp(ch.startTime)}\``
            return `- ${timeLabel} ${ch.title}`
          })
          .join('\n')}`
      : ''

  const body = opts.blocks.map(block => {
    const region = marked.get(block.start)
    const until = region && region.end > lastStart ? 'end' : region ? stamp(region.end) : ''
    const note = region
      ? `> Skippable (${region.kind}, ${stamp(region.start)}-${until}): ${region.cues.map(c => `"${c}"`).join(', ')}\n\n`
      : ''
    const link = timestampUrl(opts.url, block.start)
    const timeLabel = link ? `[[${stamp(block.start)}]](${link})` : `**[${stamp(block.start)}]**`
    return `${note}${timeLabel} ${block.text}`
  })

  return `${heading}${chaptersSection}\n\n## Transcript\n\n${body.join('\n\n')}\n`
}
