import fs from 'node:fs/promises'
import path from 'node:path'
import {
  EXIT_AUTH,
  EXIT_ERROR,
  EXIT_OK,
  EXIT_USAGE,
  type AnswerMode,
  type CookieBrowser,
  type ExitCode,
  type TranscriptFormat,
} from '../../contracts/index.js'
import {ask, buildPrompt, findAssistant, parseAnswer, renderAnswerMarkdown} from '../ai/index.js'
import {
  buildChoices,
  choiceForPreset,
  detectPlatform,
  download,
  ensureYtDlp,
  findExistingYtDlp,
  findFfmpeg,
  isProbablyUrl,
  probe,
  updateYtDlp,
} from '../media/index.js'
import {
  addToHistory,
  ASKED,
  clearHistory,
  defaultConfig,
  findHistoryRow,
  isConfigKey,
  loadConfig,
  loadHistory,
  logAsk,
  parseConfigValue,
  removeHistoryRow,
  resetConfig,
  rowIdForUrl,
  searchHistory,
  setConfigKey,
} from '../storage/index.js'
import {obtainTranscript, renderTranscriptFormat, stamp} from '../transcript/index.js'
import {runDoctor} from './doctor.js'
import {COMMAND_HELP, rootHelp} from './help.js'
import {defaultIo, emit, fail, type Io} from './output.js'

export const SUBCOMMANDS = new Set([
  'probe',
  'download',
  'transcript',
  'ask',
  'recent',
  'config',
  'doctor',
  'update',
])

const VALUE_FLAGS = new Set([
  '--cookies',
  '--quality',
  '-o',
  '--out',
  '--section',
  '--format',
  '--lang',
  '--whisper-model',
  '--mode',
  '--assistant',
  '--save',
  '--limit',
  '--title',
  '--artifact',
  '--filepath',
])

const BOOL_FLAGS = new Set(['-h', '--help', '--json', '--yes', '--dry-run', '--playlist', '--stdout'])

type ParsedFlags = {
  positionals: string[]
  values: Record<string, string>
  booleans: Set<string>
  error?: string
}

function parseFlags(argv: string[]): ParsedFlags {
  const positionals: string[] = []
  const values: Record<string, string> = {}
  const booleans = new Set<string>()

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!
    if (arg === '--') {
      positionals.push(...argv.slice(i + 1))
      break
    }
    if (arg.startsWith('-') && arg !== '-') {
      const eq = arg.indexOf('=')
      const flag = eq >= 0 ? arg.slice(0, eq) : arg
      const inline = eq >= 0 ? arg.slice(eq + 1) : undefined

      if (BOOL_FLAGS.has(flag)) {
        if (inline !== undefined) return {positionals, values, booleans, error: `flag ${flag} takes no value`}
        booleans.add(flag)
        continue
      }
      if (VALUE_FLAGS.has(flag)) {
        const val = inline ?? argv[++i]
        if (val === undefined) return {positionals, values, booleans, error: `${flag} requires a value`}
        const key = flag === '-o' ? '--out' : flag
        values[key] = val
        continue
      }
      return {positionals, values, booleans, error: `unknown option "${arg}"`}
    }
    positionals.push(arg)
  }
  return {positionals, values, booleans}
}

function isAuthError(message: string): boolean {
  return /sign in|login|cookies|full disk access|private video|members-only|403|401/i.test(message)
}

function parseLimit(raw: string | undefined, fallback = 20): {limit?: number; error?: string} {
  if (!raw) return {limit: fallback}
  const n = Number(raw)
  if (!Number.isInteger(n) || n < 1 || n > 500) {
    return {error: `invalid --limit "${raw}" (must be an integer between 1 and 500)`}
  }
  return {limit: n}
}

function validateUrl(url: string | undefined): string | undefined {
  if (!url) return 'missing required <url> argument'
  if (!isProbablyUrl(url)) return `invalid URL "${url}" (must start with http:// or https://)`
  return undefined
}

