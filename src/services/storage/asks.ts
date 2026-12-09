import fs from 'node:fs'
import path from 'node:path'
import type {Ask} from '../../contracts/index.js'
import {getAsksFile} from './paths.js'

export function askLine(ask: Ask): string {
  return `${JSON.stringify(ask)}\n`
}

export function logAsk(ask: Ask): void {
  const file = getAsksFile()
  try {
    fs.mkdirSync(path.dirname(file), {recursive: true})
    fs.appendFileSync(file, askLine(ask))
  } catch {
    return
  }
}

export function loadAsks(): Ask[] {
  try {
    return fs
      .readFileSync(getAsksFile(), 'utf8')
      .split('\n')
      .filter(Boolean)
      .flatMap(line => {
        try {
          return [JSON.parse(line) as Ask]
        } catch {
          return []
        }
      })
  } catch {
    return []
  }
}
