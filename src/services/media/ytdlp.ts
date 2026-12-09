import {spawn, type ChildProcess} from 'node:child_process'
import {createWriteStream} from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import type {
  Captions,
  Chapter,
  CookieBrowser,
  DownloadChoice,
  DownloadHandlers,
  PlaylistEntry,
  ProbeResult,
  RawFormat,
  VideoInfo,
} from '../../contracts/index.js'
import {formatBytes} from '../../lib/format.js'
import {getDataDir} from '../storage/index.js'
import {commandOutput, commandWorks} from './command.js'
import {cookieArgs} from './cookies.js'

const RELEASE_BASE = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download'
const SUB_SUFFIX = /\.([A-Za-z0-9-]+)\.vtt$/
const MAX_VIDEO_CHOICES = 8
const PROGRESS_PREFIX = 'YOINK|'
const PROGRESS_TEMPLATE = `${PROGRESS_PREFIX}%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.eta)s`

function ytDlpBinDir(): string {
  return path.join(getDataDir(), 'bin')
}

function ytDlpAssetName(): string {
  if (process.platform === 'win32') return 'yt-dlp.exe'
  if (process.platform === 'darwin') return 'yt-dlp_macos'
  return process.arch === 'arm64' ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux'
}

export async function findExistingYtDlp(): Promise<string | undefined> {
  if (await commandWorks('yt-dlp', ['--version'])) return 'yt-dlp'
  const local = path.join(ytDlpBinDir(), process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp')
  if (await commandWorks(local, ['--version'])) return local
  return undefined
}

export async function ensureYtDlp(onStatus: (message: string) => void, signal?: AbortSignal): Promise<string> {
  const existing = await findExistingYtDlp()
  if (existing) return existing

  const binDir = ytDlpBinDir()
  const local = path.join(binDir, process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp')

  onStatus('first run: fetching yt-dlp…')
  await fs.mkdir(binDir, {recursive: true})

  const url = `${RELEASE_BASE}/${ytDlpAssetName()}`
  const response = await fetch(url, {signal})
  if (!response.ok || !response.body) {
    throw new Error(`Could not download yt-dlp (${response.status}). Check your connection and try again.`)
  }

  const tmp = `${local}.download`
  await pipeline(Readable.fromWeb(response.body as never), createWriteStream(tmp), {signal})
  await fs.chmod(tmp, 0o755)
  await fs.rename(tmp, local)
  return local
}

export async function updateYtDlp(ytdlp: string, signal?: AbortSignal): Promise<{updated: boolean; output: string}> {
  return new Promise((resolve, reject) => {
    const child = spawn(ytdlp, ['-U'], {signal})
    let out = ''
    let err = ''
    child.stdout.on('data', chunk => (out += chunk))
    child.stderr.on('data', chunk => (err += chunk))
    child.on('error', reject)
    child.on('close', code => {
      const combined = [out.trim(), err.trim()].filter(Boolean).join('\n')
      if (code === 0) {
        resolve({updated: !/is up to date/i.test(combined), output: combined || 'yt-dlp is up to date.'})
      } else {
        reject(new Error(cleanYtDlpError(err) || combined || `yt-dlp -U exited with code ${code}`))
      }
    })
  })
}

export async function findFfmpeg(): Promise<string | undefined> {
  if (await commandWorks('ffmpeg', ['-version'])) return undefined
  try {
    const mod = await import('ffmpeg-static')
    const ffmpegPath = (mod.default ?? mod) as unknown as string | null
    if (ffmpegPath && (await commandWorks(ffmpegPath, ['-version']))) return ffmpegPath
  } catch {
    return undefined
  }
  return undefined
}

export async function getYtDlpVersion(ytdlp: string): Promise<string | undefined> {
  return commandOutput(ytdlp, ['--version'])
}

export function extractChapters(info: VideoInfo): Chapter[] {
  if (!Array.isArray(info.chapters)) return []
  return info.chapters
    .filter(
      (chapter): chapter is {title: string; start_time: number; end_time: number} =>
        typeof chapter?.title === 'string' &&
        typeof chapter?.start_time === 'number' &&
        typeof chapter?.end_time === 'number',
    )
    .map(chapter => ({
      title: chapter.title.trim(),
      startTime: Math.floor(chapter.start_time),
      endTime: Math.floor(chapter.end_time),
    }))
    .filter(chapter => chapter.title.length > 0)
}

export function extractAvailableLanguages(info: VideoInfo): string[] {
  const langs = new Set<string>()
  for (const key of Object.keys(info.subtitles ?? {})) {
    if (key !== 'live_chat') langs.add(key)
  }
  for (const key of Object.keys(info.automatic_captions ?? {})) {
    if (key !== 'live_chat') langs.add(key)
  }
  return [...langs].sort()
}

export function extractPlaylistEntries(info: VideoInfo): PlaylistEntry[] {
  if (!Array.isArray(info.entries)) return []
  return info.entries
    .filter(entry => Boolean(entry && (entry.webpage_url || entry.url)))
    .map((entry, index) => ({
      id: entry.id || String(index + 1),
      title: entry.title || entry.webpage_url || entry.url || `Item ${index + 1}`,
      url: entry.webpage_url || entry.url || '',
      ...(typeof entry.duration === 'number' ? {duration: entry.duration} : {}),
      ...(typeof entry.uploader === 'string' ? {uploader: entry.uploader} : {}),
    }))
}

export async function probe(
  ytdlp: string,
  url: string,
  opts?: AbortSignal | {signal?: AbortSignal; cookies?: CookieBrowser; playlist?: boolean},
): Promise<ProbeResult> {
  const options = opts && 'aborted' in opts ? {signal: opts} : opts ?? {}
  const args = [
    '-J',
    ...(options.playlist ? ['--flat-playlist'] : ['--no-playlist']),
    '--no-warnings',
    ...cookieArgs(url, options.cookies),
    url,
  ]
  const stdout = await new Promise<string>((resolve, reject) => {
    const child = spawn(ytdlp, args, {signal: options.signal})
    let out = ''
    let stderr = ''
    child.stdout.on('data', chunk => (out += chunk))
    child.stderr.on('data', chunk => (stderr += chunk))
    child.on('error', reject)
    child.on('close', code => {
      if (code !== 0) {
        reject(new Error(cleanYtDlpError(stderr) || `yt-dlp exited with code ${code}`))
      } else {
        resolve(out)
      }
    })
  })

  let info: VideoInfo
  try {
    info = JSON.parse(stdout) as VideoInfo
  } catch {
    throw new Error('Could not parse video info from yt-dlp.')
  }

  const infoJsonPath = path.join(os.tmpdir(), `yoinks-info-${process.pid}-${Date.now()}.json`)
  await fs.writeFile(infoJsonPath, stdout)
  const entries = extractPlaylistEntries(info)
  return {
    info,
    infoJsonPath,
    isPlaylist: info._type === 'playlist' && entries.length > 0,
    entries,
    chapters: extractChapters(info),
    availableLanguages: extractAvailableLanguages(info),
  }
}

export function resolveCaptionLangs(lang?: string): string {
  const value = (lang || 'en').trim()
  if (!value || value === 'auto') return 'en,en-US,en-orig,en-GB'
  if (value === 'en') return 'en,en-orig,en-US'
  return value
}

export async function fetchCaptions(
  opts: {ytdlp: string; url: string; lang?: string; cookies?: CookieBrowser; preferManual?: boolean},
  signal?: AbortSignal,
): Promise<Captions | undefined> {
  const subLang = resolveCaptionLangs(opts.lang)
  const firstFlag: '--write-auto-subs' | '--write-subs' = opts.preferManual ? '--write-subs' : '--write-auto-subs'
  const secondFlag: '--write-auto-subs' | '--write-subs' = opts.preferManual ? '--write-auto-subs' : '--write-subs'

  const first = await fetchCaptionTrack({...opts, subLang}, firstFlag, signal)
  if (first) return first
  if (signal?.aborted) throw new Error('Cancelled.')
  return fetchCaptionTrack({...opts, subLang}, secondFlag, signal)
}

async function fetchCaptionTrack(
  opts: {ytdlp: string; url: string; subLang: string; cookies?: CookieBrowser},
  flag: '--write-auto-subs' | '--write-subs',
  signal?: AbortSignal,
): Promise<Captions | undefined> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'yoinks-captions-'))
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        opts.ytdlp,
        [
          opts.url,
          ...cookieArgs(opts.url, opts.cookies),
          '--skip-download',
          flag,
          '--sub-lang',
          opts.subLang,
          '--sub-format',
          'vtt',
          '--no-playlist',
          '--no-warnings',
          '-o',
          path.join(dir, '%(title).60s.%(ext)s'),
        ],
        {stdio: 'ignore', signal},
      )
      child.on('error', reject)
      child.on('close', () => resolve())
    })
    if (signal?.aborted) throw new Error('Cancelled.')

    const written = (await fs.readdir(dir)).filter(name => name.endsWith('.vtt')).sort()
    const file = written[0]
    if (!file) return undefined
    const langMatch = SUB_SUFFIX.exec(file)
    return {
      vtt: await fs.readFile(path.join(dir, file), 'utf8'),
      name: file.replace(SUB_SUFFIX, ''),
      language: langMatch?.[1] ?? 'en',
      source: flag === '--write-auto-subs' ? 'auto' : 'manual',
    }
  } catch (error) {
    if (signal?.aborted) throw error
    return undefined
  } finally {
    void fs.rm(dir, {recursive: true, force: true})
  }
}

