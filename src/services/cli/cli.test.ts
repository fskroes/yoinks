import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {EXIT_ERROR, EXIT_OK, EXIT_USAGE} from '../../contracts/index.js'
import {commandOutput, commandWorks, type SpawnFn} from '../media/index.js'
import {runDoctor} from './doctor.js'
import {runSubcommand} from './runner.js'

function runCaptured(argv: string[]) {
  let stdout = ''
  let stderr = ''
  return runSubcommand(argv, '2.0.0', {
    stdout: chunk => (stdout += chunk),
    stderr: chunk => (stderr += chunk),
  }).then(code => ({code, stdout, stderr}))
}

async function withSandbox(fn: () => Promise<void>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yoinks-cli-test-'))
  const prevConfig = process.env['YOINKS_CONFIG_DIR']
  const prevOut = process.env['YOINKS_OUT_DIR']
  process.env['YOINKS_CONFIG_DIR'] = path.join(dir, 'config')
  process.env['YOINKS_OUT_DIR'] = path.join(dir, 'downloads')
  try {
    await fn()
  } finally {
    if (prevConfig === undefined) delete process.env['YOINKS_CONFIG_DIR']
    else process.env['YOINKS_CONFIG_DIR'] = prevConfig
    if (prevOut === undefined) delete process.env['YOINKS_OUT_DIR']
    else process.env['YOINKS_OUT_DIR'] = prevOut
    fs.rmSync(dir, {recursive: true, force: true})
  }
}

test('recent subcommands enforce --yes, support --dry-run, and emit valid JSON', async () => {
  await withSandbox(async () => {
    const refused = await runCaptured(['recent', 'add', 'https://youtu.be/abc', '--title', 'Demo'])
    assert.equal(refused.code, EXIT_USAGE)

    const dry = await runCaptured(['recent', 'add', 'https://youtu.be/abc', '--title', 'Demo', '--dry-run', '--json'])
    assert.equal(dry.code, EXIT_OK)
    assert.equal(JSON.parse(dry.stdout).dryRun, true)

    const empty = await runCaptured(['recent', 'list', '--json'])
    assert.equal(JSON.parse(empty.stdout).count, 0)

    const added = await runCaptured(['recent', 'add', 'https://youtu.be/abc', '--title', 'Demo', '--artifact', 'mp4', '--yes', '--json'])
    assert.equal(added.code, EXIT_OK)
    const id = JSON.parse(added.stdout).added.id as string
    assert.ok(id)

    const shown = await runCaptured(['recent', 'show', id, '--json'])
    assert.equal(shown.code, EXIT_OK)
    assert.equal(JSON.parse(shown.stdout).title, 'Demo')

    const del = await runCaptured(['recent', 'delete', id, '--yes', '--json'])
    assert.equal(del.code, EXIT_OK)
    assert.equal(JSON.parse(del.stdout).remaining, 0)

    const missing = await runCaptured(['recent', 'show', id, '--json'])
    assert.equal(missing.code, EXIT_ERROR)
  })
})

test('config subcommands validate keys and values and honor --dry-run and --yes', async () => {
  await withSandbox(async () => {
    const badKey = await runCaptured(['config', 'get', 'nope'])
    assert.equal(badKey.code, EXIT_USAGE)

    const refused = await runCaptured(['config', 'set', 'lang', 'nl'])
    assert.equal(refused.code, EXIT_USAGE)

    const setOk = await runCaptured(['config', 'set', 'lang', 'nl', '--yes', '--json'])
    assert.equal(setOk.code, EXIT_OK)
    assert.equal(JSON.parse(setOk.stdout).value, 'nl')

    const got = await runCaptured(['config', 'get', 'lang', '--json'])
    assert.equal(JSON.parse(got.stdout).value, 'nl')
  })
})

test('download, transcript, and ask support --dry-run and reject invalid URLs', async () => {
  await withSandbox(async () => {
    const badUrl = await runCaptured(['probe', 'not-a-url'])
    assert.equal(badUrl.code, EXIT_USAGE)

    const dlDry = await runCaptured(['download', 'https://youtu.be/abc', '--quality', 'mp3', '--dry-run', '--json'])
    assert.equal(dlDry.code, EXIT_OK)
    assert.equal(JSON.parse(dlDry.stdout).kind, 'audio')

    const trDry = await runCaptured(['transcript', 'https://youtu.be/abc', '--format', 'md', '--dry-run', '--json'])
    assert.equal(trDry.code, EXIT_OK)
    assert.equal(JSON.parse(trDry.stdout).format, 'md')

    const askDry = await runCaptured(['ask', 'https://youtu.be/abc', '--mode', 'summary', '--dry-run', '--json'])
    assert.equal(askDry.code, EXIT_OK)
    assert.equal(JSON.parse(askDry.stdout).mode, 'summary')
  })
})

test('doctor returns structured health report', async () => {
  await withSandbox(async () => {
    const doc = await runCaptured(['doctor', '--json'])
    assert.equal(doc.code, EXIT_OK)
    const parsed = JSON.parse(doc.stdout) as {checks: Array<{name: string}>}
    assert.ok(parsed.checks.some(c => c.name === 'yt-dlp'))
  })
})

test('invalid --cookies, invalid --assistant, unknown flag before --json, and update --dry-run behave safely', async () => {
  await withSandbox(async () => {
    const badCookies = await runCaptured(['download', 'https://youtu.be/abc', '--cookies', 'bogus', '--dry-run', '--json'])
    assert.equal(badCookies.code, EXIT_USAGE)
    assert.ok(JSON.parse(badCookies.stderr).error)

    const badAssistant = await runCaptured(['ask', 'https://youtu.be/abc', 'hi', '--assistant', 'bogus', '--dry-run', '--json'])
    assert.equal(badAssistant.code, EXIT_USAGE)
    assert.ok(JSON.parse(badAssistant.stderr).error)

    const badConfigAssistant = await runCaptured(['config', 'set', 'assistant', 'bogus', '--yes', '--json'])
    assert.equal(badConfigAssistant.code, EXIT_USAGE)

    const unknownBeforeJson = await runCaptured(['doctor', '--unknown-flag', '--json'])
    assert.equal(unknownBeforeJson.code, EXIT_USAGE)
    assert.match(JSON.parse(unknownBeforeJson.stderr).error, /unknown option/)

    const updateDry = await runCaptured(['update', '--dry-run', '--json'])
    assert.equal(updateDry.code, EXIT_OK)
    assert.equal(JSON.parse(updateDry.stdout).dryRun, true)
  })
})

test('runDoctor degrades cleanly when spawn throws synchronous EPERM or EACCES', async () => {
  await withSandbox(async () => {
    const epermSpawn = (() => {
      const error = new Error('spawn EPERM') as NodeJS.ErrnoException
      error.code = 'EPERM'
      throw error
    }) as unknown as SpawnFn
    const eaccesSpawn = (() => {
      const error = new Error('spawn EACCES') as NodeJS.ErrnoException
      error.code = 'EACCES'
      throw error
    }) as unknown as SpawnFn

    const report = await runDoctor({
      commandOutput: (cmd, args) => commandOutput(cmd, args, 1000, epermSpawn),
      commandWorks: (cmd, args) => commandWorks(cmd, args, eaccesSpawn),
      findFfmpeg: async () => undefined,
    })

    assert.equal(report.ok, false)
    assert.ok(report.checks.length >= 4)
    assert.equal(report.checks.find(c => c.name === 'yt-dlp')?.status, 'missing')
    assert.ok(report.checks.every(c => c.status === 'missing' || c.status === 'warn'))
  })
})