function resolveCookies(raw: string | undefined, fallback: CookieBrowser): {cookies?: CookieBrowser; error?: string} {
  if (raw === undefined) return {cookies: fallback}
  const parsed = parseConfigValue('cookies', raw)
  if (parsed.error || !parsed.value) return {error: parsed.error}
  return {cookies: parsed.value}
}

function resolveAssistant(raw: string | undefined, fallback: string): {assistant?: string; error?: string} {
  const value = raw ?? fallback
  const parsed = parseConfigValue('assistant', value)
  if (parsed.error || !parsed.value) return {error: parsed.error}
  return {assistant: parsed.value}
}

export async function runSubcommand(argv: string[], version: string, io: Io = defaultIo): Promise<ExitCode> {
  const command = argv[0]
  if (!command) {
    io.stdout(rootHelp(version))
    return EXIT_OK
  }

  const rest = argv.slice(1)
  const parsed = parseFlags(rest)
  const asJson = parsed.booleans.has('--json') || rest.includes('--json')
  const wantHelp = parsed.booleans.has('-h') || parsed.booleans.has('--help')
  const yes = parsed.booleans.has('--yes')
  const dryRun = parsed.booleans.has('--dry-run')

  if (parsed.error && !wantHelp) {
    return fail(io, parsed.error, EXIT_USAGE, asJson)
  }

  if (command === 'recent') {
    const sub = parsed.positionals[0]
    if (!sub || (wantHelp && !['list', 'show', 'search', 'add', 'delete', 'clear'].includes(sub))) {
      io.stdout(COMMAND_HELP['recent']!)
      return EXIT_OK
    }
    if (wantHelp) {
      io.stdout(COMMAND_HELP[`recent ${sub}`] ?? COMMAND_HELP['recent']!)
      return EXIT_OK
    }
    return runRecent(sub, parsed.positionals.slice(1), parsed.values, {asJson, yes, dryRun}, io)
  }

  if (command === 'config') {
    const sub = parsed.positionals[0]
    if (!sub || (wantHelp && !['list', 'get', 'set', 'reset'].includes(sub))) {
      io.stdout(COMMAND_HELP['config']!)
      return EXIT_OK
    }
    if (wantHelp) {
      io.stdout(COMMAND_HELP[`config ${sub}`] ?? COMMAND_HELP['config']!)
      return EXIT_OK
    }
    return runConfig(sub, parsed.positionals.slice(1), {asJson, yes, dryRun}, io)
  }

  if (wantHelp) {
    io.stdout(COMMAND_HELP[command] ?? rootHelp(version))
    return EXIT_OK
  }

  if (command === 'doctor') {
    const report = await runDoctor()
    const lines = [
      `yoinks doctor (${report.platform}, node ${report.nodeVersion})`,
      `config: ${report.configDir}`,
      `outDir: ${report.outDir}`,
      ...report.checks.map(
        c => `  [${c.status.toUpperCase()}] ${c.name}${c.version ? ` (${c.version})` : ''}${c.hint ? ` - ${c.hint}` : ''}`,
      ),
    ]
    return emit(io, report, lines.join('\n'), asJson)
  }

  if (command === 'update') {
    if (dryRun) {
      const existing = await findExistingYtDlp()
      const target = existing ?? 'yt-dlp (would download on --yes)'
      return emit(
        io,
        {dryRun: true, action: 'update', binary: existing ?? null, installed: Boolean(existing)},
        `dry-run: would run ${target} -U`,
        asJson,
      )
    }
    if (!yes) {
      return fail(io, 'refusing to update yt-dlp without --yes (pass --dry-run to preview)', EXIT_USAGE, asJson)
    }
    try {
      const ytdlp = await ensureYtDlp(() => {})
      const result = await updateYtDlp(ytdlp)
      return emit(io, {binary: ytdlp, ...result}, result.output, asJson)
    } catch (error) {
      return fail(io, error instanceof Error ? error.message : String(error), EXIT_ERROR, asJson)
    }
  }

  if (command === 'probe') {
    const url = parsed.positionals[0]
    const urlErr = validateUrl(url)
    if (urlErr) return fail(io, urlErr, EXIT_USAGE, asJson)
    const cfg = loadConfig()
    const cookieRes = resolveCookies(parsed.values['--cookies'], cfg.cookies)
    if (cookieRes.error) return fail(io, cookieRes.error, EXIT_USAGE, asJson)
    const cookies = cookieRes.cookies!
    const playlist = parsed.booleans.has('--playlist')
    let infoJsonPath: string | undefined
    try {
      const ytdlp = await ensureYtDlp(() => {})
      const result = await probe(ytdlp, url!, {cookies, playlist})
      infoJsonPath = result.infoJsonPath
      const platform = detectPlatform(url!)
      const choices = buildChoices(result.info)
      const payload = {
        id: rowIdForUrl(url!),
        url: url!,
        platform,
        title: result.info.title,
        uploader: result.info.uploader ?? null,
        duration: result.info.duration ?? null,
        isPlaylist: result.isPlaylist,
        entries: result.entries,
        chapters: result.chapters,
        availableLanguages: result.availableLanguages,
        choices: choices.map(c => ({kind: c.kind, label: c.label})),
      }
      const plain = [
        `${payload.title} (${platform.label})`,
        payload.uploader ? `uploader: ${payload.uploader}` : '',
        payload.duration ? `duration: ${stamp(Math.floor(payload.duration))}` : '',
        payload.availableLanguages.length ? `captions: ${payload.availableLanguages.join(', ')}` : 'captions: none',
        payload.chapters.length ? `chapters: ${payload.chapters.length}` : '',
        payload.isPlaylist ? `playlist entries: ${payload.entries.length}` : '',
      ]
        .filter(Boolean)
        .join('\n')
      return emit(io, payload, plain, asJson)
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      return fail(io, msg, isAuthError(msg) ? EXIT_AUTH : EXIT_ERROR, asJson)
    } finally {
      if (infoJsonPath) void fs.rm(infoJsonPath, {force: true})
    }
  }

  if (command === 'download') {
    const url = parsed.positionals[0]
    const urlErr = validateUrl(url)
    if (urlErr) return fail(io, urlErr, EXIT_USAGE, asJson)
    const cfg = loadConfig()
    const quality = parsed.values['--quality'] ?? 'best'
    const outDir = parsed.values['--out'] ?? cfg.outDir
    const cookieRes = resolveCookies(parsed.values['--cookies'], cfg.cookies)
    if (cookieRes.error) return fail(io, cookieRes.error, EXIT_USAGE, asJson)
    const cookies = cookieRes.cookies!
    const section = parsed.values['--section']
    const choice = choiceForPreset(quality)

    if (dryRun) {
      return emit(
        io,
        {dryRun: true, action: 'download', url, quality, kind: choice.kind, outDir, cookies, section: section ?? null},
        `dry-run: would download ${url} (${choice.label}) to ${outDir}`,
        asJson,
      )
    }
    if (!yes) {
      return fail(io, 'refusing to write downloaded file without --yes (pass --dry-run to preview)', EXIT_USAGE, asJson)
    }
    try {
      const ytdlp = await ensureYtDlp(() => {})
      const ffmpegLocation = await findFfmpeg()
      await fs.mkdir(outDir, {recursive: true})
      const filepath = await download(
        {ytdlp, ffmpegLocation, url: url!, choice, outDir, cookies, section},
        {onProgress: () => {}, onProcessing: () => {}},
      )
      const ext = path.extname(filepath).slice(1) || 'file'
      const at = new Date().toISOString()
      const rows = addToHistory({url: url!, title: path.parse(filepath).name, artifact: ext, at, filepath})
      const row = rows[0]!
      return emit(io, {id: row.id, url: url!, filepath, artifact: ext, at}, filepath, asJson)
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      return fail(io, msg, isAuthError(msg) ? EXIT_AUTH : EXIT_ERROR, asJson)
    }
  }

  if (command === 'transcript') {
    const url = parsed.positionals[0]
    const urlErr = validateUrl(url)
    if (urlErr) return fail(io, urlErr, EXIT_USAGE, asJson)
    const cfg = loadConfig()
    const format = (parsed.values['--format'] as TranscriptFormat | undefined) ?? cfg.transcriptFormat
    if (!['txt', 'md', 'json', 'srt'].includes(format)) {
      return fail(io, `unknown --format "${format}" (use: txt, md, json, srt)`, EXIT_USAGE, asJson)
    }
    const lang = parsed.values['--lang'] ?? cfg.lang
    const cookieRes = resolveCookies(parsed.values['--cookies'], cfg.cookies)
    if (cookieRes.error) return fail(io, cookieRes.error, EXIT_USAGE, asJson)
    const cookies = cookieRes.cookies!
    const whisperModel = parsed.values['--whisper-model'] ?? cfg.whisperModel
    const outDir = parsed.values['--out'] ?? cfg.outDir
    const toStdout = parsed.booleans.has('--stdout')

    if (dryRun) {
      return emit(
        io,
        {dryRun: true, action: 'transcript', url, format, lang, cookies, outDir: toStdout ? null : outDir, stdout: toStdout},
        `dry-run: would extract ${format} transcript for ${url} (${toStdout ? 'stdout' : outDir})`,
        asJson,
      )
    }
    if (!toStdout && !yes) {
      return fail(
        io,
        'refusing to write transcript file without --yes (pass --stdout to print without saving, or --dry-run to preview)',
        EXIT_USAGE,
        asJson,
      )
    }
    let infoJsonPath: string | undefined
    try {
      const ytdlp = await ensureYtDlp(() => {})
      const probed = await probe(ytdlp, url!, {cookies}).catch(() => undefined)
      infoJsonPath = probed?.infoJsonPath
      const result = await obtainTranscript({
        ytdlp,
        url: url!,
        lang,
        cookies,
        whisperModel,
        infoJsonPath: probed?.infoJsonPath,
      })
      const rendered = renderTranscriptFormat(
        {
          title: probed?.info.title,
          url: url!,
          blocks: result.blocks,
          regions: result.regions,
          chapters: probed?.chapters,
          language: result.language,
        },
        format,
      )
      if (toStdout) {
        if (asJson) {
          return emit(
            io,
            {
              id: rowIdForUrl(url!),
              url: url!,
              title: probed?.info.title ?? null,
              source: result.source,
              language: result.language,
              blocks: result.blocks,
              skippableRegions: result.regions,
              text: rendered,
            },
            rendered,
            true,
          )
        }
        return emit(io, rendered, rendered, false)
      }
      await fs.mkdir(outDir, {recursive: true})
      const stem = path.basename(result.suggestedName || rowIdForUrl(url!))
      const filepath = path.join(outDir, `${stem}.${format}`)
      await fs.writeFile(filepath, rendered)
      const at = new Date().toISOString()
      const rows = addToHistory({
        url: url!,
        title: probed?.info.title || stem,
        artifact: format,
        at,
        filepath,
      })
      return emit(
        io,
        {
          id: rows[0]!.id,
          url: url!,
          filepath,
          format,
          source: result.source,
          language: result.language,
          blockCount: result.blocks.length,
          skippableCount: result.regions.length,
        },
        filepath,
        asJson,
      )
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      return fail(io, msg, isAuthError(msg) ? EXIT_AUTH : EXIT_ERROR, asJson)
    } finally {
      if (infoJsonPath) void fs.rm(infoJsonPath, {force: true})
    }
  }

  if (command === 'ask') {
    const url = parsed.positionals[0]
    const urlErr = validateUrl(url)
    if (urlErr) return fail(io, urlErr, EXIT_USAGE, asJson)
    const cfg = loadConfig()
    const mode = (parsed.values['--mode'] as AnswerMode | undefined) ?? 'qa'
    if (!['qa', 'summary', 'chapters', 'quotes'].includes(mode)) {
      return fail(io, `unknown --mode "${mode}" (use: qa, summary, chapters, quotes)`, EXIT_USAGE, asJson)
    }
    const question =
      parsed.positionals.slice(1).join(' ').trim() ||
      (mode === 'summary'
        ? 'Summarize the key points.'
        : mode === 'chapters'
          ? 'Outline the topics in order.'
          : mode === 'quotes'
            ? 'Extract the sharpest verbatim quotes.'
            : '')
    if (!question) {
      return fail(io, 'missing <question> argument (or pass --mode summary|chapters|quotes)', EXIT_USAGE, asJson)
    }
    const savePath = parsed.values['--save']
    const assistantRes = resolveAssistant(parsed.values['--assistant'], cfg.assistant)
    if (assistantRes.error) return fail(io, assistantRes.error, EXIT_USAGE, asJson)
    const assistantPref = assistantRes.assistant!
    const lang = parsed.values['--lang'] ?? cfg.lang
    const cookieRes = resolveCookies(parsed.values['--cookies'], cfg.cookies)
    if (cookieRes.error) return fail(io, cookieRes.error, EXIT_USAGE, asJson)
    const cookies = cookieRes.cookies!
    const whisperModel = parsed.values['--whisper-model'] ?? cfg.whisperModel

    if (dryRun) {
      return emit(
        io,
        {dryRun: true, action: 'ask', url, mode, question, assistant: assistantPref, savePath: savePath ?? null},
        `dry-run: would ask (${mode}) about ${url}${savePath ? ` and save to ${savePath}` : ''}`,
        asJson,
      )
    }
    if (savePath && !yes) {
      return fail(io, 'refusing to write --save file without --yes (pass --dry-run to preview)', EXIT_USAGE, asJson)
    }
    let infoJsonPath: string | undefined
    try {
      const assistant = await findAssistant(assistantPref)
      const ytdlp = await ensureYtDlp(() => {})
      const probed = await probe(ytdlp, url!, {cookies}).catch(() => undefined)
      infoJsonPath = probed?.infoJsonPath
      const result = await obtainTranscript({
        ytdlp,
        url: url!,
        lang,
        cookies,
        whisperModel,
        infoJsonPath: probed?.infoJsonPath,
      })
      const prompt = buildPrompt({
        title: probed?.info.title,
        url: url!,
        blocks: result.blocks,
        regions: result.regions,
        question,
        mode,
      })
      const turn = await ask(assistant, prompt, {timeoutMs: cfg.timeoutMs})
      const parsedAnswer = parseAnswer(turn.text, result.blocks, url!)
      const title = probed?.info.title || url!
      const at = new Date().toISOString()
      addToHistory({url: url!, title, artifact: ASKED, at})
      logAsk({
        ...(mode === 'qa' ? {kind: 'question' as const, question} : {kind: mode}),
        at,
        url: url!,
        title,
        receipts: parsedAnswer.answer?.receipts.length ?? 0,
        dropped: parsedAnswer.dropped,
      })
      if (savePath && parsedAnswer.answer) {
        await fs.mkdir(path.dirname(path.resolve(savePath)), {recursive: true})
        await fs.writeFile(
          savePath,
          renderAnswerMarkdown({title, url: url!, question, answer: parsedAnswer.answer, dropped: parsedAnswer.dropped}),
        )
      }
      const payload = {
        id: rowIdForUrl(url!),
        url: url!,
        title,
        assistant: assistant.id,
        mode,
        question,
        answer: parsedAnswer.answer ?? null,
        dropped: parsedAnswer.dropped,
        savedTo: savePath && parsedAnswer.answer ? savePath : null,
      }
      const plain = parsedAnswer.answer
        ? [
            parsedAnswer.answer.gist,
            '',
            ...parsedAnswer.answer.receipts.map(r => `[${stamp(r.at)}] ${r.text}${r.jumpUrl ? ` (${r.jumpUrl})` : ''}`),
            ...(parsedAnswer.dropped > 0 ? [`(${parsedAnswer.dropped} unverified receipt(s) dropped)`] : []),
          ].join('\n')
        : 'The source does not answer that.'
      return emit(io, payload, plain, asJson)
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      return fail(io, msg, isAuthError(msg) ? EXIT_AUTH : EXIT_ERROR, asJson)
    } finally {
      if (infoJsonPath) void fs.rm(infoJsonPath, {force: true})
    }
  }

  return fail(io, `unknown command "${command}"`, EXIT_USAGE, asJson)
}