export function buildChoices(info: VideoInfo): DownloadChoice[] {
  const formats = info.formats ?? []
  const choices: DownloadChoice[] = []

  const audioOnly = formats.filter(f => f.acodec && f.acodec !== 'none' && (!f.vcodec || f.vcodec === 'none'))
  const bestAudio = [...audioOnly].sort((a, b) => (b.abr ?? b.tbr ?? 0) - (a.abr ?? a.tbr ?? 0))[0]
  const audioSize = bestAudio?.filesize ?? bestAudio?.filesize_approx

  const videos = formats.filter(f => f.vcodec && f.vcodec !== 'none' && f.height)
  const heights = [...new Set(videos.map(f => f.height as number))].sort((a, b) => b - a)

  for (const height of heights.slice(0, MAX_VIDEO_CHOICES)) {
    const candidates = videos.filter(f => f.height === height)
    const best = [...candidates].sort((a, b) => scoreVideo(b) - scoreVideo(a))[0]!
    const muxed = best.acodec && best.acodec !== 'none'
    const size = (best.filesize ?? best.filesize_approx ?? 0) + (muxed ? 0 : audioSize ?? 0)
    const sizeLabel = size > 0 ? ` · ~${formatBytes(size)}` : ''
    choices.push({
      kind: 'video',
      label: `${height}p · mp4${sizeLabel}`,
      args: [
        '-f',
        `bv*[height=${height}]+ba/b[height=${height}]/bv*[height<=${height}]+ba/b`,
        '--merge-output-format',
        'mp4',
      ],
    })
  }

  if (choices.length === 0) {
    choices.push({
      kind: 'video',
      label: 'best available · mp4',
      args: ['-f', 'bv*+ba/b', '--merge-output-format', 'mp4'],
    })
  }

  const audioSizeLabel = audioSize ? ` · ~${formatBytes(audioSize)}` : ''
  choices.push({
    kind: 'audio',
    label: `audio only · mp3${audioSizeLabel}`,
    args: ['-f', 'ba/b', '-x', '--audio-format', 'mp3', '--audio-quality', '0'],
  })

  choices.push({
    kind: 'transcript',
    label: 'transcript · txt',
    args: ['-f', 'ba/b'],
  })

  return choices
}

