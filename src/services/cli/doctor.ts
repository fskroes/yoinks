import fs from 'node:fs'
import path from 'node:path'
import type {DoctorCheck, DoctorReport} from '../../contracts/index.js'
import {KNOWN} from '../ai/index.js'
import {commandOutput, commandWorks, findFfmpeg} from '../media/index.js'
import {getConfigDir, getDataDir, loadConfig} from '../storage/index.js'

export type DoctorDeps = {
  commandOutput?: typeof commandOutput
  commandWorks?: typeof commandWorks
  findFfmpeg?: typeof findFfmpeg
}

async function checkBinary(
  name: string,
  candidates: Array<{cmd: string; args: string[]}>,
  hint: string,
  required: boolean,
  deps: Required<Pick<DoctorDeps, 'commandOutput' | 'commandWorks'>>,
): Promise<DoctorCheck> {
  for (const candidate of candidates) {
    const out = await deps.commandOutput(candidate.cmd, candidate.args)
    if (out !== undefined) {
      return {
        name,
        status: 'ok',
        path: candidate.cmd,
        version: out.split('\n')[0]!.trim(),
      }
    }
    if (await deps.commandWorks(candidate.cmd, candidate.args)) {
      return {name, status: 'ok', path: candidate.cmd}
    }
  }
  return {
    name,
    status: required ? 'missing' : 'warn',
    hint,
  }
}

export async function runDoctor(deps: DoctorDeps = {}): Promise<DoctorReport> {
  const execDeps = {
    commandOutput: deps.commandOutput ?? commandOutput,
    commandWorks: deps.commandWorks ?? commandWorks,
  }
  const resolveFfmpeg = deps.findFfmpeg ?? findFfmpeg
  const config = loadConfig()
  const localYtDlp = path.join(getDataDir(), 'bin', process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp')

  const ytdlpCheck = await checkBinary(
    'yt-dlp',
    [
      {cmd: 'yt-dlp', args: ['--version']},
      ...(fs.existsSync(localYtDlp) ? [{cmd: localYtDlp, args: ['--version']}] : []),
    ],
    'Run `yoinks update --yes` or `brew install yt-dlp`.',
    true,
    execDeps,
  )

  const ffmpegFallback = await resolveFfmpeg()
  const ffmpegCheck = await checkBinary(
    'ffmpeg',
    [
      {cmd: 'ffmpeg', args: ['-version']},
      ...(ffmpegFallback ? [{cmd: ffmpegFallback, args: ['-version']}] : []),
    ],
    'Install with `brew install ffmpeg` (bundled ffmpeg-static fallback also supported).',
    false,
    execDeps,
  )

  const whisperCheck = await checkBinary(
    'whisper.cpp',
    [
      {cmd: 'whisper-cli', args: ['--help']},
      {cmd: 'whisper-cpp', args: ['--help']},
    ],
    'Optional for captionless audio: `brew install whisper-cpp`.',
    false,
    execDeps,
  )

  const assistantChecks = await Promise.all(
    KNOWN.map(assistant =>
      checkBinary(
        `assistant:${assistant.id}`,
        [{cmd: assistant.command, args: ['--version']}],
        `Optional for yoinks ask: install ${assistant.name} (${assistant.command}).`,
        false,
        execDeps,
      ),
    ),
  )

  const checks: DoctorCheck[] = [ytdlpCheck, ffmpegCheck, whisperCheck, ...assistantChecks]
  return {
    ok: ytdlpCheck.status === 'ok',
    platform: `${process.platform}/${process.arch}`,
    nodeVersion: process.version,
    configDir: getConfigDir(),
    outDir: config.outDir,
    checks,
  }
}