function runRecent(
  sub: string,
  args: string[],
  values: Record<string, string>,
  opts: {asJson: boolean; yes: boolean; dryRun: boolean},
  io: Io,
): ExitCode {
  if (sub === 'list') {
    const parsedLimit = parseLimit(values['--limit'], 20)
    if (parsedLimit.error) return fail(io, parsedLimit.error, EXIT_USAGE, opts.asJson)
    const rows = loadHistory().slice(0, parsedLimit.limit!)
    const plain = rows.length
      ? rows.map(r => `${r.id}  ${r.artifact.padEnd(6)}  ${r.title}  ${r.url}`).join('\n')
      : 'No recent sources.'
    return emit(io, {count: rows.length, rows}, plain, opts.asJson)
  }

  if (sub === 'show') {
    const target = args[0]
    if (!target) return fail(io, 'missing <id-or-url> argument', EXIT_USAGE, opts.asJson)
    const row = findHistoryRow(target)
    if (!row) return fail(io, `recent entry "${target}" not found`, EXIT_ERROR, opts.asJson)
    const plain = [
      `id: ${row.id}`,
      `title: ${row.title}`,
      `url: ${row.url}`,
      `artifact: ${row.artifact}`,
      `at: ${row.at}`,
      ...(row.filepath ? [`filepath: ${row.filepath}`] : []),
    ].join('\n')
    return emit(io, row, plain, opts.asJson)
  }

  if (sub === 'search') {
    const query = args.join(' ').trim()
    if (!query) return fail(io, 'missing <query> argument', EXIT_USAGE, opts.asJson)
    const parsedLimit = parseLimit(values['--limit'], 20)
    if (parsedLimit.error) return fail(io, parsedLimit.error, EXIT_USAGE, opts.asJson)
    const rows = searchHistory(query).slice(0, parsedLimit.limit!)
    const plain = rows.length
      ? rows.map(r => `${r.id}  ${r.artifact.padEnd(6)}  ${r.title}  ${r.url}`).join('\n')
      : `No recent sources matching "${query}".`
    return emit(io, {query, count: rows.length, rows}, plain, opts.asJson)
  }

  if (sub === 'add') {
    const url = args[0]
    const urlErr = validateUrl(url)
    if (urlErr) return fail(io, urlErr, EXIT_USAGE, opts.asJson)
    const title = values['--title'] || url!
    const artifact = values['--artifact'] || ASKED
    const filepath = values['--filepath']
    const id = rowIdForUrl(url!)
    const entry = {id, url: url!, title, artifact, at: new Date().toISOString(), ...(filepath ? {filepath} : {})}

    if (opts.dryRun) {
      return emit(io, {dryRun: true, action: 'recent.add', entry}, `dry-run: would add ${id} (${title})`, opts.asJson)
    }
    if (!opts.yes) {
      return fail(io, 'refusing to modify history without --yes (pass --dry-run to preview)', EXIT_USAGE, opts.asJson)
    }
    const rows = addToHistory(entry)
    return emit(io, {added: rows[0]!, total: rows.length}, `added ${rows[0]!.id} ${rows[0]!.title}`, opts.asJson)
  }

  if (sub === 'delete') {
    const target = args[0]
    if (!target) return fail(io, 'missing <id-or-url> argument', EXIT_USAGE, opts.asJson)
    const existing = findHistoryRow(target)
    if (opts.dryRun) {
      return emit(
        io,
        {dryRun: true, action: 'recent.delete', found: Boolean(existing), entry: existing ?? null},
        existing ? `dry-run: would delete ${existing.id} (${existing.title})` : `dry-run: entry "${target}" not found`,
        opts.asJson,
      )
    }
    if (!opts.yes) {
      return fail(io, 'refusing to delete from history without --yes (pass --dry-run to preview)', EXIT_USAGE, opts.asJson)
    }
    const {removed, rows} = removeHistoryRow(target)
    if (!removed) return fail(io, `recent entry "${target}" not found`, EXIT_ERROR, opts.asJson)
    return emit(io, {deleted: removed, remaining: rows.length}, `deleted ${removed.id} ${removed.title}`, opts.asJson)
  }

  if (sub === 'clear') {
    const count = loadHistory().length
    if (opts.dryRun) {
      return emit(io, {dryRun: true, action: 'recent.clear', count}, `dry-run: would clear ${count} row(s)`, opts.asJson)
    }
    if (!opts.yes) {
      return fail(io, 'refusing to clear history without --yes (pass --dry-run to preview)', EXIT_USAGE, opts.asJson)
    }
    const cleared = clearHistory()
    return emit(io, {cleared}, `cleared ${cleared} row(s)`, opts.asJson)
  }

  return fail(io, `unknown recent subcommand "${sub}"`, EXIT_USAGE, opts.asJson)
}