export function choiceForPreset(preset: 'best' | 'mp3' | 'transcript' | string): DownloadChoice {
  if (preset === 'mp3' || preset === 'audio') {
    return {
      kind: 'audio',
      label: 'audio only · mp3',
      args: ['-f', 'ba/b', '-x', '--audio-format', 'mp3', '--audio-quality', '0'],
    }
  }
  if (preset === 'transcript') {
    return {
      kind: 'transcript',
      label: 'transcript · txt',
      args: ['-f', 'ba/b'],
    }
  }
  const heightMatch = /^(\d+)p?$/.exec(preset)
  if (heightMatch) {
    const h = Number(heightMatch[1])
    return {
      kind: 'video',
      label: `${h}p · mp4`,
      args: ['-f', `bv*[height<=${h}]+ba/b[height<=${h}]/bv*+ba/b`, '--merge-output-format', 'mp4'],
    }
  }
  return {
    kind: 'video',
    label: 'best available · mp4',
    args: ['-f', 'bv*+ba/b', '--merge-output-format', 'mp4'],
  }
}

function scoreVideo(f: RawFormat): number {
  let score = f.tbr ?? 0
  if (f.ext === 'mp4') score += 10_000
  if (f.vcodec?.startsWith('avc')) score += 5_000
  return score
}

