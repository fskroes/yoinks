export type Platform = {
  key: string
  label: string
}

export type Chapter = {
  title: string
  startTime: number
  endTime: number
}

export type RawFormat = {
  format_id: string
  ext?: string
  vcodec?: string
  acodec?: string
  height?: number
  width?: number
  abr?: number
  tbr?: number
  filesize?: number
  filesize_approx?: number
}

export type PlaylistEntry = {
  id: string
  title: string
  url: string
  duration?: number
  uploader?: string
}

export type VideoInfo = {
  id?: string
  title: string
  uploader?: string
  duration?: number
  webpage_url?: string
  extractor_key?: string
  formats?: RawFormat[]
  chapters?: Array<{title?: string; start_time?: number; end_time?: number}>
  subtitles?: Record<string, unknown>
  automatic_captions?: Record<string, unknown>
  _type?: string
  entries?: Array<{
    id?: string
    title?: string
    url?: string
    webpage_url?: string
    duration?: number
    uploader?: string
  }>
}

export type ProbeResult = {
  info: VideoInfo
  infoJsonPath: string
  isPlaylist: boolean
  entries: PlaylistEntry[]
  chapters: Chapter[]
  availableLanguages: string[]
}

export type Captions = {
  vtt: string
  name: string
  language: string
  source: 'auto' | 'manual'
}

export type DownloadChoice = {
  label: string
  kind: 'video' | 'audio' | 'transcript'
  args: string[]
}

export type DownloadProgress = {
  downloadedBytes: number
  totalBytes?: number
  speed?: number
  eta?: number
  part: number
  totalParts: number
}

export type DownloadHandlers = {
  onProgress: (progress: DownloadProgress) => void
  onProcessing: () => void
}

export type CookieBrowser = 'auto' | 'none' | 'safari' | 'chrome' | 'firefox' | 'brave' | 'edge' | 'chromium'
