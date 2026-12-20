import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const cliPath = path.join(root, 'dist', 'cli.js')
const readmePath = path.join(root, 'README.md')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))

const DRY_RUN_SUBCOMMANDS = new Set(['download', 'transcript', 'ask', 'update'])
const LOCAL_SUBCOMMANDS = new Set(['doctor', 'config', 'recent'])
const ALL_SUBCOMMANDS = ['probe', 'download', 'transcript', 'ask', 'recent', 'config', 'doctor', 'update']

function tokenizeShell(line) {
  const tokens = []
  let current = ''
  let quote = ''
  let hasToken = false

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quote) {
      if (ch === quote) {
        quote = ''
      } else {
        current += ch
      }
      continue
    }
    if (ch === '#' && !hasToken) break
    if (ch === '"' || ch === "'") {
      quote = ch
      hasToken = true
      continue
    }
    if (/\s/.test(ch)) {
      if (hasToken) {
        tokens.push(current)
        current = ''
        hasToken = false
      }
      continue
    }
    current += ch
    hasToken = true
  }

  assert.equal(quote, '', `Unclosed quote in README example: ${line}`)
  if (hasToken) tokens.push(current)
  return tokens
}

function extractExamples(markdown) {
  const examples = []
  let inFence = false
  const lines = markdown.split('\n')

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]
    const trimmed = raw.trim()
    if (trimmed.startsWith('```')) {
      inFence = !inFence
      continue
    }
    if (!inFence) continue
    if (/^\$\s+yoinks(?:\s+.*)?$/.test(trimmed)) {
      examples.push({line: i + 1, raw: trimmed})
    }
  }
  return examples
}

function runCli(args, env) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    env,
    encoding: 'utf8',
    timeout: 15000,
  })
}

const examples = extractExamples(fs.readFileSync(readmePath, 'utf8'))
assert.ok(examples.length > 0, 'Expected at least one "$ yoinks" example in README.md')

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yoinks-readme-verify-'))
const env = {
  ...process.env,
  YOINKS_CONFIG_DIR: path.join(tmpDir, 'config'),
  YOINKS_DATA_DIR: path.join(tmpDir, 'data'),
  YOINKS_OUT_DIR: path.join(tmpDir, 'downloads'),
}

const seenSubcommands = new Set()

try {
  for (const example of examples) {
    const tokens = tokenizeShell(example.raw)
    assert.equal(tokens[0], '$', `Line ${example.line}: expected leading $`)
    assert.equal(tokens[1], 'yoinks', `Line ${example.line}: expected yoinks command`)
    const argv = tokens.slice(2)
    const cmd = argv[0]

    if (cmd && ALL_SUBCOMMANDS.includes(cmd)) {
      seenSubcommands.add(cmd)
    }

    if (cmd === 'probe') {
      const helpRes = runCli(['probe', '--help'], env)
      assert.equal(helpRes.status, 0, `Line ${example.line}: probe --help failed`)
      const url = argv[1]
      assert.ok(url && /^https?:\/\//.test(url), `Line ${example.line}: probe example must use an http(s) URL`)
      const flags = argv.slice(2)
      const parseCheck = runCli(['probe', 'not-a-url', ...flags], env)
      assert.equal(parseCheck.status, 2, `Line ${example.line}: probe flag parse check exited ${parseCheck.status}`)
      assert.match(parseCheck.stderr, /invalid URL/, `Line ${example.line}: probe rejected a flag: ${parseCheck.stderr}`)
      const cookiesEq = flags.find(flag => flag.startsWith('--cookies='))
      const cookiesIdx = flags.indexOf('--cookies')
      const cookieVal = cookiesEq ? cookiesEq.slice('--cookies='.length) : cookiesIdx >= 0 ? flags[cookiesIdx + 1] : undefined
      if (cookiesEq || cookiesIdx >= 0) {
        assert.ok(cookieVal, `Line ${example.line}: missing --cookies value`)
        const cookieRes = runCli(['config', 'set', 'cookies', cookieVal, '--dry-run'], env)
        assert.equal(cookieRes.status, 0, `Line ${example.line}: invalid --cookies value ${cookieVal}`)
      }
      continue
    }

    if (cmd && DRY_RUN_SUBCOMMANDS.has(cmd)) {
      const needsWriteConfirm =
        cmd === 'download' ||
        cmd === 'update' ||
        (cmd === 'transcript' && !argv.includes('--stdout')) ||
        (cmd === 'ask' && argv.includes('--save'))
      if (needsWriteConfirm && !argv.includes('--dry-run')) {
        assert.ok(argv.includes('--yes'), `Line ${example.line} (${example.raw}): mutating example must pass --yes or --dry-run`)
      }
      const dryArgs = [...argv]
      const saveIdx = dryArgs.indexOf('--save')
      if (saveIdx >= 0 && dryArgs[saveIdx + 1]) {
        dryArgs[saveIdx + 1] = path.join(tmpDir, path.basename(dryArgs[saveIdx + 1]))
      }
      if (!dryArgs.includes('--dry-run')) dryArgs.push('--dry-run')
      const res = runCli(dryArgs, env)
      assert.equal(res.status, 0, `Line ${example.line} (${example.raw}): exited ${res.status}: ${res.stderr}`)
      if (dryArgs.includes('--json')) {
        const parsed = JSON.parse(res.stdout)
        assert.equal(parsed.dryRun, true, `Line ${example.line}: expected dryRun:true JSON`)
      }
      continue
    }

    if (cmd && LOCAL_SUBCOMMANDS.has(cmd)) {
      const res = runCli(argv, env)
      assert.equal(res.status, 0, `Line ${example.line} (${example.raw}): exited ${res.status}: ${res.stderr}`)
      if (argv.includes('--json')) {
        JSON.parse(res.stdout)
      }
      continue
    }

    if (argv.includes('--help') || argv.includes('-h')) {
      const res = runCli(argv, env)
      assert.equal(res.status, 0, `Line ${example.line} (${example.raw}): exited ${res.status}: ${res.stderr}`)
      continue
    }

    if (argv.includes('--version') || argv.includes('-v')) {
      const res = runCli(argv, env)
      assert.equal(res.status, 0, `Line ${example.line} (${example.raw}): exited ${res.status}: ${res.stderr}`)
      assert.equal(res.stdout.trim(), pkg.version, `Line ${example.line}: expected version ${pkg.version}`)
      continue
    }

    const tuiRes = runCli(argv, env)
    assert.equal(tuiRes.status, 2, `Line ${example.line} (${example.raw}): expected non-TTY TUI exit 2, got ${tuiRes.status}`)
    assert.match(
      tuiRes.stderr,
      /interactive TUI requires a terminal/,
      `Line ${example.line} (${example.raw}): unexpected stderr: ${tuiRes.stderr}`,
    )
  }

  for (const sub of ALL_SUBCOMMANDS) {
    assert.ok(seenSubcommands.has(sub), `README.md is missing a "$ yoinks ${sub} ..." example`)
  }
} finally {
  fs.rmSync(tmpDir, {recursive: true, force: true})
}

console.log(`README check passed: ${examples.length}/${examples.length} "$ yoinks" examples verified against dist/cli.js`)