let activeChild: ChildProcess | undefined
process.on('exit', () => activeChild?.kill('SIGTERM'))

export function download(
  opts: {
    ytdlp: string
    ffmpegLocation?: string
    url: string
    infoJsonPath?: string
    choice: DownloadChoice
    outDir: string
    cookies?: CookieBrowser
    section?: string
  },
  handlers: DownloadHandlers,
  signal?: AbortSignal,
): Promise<string> {
  const args = [
    ...(opts.infoJsonPath ? ['--load-info-json', opts.infoJsonPath] : [opts.url]),
    ...cookieArgs(opts.url, opts.cookies),
    ...opts.choice.args,
    ...(opts.section ? ['--download-sections', `*${opts.section}`] : []),
    '--no-playlist',
    '--no-warnings',
    '--newline',
    '--no-quiet',
    '--progress',
    '--progress-template',
    `download:${PROGRESS_TEMPLATE}`,
    '--print',
    'after_move:filepath',
    '--no-simulate',
    '-o',
    path.join(opts.outDir, '%(title).60s.%(ext)s'),
  ]
  if (opts.ffmpegLocation) args.push('--ffmpeg-location', opts.ffmpegLocation)

  return new Promise((resolve, reject) => {
    const child = spawn(opts.ytdlp, args, {signal})
    activeChild = child

    let stderr = ''
    let filepath = ''
    let part = 0
    let totalParts = 1
    let lastDownloaded = 0
    let buffer = ''
    const destinations: string[] = []

    child.stdout.on('data', (chunk: Buffer) => {
      buffer += chunk.toString()
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const rawLine of lines) {
        const line = rawLine.trim()
        if (!line) continue
        if (line.startsWith(PROGRESS_PREFIX)) {
          const [downloaded, total, totalEstimate, speed, eta] = line.slice(PROGRESS_PREFIX.length).split('|')
          const downloadedBytes = toNumber(downloaded) ?? 0
          if (downloadedBytes < lastDownloaded) part++
          lastDownloaded = downloadedBytes
          handlers.onProgress({
            downloadedBytes,
            totalBytes: toNumber(total) ?? toNumber(totalEstimate),
            speed: toNumber(speed),
            eta: toNumber(eta),
            part,
            totalParts,
          })
        } else if (line.includes('Downloading 1 format(s):')) {
          totalParts = (line.split('format(s):')[1] ?? '').trim().split('+').length
        } else if (line.includes('[Merger]') || line.includes('[ExtractAudio]')) {
          const merging = /^\[Merger\] Merging formats into "(.+)"$/.exec(line)?.[1]
          const extracting = /^\[ExtractAudio\] Destination: (.+)$/.exec(line)?.[1]
          const target = merging ?? extracting
          if (target) destinations.push(target)
          handlers.onProcessing()
        } else if (line.startsWith('[download] Destination: ')) {
          destinations.push(line.slice('[download] Destination: '.length))
        } else if (path.isAbsolute(line)) {
          filepath = line
        }
      }
    })
    child.stderr.on('data', chunk => (stderr += chunk))
    child.on('error', reject)
    child.on('close', code => {
      activeChild = undefined
      if (signal?.aborted) {
        void removePartials(destinations)
        reject(new Error('Download cancelled.'))
        return
      }
      if (code === 0 && filepath) {
        resolve(filepath)
      } else {
        reject(new Error(cleanYtDlpError(stderr) || `Download failed (yt-dlp exit code ${code}).`))
      }
    })
  })
}

function removePartials(destinations: string[]): Promise<unknown> {
  return Promise.allSettled(
    destinations
      .flatMap(dest => [dest, `${dest}.part`, `${dest}.ytdl`])
      .map(file => fs.rm(file, {force: true})),
  )
}

function toNumber(value: string | undefined): number | undefined {
  if (!value || value === 'NA' || value === 'None') return undefined
  const n = Number.parseFloat(value)
  return Number.isFinite(n) ? n : undefined
}

export function cleanYtDlpError(stderr: string): string {
  const lines = stderr
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.startsWith('ERROR:'))
  const last = lines.at(-1)
  return last ? last.replace(/^ERROR:\s*(\[[^\]]+\]\s*)?/, '') : ''
}
