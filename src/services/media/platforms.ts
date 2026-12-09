import type {Platform} from '../../contracts/index.js'

const PLATFORMS: Array<{hosts: string[]; platform: Platform}> = [
  {hosts: ['youtube.com', 'youtu.be', 'music.youtube.com'], platform: {key: 'youtube', label: 'YouTube'}},
  {hosts: ['x.com', 'twitter.com'], platform: {key: 'x', label: 'X / Twitter'}},
  {hosts: ['instagram.com'], platform: {key: 'instagram', label: 'Instagram'}},
  {hosts: ['threads.net', 'threads.com'], platform: {key: 'threads', label: 'Threads'}},
  {hosts: ['tiktok.com'], platform: {key: 'tiktok', label: 'TikTok'}},
  {hosts: ['vimeo.com'], platform: {key: 'vimeo', label: 'Vimeo'}},
  {hosts: ['twitch.tv'], platform: {key: 'twitch', label: 'Twitch'}},
  {hosts: ['reddit.com', 'v.redd.it'], platform: {key: 'reddit', label: 'Reddit'}},
  {hosts: ['facebook.com', 'fb.watch'], platform: {key: 'facebook', label: 'Facebook'}},
  {hosts: ['loom.com'], platform: {key: 'loom', label: 'Loom'}},
  {hosts: ['linkedin.com'], platform: {key: 'linkedin', label: 'LinkedIn'}},
  {hosts: ['bsky.app'], platform: {key: 'bluesky', label: 'Bluesky'}},
  {hosts: ['soundcloud.com'], platform: {key: 'soundcloud', label: 'SoundCloud'}},
  {hosts: ['bilibili.com'], platform: {key: 'bilibili', label: 'Bilibili'}},
  {hosts: ['dailymotion.com'], platform: {key: 'dailymotion', label: 'Dailymotion'}},
]

export function detectPlatform(url: string): Platform {
  let hostname: string
  try {
    hostname = new URL(url).hostname.toLowerCase()
  } catch {
    return {key: 'unknown', label: 'Unknown site'}
  }

  for (const {hosts, platform} of PLATFORMS) {
    if (hosts.some(h => hostname === h || hostname.endsWith(`.${h}`))) {
      return platform
    }
  }

  return {key: 'generic', label: hostname}
}

export function isProbablyUrl(input: string): boolean {
  try {
    const u = new URL(input.trim())
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

export function timestampUrl(url: string, seconds: number): string | undefined {
  if (!Number.isFinite(seconds) || seconds < 0) return undefined
  const whole = Math.floor(seconds)
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return undefined
  }
  const platform = detectPlatform(url)
  if (platform.key === 'youtube') {
    parsed.searchParams.set('t', `${whole}s`)
    return parsed.toString()
  }
  if (platform.key === 'vimeo') {
    parsed.hash = `t=${whole}s`
    return parsed.toString()
  }
  if (platform.key === 'twitch') {
    const h = Math.floor(whole / 3600)
    const m = Math.floor((whole % 3600) / 60)
    const s = whole % 60
    parsed.searchParams.set('t', `${h}h${m}m${s}s`)
    return parsed.toString()
  }
  if (platform.key === 'loom') {
    parsed.searchParams.set('t', String(whole))
    return parsed.toString()
  }
  return undefined
}
