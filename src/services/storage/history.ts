import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type {RecentRow} from '../../contracts/index.js'
import {getHistoryFile} from './paths.js'

const LIMIT = 50

export const ASKED = 'asked'

export function rowIdForUrl(url: string): string {
  return createHash('sha256').update(url).digest('hex').slice(0, 8)
}

type RawRecentRow = {
  id?: string
  url: string
  title: string
  artifact: string
  at: string
  filepath?: string
}

const isRawRow = (value: unknown): value is RawRecentRow =>
  typeof value === 'object' &&
  value !== null &&
  ['url', 'title', 'artifact', 'at'].every(key => typeof (value as Record<string, unknown>)[key] === 'string')

export function parseHistory(value: unknown): RecentRow[] {
  if (!Array.isArray(value)) return []
  return value
    .filter(isRawRow)
    .slice(0, LIMIT)
    .map(row => ({
      id: typeof row.id === 'string' && row.id.trim() ? row.id : rowIdForUrl(row.url),
      url: row.url,
      title: row.title,
      artifact: row.artifact,
      at: row.at,
      ...(typeof row.filepath === 'string' && row.filepath ? {filepath: row.filepath} : {}),
    }))
}

export function mergeRow(entry: Omit<RecentRow, 'id'> & {id?: string}, list: RecentRow[]): RecentRow[] {
  const id = entry.id || rowIdForUrl(entry.url)
  const previous = list.find(item => item.url === entry.url)
  const artifact =
    entry.artifact === ASKED && previous && previous.artifact !== ASKED ? previous.artifact : entry.artifact
  const filepath = entry.filepath ?? previous?.filepath
  const merged: RecentRow = {
    id,
    url: entry.url,
    title: entry.title,
    artifact,
    at: entry.at,
    ...(filepath ? {filepath} : {}),
  }
  return [merged, ...list.filter(item => item.url !== entry.url)].slice(0, LIMIT)
}

export function loadHistory(): RecentRow[] {
  try {
    return parseHistory(JSON.parse(fs.readFileSync(getHistoryFile(), 'utf8')))
  } catch {
    return []
  }
}

export function saveHistory(rows: RecentRow[]): RecentRow[] {
  const file = getHistoryFile()
  try {
    fs.mkdirSync(path.dirname(file), {recursive: true})
    fs.writeFileSync(file, `${JSON.stringify(rows.slice(0, LIMIT), null, 2)}\n`)
  } catch {
    return rows
  }
  return rows.slice(0, LIMIT)
}

export function addToHistory(entry: Omit<RecentRow, 'id'> & {id?: string}): RecentRow[] {
  const next = mergeRow(entry, loadHistory())
  return saveHistory(next)
}

export function findHistoryRow(idOrUrl: string, list: RecentRow[] = loadHistory()): RecentRow | undefined {
  return list.find(row => row.id === idOrUrl || row.url === idOrUrl)
}

export function searchHistory(query: string, list: RecentRow[] = loadHistory()): RecentRow[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return list
  return list.filter(
    row =>
      row.title.toLowerCase().includes(needle) ||
      row.url.toLowerCase().includes(needle) ||
      row.artifact.toLowerCase().includes(needle) ||
      (row.id ?? '').toLowerCase().includes(needle),
  )
}

export function removeHistoryRow(idOrUrl: string): {removed?: RecentRow; rows: RecentRow[]} {
  const current = loadHistory()
  const removed = findHistoryRow(idOrUrl, current)
  if (!removed) return {rows: current}
  const next = current.filter(row => row.id !== removed.id)
  return {removed, rows: saveHistory(next)}
}

export function clearHistory(): number {
  const count = loadHistory().length
  saveHistory([])
  return count
}