function runConfig(
  sub: string,
  args: string[],
  opts: {asJson: boolean; yes: boolean; dryRun: boolean},
  io: Io,
): ExitCode {
  if (sub === 'list') {
    const config = loadConfig()
    const plain = Object.entries(config)
      .map(([k, v]) => `${k}=${v}`)
      .join('\n')
    return emit(io, config, plain, opts.asJson)
  }

  if (sub === 'get') {
    const key = args[0]
    if (!key) return fail(io, 'missing <key> argument', EXIT_USAGE, opts.asJson)
    if (!isConfigKey(key)) return fail(io, `unknown config key "${key}"`, EXIT_USAGE, opts.asJson)
    const config = loadConfig()
    return emit(io, {key, value: config[key]}, String(config[key]), opts.asJson)
  }

  if (sub === 'set') {
    const [key, value] = args
    if (!key || value === undefined) return fail(io, 'expected <key> <value>', EXIT_USAGE, opts.asJson)
    if (!isConfigKey(key)) return fail(io, `unknown config key "${key}"`, EXIT_USAGE, opts.asJson)
    const parsed = parseConfigValue(key, value)
    if (parsed.error) return fail(io, parsed.error, EXIT_USAGE, opts.asJson)

    if (opts.dryRun) {
      return emit(
        io,
        {dryRun: true, action: 'config.set', key, value: parsed.value},
        `dry-run: would set ${key}=${parsed.value}`,
        opts.asJson,
      )
    }
    if (!opts.yes) {
      return fail(io, 'refusing to write config without --yes (pass --dry-run to preview)', EXIT_USAGE, opts.asJson)
    }
    const result = setConfigKey(key, value)
    if (result.error || !result.config) return fail(io, result.error || 'failed to save config', EXIT_ERROR, opts.asJson)
    return emit(io, {key, value: result.config[key], config: result.config}, `${key}=${result.config[key]}`, opts.asJson)
  }

  if (sub === 'reset') {
    const defaults = defaultConfig()
    if (opts.dryRun) {
      return emit(io, {dryRun: true, action: 'config.reset', defaults}, 'dry-run: would reset config to defaults', opts.asJson)
    }
    if (!opts.yes) {
      return fail(io, 'refusing to reset config without --yes (pass --dry-run to preview)', EXIT_USAGE, opts.asJson)
    }
    const next = resetConfig()
    return emit(io, {reset: true, config: next}, 'config reset to defaults', opts.asJson)
  }

  return fail(io, `unknown config subcommand "${sub}"`, EXIT_USAGE, opts.asJson)
}
