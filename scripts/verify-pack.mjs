import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yoinks-pack-verify-'))
const env = {
  ...process.env,
  COREPACK_ENABLE_DOWNLOAD_PROMPT: '0',
  YOINKS_CONFIG_DIR: path.join(tmpDir, 'config'),
  YOINKS_DATA_DIR: path.join(tmpDir, 'data'),
  YOINKS_OUT_DIR: path.join(tmpDir, 'downloads'),
}

try {
  const packRes = spawnSync('npm', ['pack', '--pack-destination', tmpDir, '--json'], {
    cwd: root,
    env,
    encoding: 'utf8',
    timeout: 60000,
  })
  assert.equal(packRes.status, 0, `npm pack failed: ${packRes.stderr}`)

  const packInfo = JSON.parse(packRes.stdout)
  assert.ok(Array.isArray(packInfo) && packInfo.length === 1, 'Expected single npm pack entry')
  const entry = packInfo[0]
  const packedPaths = new Set(entry.files.map(file => file.path))
  for (const required of ['package.json', 'dist/cli.js', 'dist/index.js', 'dist/index.d.ts', 'LICENSE', 'README.md']) {
    assert.ok(packedPaths.has(required), `Tarball missing required file: ${required}`)
  }
  for (const packedPath of packedPaths) {
    assert.ok(!packedPath.startsWith('src/'), `Tarball should not ship source file: ${packedPath}`)
  }

  const tarballPath = path.join(tmpDir, entry.filename)
  const prefixDir = path.join(tmpDir, 'prefix')
  fs.mkdirSync(prefixDir, {recursive: true})

  const installRes = spawnSync(
    'npm',
    ['install', '-g', '--prefix', prefixDir, '--no-audit', '--no-fund', '--prefer-offline', tarballPath],
    {
      cwd: tmpDir,
      env,
      encoding: 'utf8',
      timeout: 120000,
    },
  )
  assert.equal(installRes.status, 0, `Clean-room npm install failed: ${installRes.stderr}`)

  const binPath = path.join(prefixDir, 'bin', 'yoinks')
  assert.ok(fs.existsSync(binPath), `Installed yoinks binary not found at ${binPath}`)

  const versionRes = spawnSync(binPath, ['--version'], {cwd: tmpDir, env, encoding: 'utf8', timeout: 15000})
  assert.equal(versionRes.status, 0, `Installed yoinks --version failed: ${versionRes.stderr}`)
  assert.equal(versionRes.stdout.trim(), pkg.version, `Expected version ${pkg.version}, got ${versionRes.stdout.trim()}`)

  const helpRes = spawnSync(binPath, ['--help'], {cwd: tmpDir, env, encoding: 'utf8', timeout: 15000})
  assert.equal(helpRes.status, 0, `Installed yoinks --help failed: ${helpRes.stderr}`)
  for (const cmd of ['probe', 'download', 'transcript', 'ask', 'recent', 'config', 'doctor', 'update']) {
    assert.ok(helpRes.stdout.includes(cmd), `Installed yoinks --help missing subcommand: ${cmd}`)
  }

  const doctorRes = spawnSync(binPath, ['doctor', '--json'], {cwd: tmpDir, env, encoding: 'utf8', timeout: 15000})
  assert.equal(doctorRes.status, 0, `Installed yoinks doctor --json failed: ${doctorRes.stderr}`)
  const doctorJson = JSON.parse(doctorRes.stdout)
  assert.ok(Array.isArray(doctorJson.checks) && doctorJson.checks.length >= 4, 'Expected doctor checks array')

  console.log(`Pack install check passed: ${pkg.name}@${pkg.version} -> ${entry.filename}`)
} finally {
  fs.rmSync(tmpDir, {recursive: true, force: true})
}
