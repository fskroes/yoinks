import {spawn} from 'node:child_process'
import {createWriteStream} from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import type {Block} from '../../contracts/index.js'
import {formatBytes} from '../../lib/format.js'
import {commandWorks} from '../media/index.js'
import {getDataDir} from '../storage/index.js'
import {parseCaptions} from './captions.js'

const DEFAULT_MODEL_NAME = 'ggml-base.bin'
const MODEL_BASE_URL = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main'
const NOISE_ONLY = /^[[(][^\])]*[\])]$/

function modelDir(): string {
  return path.join(getDataDir(), 'models')
}

function run(
  cmd: string,
  args: string[],
  signal?: AbortSignal,
  onStderrLine?: (line: string) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {signal})
    let stdout = ''
    let stderr = ''
    let buffer = ''
    child.stdout.on('data', chunk => (stdout += chunk))
    child.stderr.on('data', chunk => {
      stderr += chunk
      if (!onStderrLine) return
      buffer += chunk.toString()
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) onStderrLine(line)
    })
    child.on('error', reject)
    child.on('close', code => {
      if (code === 0) resolve(stdout)
      else reject(new Error(stderr.trim().split('\n').filter(Boolean).at(-1) || `${cmd} exited with code ${code}`))
    })
  })
}

export async function findWhisper(): Promise<string> {
  for (const cmd of ['whisper-cli', 'whisper-cpp']) {
    if (await commandWorks(cmd, ['--help'])) return cmd
  }
  throw new Error(
    'Transcribing needs whisper.cpp — install it with “brew install whisper-cpp” and try again.',
  )
}

export async function ensureWhisperModel(
  onStatus: (message: string) => void,
  signal?: AbortSignal,
  modelName?: string,
): Promise<string> {
  const override = process.env['YOINKS_WHISPER_MODEL']
  if (override) {
    await fs.access(override).catch(() => {
      throw new Error(`Whisper model not found at $YOINKS_WHISPER_MODEL (${override}).`)
    })
    return override
  }

  const chosen = (modelName || DEFAULT_MODEL_NAME).trim()
  if (path.isAbsolute(chosen)) {
    await fs.access(chosen).catch(() => {
      throw new Error(`Whisper model not found at ${chosen}.`)
    })
    return chosen
  }

  const dir = modelDir()
  const local = path.join(dir, chosen)
  for (const candidate of [local, path.join(os.homedir(), '.cache', 'whisper', chosen)]) {
    if (await fs.access(candidate).then(() => true, () => false)) return candidate
  }

  await fs.mkdir(dir, {recursive: true})
  const response = await fetch(`${MODEL_BASE_URL}/${chosen}`, {signal})
  if (!response.ok || !response.body) {
    throw new Error(`Could not download the whisper model (${response.status}). Check your connection and try again.`)
  }

  const total = Number(response.headers.get('content-length'))
  let downloaded = 0
  const progress = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      downloaded += chunk.byteLength
      onStatus(
        `first run: fetching whisper model… ${formatBytes(downloaded)}${total ? ` / ${formatBytes(total)}` : ''}`,
      )
      controller.enqueue(chunk)
    },
  })

  onStatus('first run: fetching whisper model…')
  const tmp = `${local}.download`
  await pipeline(Readable.fromWeb(response.body.pipeThrough(progress) as never), createWriteStream(tmp), {signal})
  await fs.rename(tmp, local)
  return local
}

export async function transcribe(
  opts: {mediaPath: string; ffmpeg?: string; whisper: string; model: string; lang?: string},
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
): Promise<Block[]> {
  const stem = path.join(os.tmpdir(), `yoinks-audio-${process.pid}-${Date.now()}`)
  const wav = `${stem}.wav`
  const vtt = `${stem}.vtt`
  const langArg = opts.lang && opts.lang !== 'auto' ? opts.lang.split(',')[0]!.split('-')[0]! : undefined
  try {
    await run(
      opts.ffmpeg ?? 'ffmpeg',
      ['-y', '-i', opts.mediaPath, '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav],
      signal,
    )
    const whisperArgs = [
      '-m',
      opts.model,
      '-f',
      wav,
      ...(langArg ? ['-l', langArg] : []),
      '--no-prints',
      '--print-progress',
      '-ovtt',
      '-of',
      stem,
    ]
    await run(opts.whisper, whisperArgs, signal, line => {
      const percent = /progress\s*=\s*(\d+)%/.exec(line)?.[1]
      if (percent) onProgress(Math.min(1, Number(percent) / 100))
    })
    return parseWhisperVtt(await fs.readFile(vtt, 'utf8'))
  } finally {
    void fs.rm(wav, {force: true})
    void fs.rm(vtt, {force: true})
  }
}

export function parseWhisperVtt(vtt: string): Block[] {
  return parseCaptions(
    vtt
      .split('\n')
      .filter(line => !NOISE_ONLY.test(line.trim()))
      .join('\n'),
  )
}
