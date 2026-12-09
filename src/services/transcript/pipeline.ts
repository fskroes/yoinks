import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type {Block, CookieBrowser, SkippableRegion} from '../../contracts/index.js'
import {formatBytes} from '../../lib/format.js'
import {choiceForPreset, download, fetchCaptions, findFfmpeg} from '../media/index.js'
import {parseCaptions} from './captions.js'
import {detectSkippableRegions} from './skippable.js'
import {ensureWhisperModel, findWhisper, transcribe} from './transcribe.js'

export type TranscriptResult = {
  blocks: Block[]
  regions: SkippableRegion[]
  source: 'captions-auto' | 'captions-manual' | 'whisper'
  language: string
  suggestedName?: string
}

export async function obtainTranscript(
  opts: {
    ytdlp: string
    url: string
    lang?: string
    cookies?: CookieBrowser
    whisperModel?: string
    infoJsonPath?: string
  },
  callbacks?: {
    onStatus?: (status: string) => void
    onPercent?: (percent: number) => void
  },
  signal?: AbortSignal,
): Promise<TranscriptResult> {
  callbacks?.onStatus?.('looking for captions…')
  const captions = await fetchCaptions(
    {ytdlp: opts.ytdlp, url: opts.url, lang: opts.lang, cookies: opts.cookies},
    signal,
  )
  const captionBlocks = captions ? parseCaptions(captions.vtt) : []
  if (captions && captionBlocks.length > 0) {
    return {
      blocks: captionBlocks,
      regions: detectSkippableRegions(captionBlocks),
      source: captions.source === 'manual' ? 'captions-manual' : 'captions-auto',
      language: captions.language,
      suggestedName: captions.name,
    }
  }

  const whisper = await findWhisper()
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'yoinks-transcribe-'))
  try {
    const ffmpegLocation = await findFfmpeg()
    callbacks?.onStatus?.('fetching the audio…')
    const choice = choiceForPreset('transcript')
    const base = {
      ytdlp: opts.ytdlp,
      ffmpegLocation,
      url: opts.url,
      choice,
      outDir: tmpDir,
      cookies: opts.cookies,
    }
    const handlers = {
      onProgress: (progress: {downloadedBytes: number; totalBytes?: number}) => {
        callbacks?.onStatus?.(
          `fetching the audio… ${formatBytes(progress.downloadedBytes)}${
            progress.totalBytes ? ` / ${formatBytes(progress.totalBytes)}` : ''
          }`,
        )
      },
      onProcessing: () => callbacks?.onStatus?.('fetching the audio…'),
    }
    let mediaPath: string
    try {
      mediaPath = await download({...base, infoJsonPath: opts.infoJsonPath}, handlers, signal)
    } catch (error) {
      if (signal?.aborted) throw error
      mediaPath = await download(base, handlers, signal)
    }
    const model = await ensureWhisperModel(
      status => callbacks?.onStatus?.(status),
      signal,
      opts.whisperModel,
    )
    if (signal?.aborted) throw new Error('Cancelled.')
    callbacks?.onStatus?.('recognising the audio…')
    const blocks = await transcribe(
      {mediaPath, ffmpeg: ffmpegLocation, whisper, model, lang: opts.lang},
      percent => callbacks?.onPercent?.(percent),
      signal,
    )
    if (!blocks.length) throw new Error('No speech found in this video.')
    return {
      blocks,
      regions: detectSkippableRegions(blocks),
      source: 'whisper',
      language: opts.lang || 'en',
      suggestedName: path.parse(mediaPath).name,
    }
  } finally {
    void fs.rm(tmpDir, {recursive: true, force: true})
  }
}
