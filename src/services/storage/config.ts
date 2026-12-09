import fs from 'node:fs'
import path from 'node:path'
import type {CookieBrowser, TranscriptFormat, YoinksConfig} from '../../contracts/index.js'
import {getConfigFile, getDefaultOutDir} from './paths.js'

const COOKIE_BROWSERS = new Set<CookieBrowser>([
  'auto',
  'none',
  'safari',
  'chrome',
  'firefox',
  'brave',
  'edge',
  'chromium',
])

const TRANSCRIPT_FORMATS = new Set<TranscriptFormat>(['txt', 'md', 'json', 'srt'])
const THEMES = new Set<YoinksConfig['theme']>(['auto', 'light', 'dark'])
const ASSISTANTS = new Set(['auto', 'claude', 'codex', 'gemini'])

export const CONFIG_KEYS: Array<keyof YoinksConfig> = [
  'outDir',
  'lang',
  'cookies',
  'assistant',
  'whisperModel',
  'transcriptFormat',
  'theme',
  'timeoutMs',
]

export function defaultConfig(): YoinksConfig {
  return {
    outDir: getDefaultOutDir(),
    lang: 'en',
    cookies: 'auto',
    assistant: 'auto',
    whisperModel: 'ggml-base.bin',
    transcriptFormat: 'txt',
    theme: 'auto',
    timeoutMs: 120_000,
  }
}

export function isConfigKey(key: string): key is keyof YoinksConfig {
  return (CONFIG_KEYS as string[]).includes(key)
}

export function parseConfigValue<K extends keyof YoinksConfig>(
  key: K,
  raw: string,
): {value?: YoinksConfig[K]; error?: string} {
  const trimmed = raw.trim()
  if (key === 'outDir') {
    if (!trimmed) return {error: 'outDir cannot be empty'}
    return {value: trimmed as YoinksConfig[K]}
  }
  if (key === 'lang') {
    if (!/^[a-zA-Z0-9,_-]+$/.test(trimmed)) return {error: `invalid lang "${trimmed}"`}
    return {value: trimmed as YoinksConfig[K]}
  }
  if (key === 'cookies') {
    if (!COOKIE_BROWSERS.has(trimmed as CookieBrowser)) {
      return {error: `unknown cookies browser "${trimmed}" (use: ${[...COOKIE_BROWSERS].join(', ')})`}
    }
    return {value: trimmed as YoinksConfig[K]}
  }
  if (key === 'assistant') {
    const normalized = trimmed.toLowerCase()
    if (!ASSISTANTS.has(normalized)) {
      return {error: `unknown assistant "${trimmed}" (use: ${[...ASSISTANTS].join(', ')})`}
    }
    return {value: normalized as YoinksConfig[K]}
  }
  if (key === 'whisperModel') {
    if (!trimmed) return {error: 'whisperModel cannot be empty'}
    return {value: trimmed as YoinksConfig[K]}
  }
  if (key === 'transcriptFormat') {
    if (!TRANSCRIPT_FORMATS.has(trimmed as TranscriptFormat)) {
      return {error: `unknown transcriptFormat "${trimmed}" (use: txt, md, json, srt)`}
    }
    return {value: trimmed as YoinksConfig[K]}
  }
  if (key === 'theme') {
    if (!THEMES.has(trimmed as YoinksConfig['theme'])) {
      return {error: `unknown theme "${trimmed}" (use: auto, light, dark)`}
    }
    return {value: trimmed as YoinksConfig[K]}
  }
  if (key === 'timeoutMs') {
    const n = Number(trimmed)
    if (!Number.isFinite(n) || n < 5000 || n > 600_000) {
      return {error: 'timeoutMs must be between 5000 and 600000'}
    }
    return {value: Math.round(n) as YoinksConfig[K]}
  }
  return {error: `unknown config key "${String(key)}"`}
}

export function loadConfig(): YoinksConfig {
  const base = defaultConfig()
  try {
    const raw = JSON.parse(fs.readFileSync(getConfigFile(), 'utf8')) as Record<string, unknown>
    if (!raw || typeof raw !== 'object') return base
    const merged: YoinksConfig = {...base}
    for (const key of CONFIG_KEYS) {
      const value = raw[key]
      if (value === undefined || value === null) continue
      const parsed = parseConfigValue(key, String(value))
      if (parsed.value !== undefined) {
        ;(merged as Record<string, unknown>)[key] = parsed.value
      }
    }
    return merged
  } catch {
    return base
  }
}

export function saveConfig(config: YoinksConfig): YoinksConfig {
  const file = getConfigFile()
  fs.mkdirSync(path.dirname(file), {recursive: true})
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`)
  return config
}

export function setConfigKey<K extends keyof YoinksConfig>(
  key: K,
  raw: string,
): {config?: YoinksConfig; error?: string} {
  const parsed = parseConfigValue(key, raw)
  if (parsed.error || parsed.value === undefined) return {error: parsed.error}
  const next = {...loadConfig(), [key]: parsed.value}
  return {config: saveConfig(next)}
}

export function resetConfig(): YoinksConfig {
  const defaults = defaultConfig()
  return saveConfig(defaults)
}
