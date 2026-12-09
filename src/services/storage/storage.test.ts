import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  addToHistory,
  clearHistory,
  findHistoryRow,
  loadConfig,
  loadHistory,
  parseConfigValue,
  removeHistoryRow,
  resetConfig,
  rowIdForUrl,
  searchHistory,
  setConfigKey,
} from './index.js'

function withTempConfigDir(fn: () => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yoinks-storage-test-'))
  const prev = process.env['YOINKS_CONFIG_DIR']
  process.env['YOINKS_CONFIG_DIR'] = dir
  try {
    fn()
  } finally {
    if (prev === undefined) delete process.env['YOINKS_CONFIG_DIR']
    else process.env['YOINKS_CONFIG_DIR'] = prev
    fs.rmSync(dir, {recursive: true, force: true})
  }
}

test('config loads defaults, persists valid updates, rejects invalid values, and resets', () => {
  withTempConfigDir(() => {
    const initial = loadConfig()
    assert.equal(initial.lang, 'en')
    assert.equal(initial.cookies, 'auto')

    const updated = setConfigKey('lang', 'nl')
    assert.equal(updated.error, undefined)
    assert.equal(loadConfig().lang, 'nl')

    const bad = parseConfigValue('cookies', 'netscape')
    assert.ok(bad.error)

    const badTimeout = parseConfigValue('timeoutMs', '10')
    assert.ok(badTimeout.error)

    resetConfig()
    assert.equal(loadConfig().lang, 'en')
  })
})

test('history supports deterministic ids, search, find, remove, and clear', () => {
  withTempConfigDir(() => {
    const url1 = 'https://youtu.be/aaa'
    const url2 = 'https://x.com/user/status/2'
    addToHistory({url: url1, title: 'Audio Setup', artifact: 'mp4', at: '2026-08-05T10:00:00.000Z'})
    addToHistory({url: url2, title: 'Coding Thread', artifact: 'txt', at: '2026-08-05T11:00:00.000Z'})

    const id1 = rowIdForUrl(url1)
    assert.equal(findHistoryRow(id1)?.title, 'Audio Setup')
    assert.equal(searchHistory('coding').length, 1)

    const removed = removeHistoryRow(id1)
    assert.equal(removed.removed?.url, url1)
    assert.equal(loadHistory().length, 1)

    assert.equal(clearHistory(), 1)
    assert.equal(loadHistory().length, 0)
  })
})
