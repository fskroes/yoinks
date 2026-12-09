import React, {useCallback, useEffect, useRef, useState} from 'react'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {Text, useApp, useInput, useStdout} from 'ink'
import Spinner from 'ink-spinner'
import {FullScreen} from '../components/fullscreen.js'
import {Logo} from '../components/logo.js'
import {RECENT_ROWS, recentTitle} from '../components/recent.js'
import {Shortcuts} from '../components/shortcuts.js'
import type {
  Asked,
  Block,
  Chapter,
  DownloadChoice,
  DownloadProgress,
  Platform,
  Receipt,
  Turn,
  VideoInfo,
} from '../contracts/index.js'
import {clickTargetAt, findFrameRow, frameRowSpan, type ClickTarget} from '../lib/click-map.js'
import {shortenPath} from '../lib/format.js'
import {useMouseClick} from '../lib/use-mouse-click.js'
import {
  ask,
  buildExpansionPrompt,
  buildFollowUpPrompt,
  buildPrompt,
  findAssistant,
  parseAnswer,
  renderAnswerMarkdown,
} from '../services/ai/index.js'
import {
  buildChoices,
  detectPlatform,
  download,
  ensureYtDlp,
  findFfmpeg,
  isProbablyUrl,
  probe,
} from '../services/media/index.js'
import {
  addToHistory,
  ASKED,
  loadConfig,
  loadHistory,
  logAsk,
  writeClipboard,
} from '../services/storage/index.js'
import {obtainTranscript, renderTranscriptFormat, stamp} from '../services/transcript/index.js'
import {nextThemeMode, ThemeProvider, type ThemeMode, useTheme} from '../theme.js'
import {AnswerScreen} from './screens/AnswerScreen.js'
import {DoneScreen} from './screens/DoneScreen.js'
import {ErrorScreen} from './screens/ErrorScreen.js'
import {HomeScreen} from './screens/HomeScreen.js'
import {PickScreen} from './screens/PickScreen.js'
import {ProgressScreen} from './screens/ProgressScreen.js'
import {choiceLabel, DONE_LABEL, Gap, HINTS, type Outcome, type Phase, TAGLINE, YOINK_BUTTON} from './types.js'

export type {Outcome} from './types.js'

type AppProps = {
  version: string
  initialUrl?: string
  clipboardUrl?: string
  initialThemeMode?: ThemeMode
  onOutcome: (outcome: Outcome) => void
}

export function App({initialThemeMode = 'auto', ...props}: AppProps) {
  const [themeMode, setThemeMode] = useState(initialThemeMode)
  const cycleTheme = useCallback(() => {
    setThemeMode(nextThemeMode)
  }, [])

  return (
    <ThemeProvider mode={themeMode}>
      <AppContent {...props} cycleTheme={cycleTheme} />
    </ThemeProvider>
  )
}

function AppContent({
  version,
  initialUrl,
  clipboardUrl,
  onOutcome,
  cycleTheme,
}: {
  version: string
  initialUrl?: string
  clipboardUrl?: string
  onOutcome: (outcome: Outcome) => void
  cycleTheme: () => void
}) {
  const theme = useTheme()
  const {exit} = useApp()
  const {stdout} = useStdout()
  const config = loadConfig()
  const [url, setUrl] = useState(initialUrl ?? '')
  const [urlInput, setUrlInput] = useState('')
  const [history, setHistory] = useState(loadHistory)
  const [recentCursor, setRecentCursor] = useState(-1)
  const [platform, setPlatform] = useState<Platform>()
  const [info, setInfo] = useState<VideoInfo>()
  const [chapters, setChapters] = useState<Chapter[]>([])
  const [availableLanguages, setAvailableLanguages] = useState<string[]>([])
  const [choices, setChoices] = useState<DownloadChoice[]>([])
  const [asking, setAsking] = useState(false)
  const [question, setQuestion] = useState('')
  const [revealed, setRevealed] = useState(false)
  const [receiptCursor, setReceiptCursor] = useState(0)
  const [copiedNotice, setCopiedNotice] = useState<string>()
  const conversationRef = useRef<{conversation: string; blocks: Block[]} | undefined>(undefined)
  const ytdlpRef = useRef('')
  const highlightRef = useRef(0)
  const infoJsonRef = useRef<string | undefined>(undefined)
  const abortRef = useRef<AbortController | undefined>(undefined)
  const [phase, setPhase] = useState<Phase>(initialUrl ? {name: 'probing', status: 'warming up…'} : {name: 'input'})

  const columns = stdout?.columns && stdout.columns > 0 ? stdout.columns : 80
  const boxWidth = Math.max(14, Math.min(64, columns - 6))
  const contentWidth = Math.max(10, Math.min(columns - 4, 78))
  const recentWidth = boxWidth + YOINK_BUTTON.length + 4
  const recentRows = history.slice(0, RECENT_ROWS)

  const flashCopied = useCallback((label: string) => {
    setCopiedNotice(label)
    setTimeout(() => setCopiedNotice(undefined), 2000)
  }, [])

  const startProbe = useCallback(async (targetUrl: string) => {
    const cfg = loadConfig()
    const controller = new AbortController()
    abortRef.current = controller
    conversationRef.current = undefined
    setPlatform(detectPlatform(targetUrl))
    setPhase({name: 'probing', status: 'warming up…'})
    try {
      const ytdlp =
        ytdlpRef.current ||
        (await ensureYtDlp(status => setPhase({name: 'probing', status}), controller.signal))
      ytdlpRef.current = ytdlp
      if (controller.signal.aborted) return
      setPhase({name: 'probing', status: 'fetching video info…'})
      const result = await probe(ytdlp, targetUrl, {signal: controller.signal, cookies: cfg.cookies})
      if (controller.signal.aborted) return
      infoJsonRef.current = result.infoJsonPath
      setInfo(result.info)
      setChapters(result.chapters)
      setAvailableLanguages(result.availableLanguages)
      setChoices(buildChoices(result.info))
      highlightRef.current = 0
      setPhase({name: 'picking'})
    } catch (error) {
      if (controller.signal.aborted) return
      setPhase({name: 'error', message: error instanceof Error ? error.message : String(error)})
    }
  }, [])

  useEffect(() => {
    if (initialUrl) void startProbe(initialUrl)
  }, [initialUrl, startProbe])

  const resetToInput = useCallback(() => {
    setUrl('')
    setUrlInput('')
    setPlatform(undefined)
    setInfo(undefined)
    setChapters([])
    setAvailableLanguages([])
    setChoices([])
    setAsking(false)
    setQuestion('')
    setCopiedNotice(undefined)
    setRecentCursor(-1)
    conversationRef.current = undefined
    setPhase({name: 'input'})
  }, [])

  const backToPicking = useCallback(() => {
    setAsking(false)
    setQuestion('')
    setCopiedNotice(undefined)
    setPhase({name: 'picking'})
  }, [])

  const cancelRun = useCallback(() => {
    abortRef.current?.abort()
    resetToInput()
    setUrlInput(url)
  }, [resetToInput, url])

  const cancelTurn = useCallback(() => {
    if (!conversationRef.current) {
      cancelRun()
      return
    }
    abortRef.current?.abort()
    backToPicking()
  }, [backToPicking, cancelRun])

  const leaveError = useCallback(() => {
    if (conversationRef.current) backToPicking()
    else resetToInput()
  }, [backToPicking, resetToInput])

  const handleCopy = useCallback(() => {
    if (phase.name === 'done') {
      if (writeClipboard(phase.filepath)) flashCopied('path copied to clipboard')
      return
    }
    if (phase.name === 'answered' && phase.answer) {
      if (revealed) {
        const receipt = phase.answer.receipts[receiptCursor] ?? phase.answer.receipts[0]
        if (!receipt) return
        const payload = receipt.jumpUrl || `[${stamp(receipt.at)}] ${receipt.text}`
        if (writeClipboard(payload)) flashCopied(receipt.jumpUrl ? 'timestamp link copied' : 'receipt copied')
      } else {
        const md = renderAnswerMarkdown({
          title: info?.title,
          url,
          question: phase.question,
          answer: phase.answer,
          dropped: phase.dropped,
        })
        if (writeClipboard(md)) flashCopied('answer copied to clipboard')
      }
    }
  }, [flashCopied, info?.title, phase, receiptCursor, revealed, url])

  const landTurn = (shownAs: string, turn: Turn, blocks: Block[], asked: Asked) => {
    const parsed = parseAnswer(turn.text, blocks, url)
    conversationRef.current = {conversation: turn.conversation, blocks}
    setRevealed(false)
    setReceiptCursor(0)
    setCopiedNotice(undefined)
    setPhase({name: 'answered', question: shownAs, ...parsed})
    const title = info?.title || url
    const at = new Date().toISOString()
    setHistory(addToHistory({url, title, artifact: ASKED, at}))
    logAsk({
      ...asked,
      at,
      url,
      title,
      receipts: parsed.answer?.receipts.length ?? 0,
      dropped: parsed.dropped,
    })
  }

  const runFollowUp = (shownAs: string, prompt: string, asked: Asked): boolean => {
    if (!conversationRef.current) return false
    const cfg = loadConfig()
    const {conversation, blocks} = conversationRef.current
    setAsking(false)
    const controller = new AbortController()
    abortRef.current = controller
    setPhase({name: 'answering', status: 'looking for an assistant…'})
    void (async () => {
      try {
        const assistant = await findAssistant(cfg.assistant)
        if (controller.signal.aborted) return
        setPhase({name: 'answering', status: `asking ${assistant.name}…`})
        const turn = await ask(assistant, prompt, {
          conversation,
          signal: controller.signal,
          timeoutMs: cfg.timeoutMs,
        })
        if (controller.signal.aborted) return
        landTurn(shownAs, turn, blocks, asked)
      } catch (error) {
        if (controller.signal.aborted) return
        setPhase({name: 'error', message: error instanceof Error ? error.message : String(error)})
      }
    })()
    return true
  }

  const handleExpand = (receipt: Receipt) => {
    runFollowUp(`more about [${stamp(receipt.at)}] ${receipt.text}`, buildExpansionPrompt(receipt), {
      kind: 'expansion',
      second: receipt.at,
    })
  }

  const handleAsk = (asked: string) => {
    const trimmed = asked.trim()
    if (!trimmed) return
    if (runFollowUp(trimmed, buildFollowUpPrompt(trimmed), {kind: 'question', question: trimmed})) return
    const cfg = loadConfig()
    setAsking(false)
    const controller = new AbortController()
    abortRef.current = controller
    setPhase({name: 'answering', status: 'looking for an assistant…'})
    void (async () => {
      try {
        const assistant = await findAssistant(cfg.assistant)
        if (controller.signal.aborted) return
        const result = await obtainTranscript(
          {
            ytdlp: ytdlpRef.current,
            url,
            lang: cfg.lang,
            cookies: cfg.cookies,
            whisperModel: cfg.whisperModel,
            infoJsonPath: infoJsonRef.current,
          },
          {
            onStatus: status => setPhase({name: 'transcribing', status}),
            onPercent: percent => setPhase(prev => (prev.name === 'transcribing' ? {...prev, percent} : prev)),
          },
          controller.signal,
        )
        if (controller.signal.aborted) return
        setPhase({name: 'answering', status: `asking ${assistant.name}…`})
        const turn = await ask(
          assistant,
          buildPrompt({
            title: info?.title,
            url,
            blocks: result.blocks,
            regions: result.regions,
            question: trimmed,
          }),
          {signal: controller.signal, timeoutMs: cfg.timeoutMs},
        )
        if (controller.signal.aborted) return
        landTurn(trimmed, turn, result.blocks, {kind: 'question', question: trimmed})
      } catch (error) {
        if (controller.signal.aborted) return
        setPhase({name: 'error', message: error instanceof Error ? error.message : String(error)})
      }
    })()
  }

  const handlePick = (item: {value: number}) => {
    const choice = choices[item.value]
    if (!choice) return
    const cfg = loadConfig()
    const controller = new AbortController()
    abortRef.current = controller
    const isTranscript = choice.kind === 'transcript'
    setPhase(
      isTranscript
        ? {name: 'transcribing', status: 'looking for captions…'}
        : {name: 'downloading', choice, processing: false},
    )
    void (async () => {
      const finish = (filepath: string) => {
        onOutcome({filepath})
        setHistory(
          addToHistory({
            url,
            title: info?.title || url,
            artifact: path.extname(filepath).slice(1) || 'file',
            at: new Date().toISOString(),
            filepath,
          }),
        )
        setPhase({name: 'done', filepath})
      }
      try {
        if (isTranscript) {
          const result = await obtainTranscript(
            {
              ytdlp: ytdlpRef.current,
              url,
              lang: cfg.lang,
              cookies: cfg.cookies,
              whisperModel: cfg.whisperModel,
              infoJsonPath: infoJsonRef.current,
            },
            {
              onStatus: status => setPhase({name: 'transcribing', status}),
              onPercent: percent => setPhase(prev => (prev.name === 'transcribing' ? {...prev, percent} : prev)),
            },
            controller.signal,
          )
          await fs.mkdir(cfg.outDir, {recursive: true})
          const stem = result.suggestedName || 'transcript'
          const filepath = path.join(cfg.outDir, `${stem}.${cfg.transcriptFormat}`)
          await fs.writeFile(
            filepath,
            renderTranscriptFormat(
              {
                title: info?.title,
                url,
                blocks: result.blocks,
                regions: result.regions,
                chapters,
                language: result.language,
              },
              cfg.transcriptFormat,
            ),
          )
          finish(filepath)
          return
        }

        const handlers = {
          onProgress: (progress: DownloadProgress) =>
            setPhase(prev => (prev.name === 'downloading' ? {...prev, progress, processing: false} : prev)),
          onProcessing: () =>
            setPhase(prev => (prev.name === 'downloading' ? {...prev, processing: true} : prev)),
        }
        const ffmpegLocation = await findFfmpeg()
        await fs.mkdir(cfg.outDir, {recursive: true})
        const base = {
          ytdlp: ytdlpRef.current,
          ffmpegLocation,
          url,
          choice,
          outDir: cfg.outDir,
          cookies: cfg.cookies,
        }
        let filepath: string
        try {
          filepath = await download({...base, infoJsonPath: infoJsonRef.current}, handlers, controller.signal)
        } catch (error) {
          if (controller.signal.aborted) throw error
          setPhase(prev =>
            prev.name === 'downloading' ? {...prev, progress: undefined, refreshing: true} : prev,
          )
          filepath = await download(base, handlers, controller.signal)
        }
        finish(filepath)
      } catch (error) {
        if (controller.signal.aborted) return
        setPhase({name: 'error', message: error instanceof Error ? error.message : String(error)})
      }
    })()
  }

  useInput(
    (input, key) => {
      if (key.ctrl && input === 't') {
        cycleTheme()
        return
      }
      if ((phase.name === 'picking' || phase.name === 'answered') && asking) {
        if (key.escape) {
          setAsking(false)
          setQuestion('')
        }
        return
      }
      if (phase.name === 'done' && input === 'c' && !key.ctrl && !key.meta) {
        handleCopy()
        return
      }
      if (phase.name === 'answered' && phase.answer && input === 'c' && !key.ctrl && !key.meta) {
        handleCopy()
        return
      }
      if (phase.name === 'input' && recentRows.length > 0) {
        if (key.upArrow) {
          setRecentCursor(cursor => (cursor === -1 ? 0 : cursor === 0 ? recentRows.length - 1 : cursor - 1))
          return
        }
        if (key.downArrow) {
          setRecentCursor(cursor => (cursor === -1 || cursor === recentRows.length - 1 ? 0 : cursor + 1))
          return
        }
        if (key.escape && recentCursor >= 0) {
          setRecentCursor(-1)
          return
        }
        if (input && !key.ctrl && !key.meta && !key.return && !key.tab) setRecentCursor(-1)
      }
      if (phase.name === 'answered' && revealed && /^[1-9]$/.test(input) && !key.ctrl && !key.meta) {
        const index = Number(input) - 1
        if (index < (phase.answer?.receipts.length ?? 0)) {
          setReceiptCursor(index)
          return
        }
      }
      if (
        (phase.name === 'picking' || phase.name === 'answered') &&
        input &&
        !key.ctrl &&
        !key.meta &&
        !key.escape &&
        !key.return &&
        !key.tab &&
        !key.upArrow &&
        !key.downArrow
      ) {
        setQuestion(input)
        setAsking(true)
        return
      }
      if (key.escape && (phase.name === 'picking' || phase.name === 'done')) resetToInput()
      if (key.escape && phase.name === 'error') leaveError()
      if (key.escape && (phase.name === 'probing' || phase.name === 'downloading' || phase.name === 'transcribing'))
        cancelRun()
      if (key.escape && phase.name === 'answering') cancelTurn()
      if (key.escape && phase.name === 'answered') {
        if (revealed) setRevealed(false)
        else backToPicking()
      }
      if (phase.name === 'answered' && phase.answer) {
        const receipts = phase.answer.receipts
        if (revealed && key.upArrow) setReceiptCursor(cursor => Math.max(0, cursor - 1))
        if (revealed && key.downArrow) setReceiptCursor(cursor => Math.min(receipts.length - 1, cursor + 1))
        if (key.return && !revealed) {
          setRevealed(true)
          setReceiptCursor(0)
        } else if (key.return) {
          const target = receipts[receiptCursor] ?? receipts[0]
          if (target) handleExpand(target)
        }
      }
      if (key.return && phase.name === 'answered' && !phase.answer) backToPicking()
      if (key.return && phase.name === 'error') leaveError()
      if (key.return && phase.name === 'done') resetToInput()
    },
    {isActive: Boolean(process.stdin.isTTY)},
  )

  const handleUrlSubmit = (value: string) => {
    const trimmed = value.trim()
    if (!isProbablyUrl(trimmed)) {
      setPhase({name: 'input', warning: 'that doesn’t look like a link — paste a full url'})
      return
    }
    setUrl(trimmed)
    void startProbe(trimmed)
  }

  const handleHomeSubmit = (value: string) => {
    const row = recentCursor >= 0 ? recentRows[recentCursor] : undefined
    if (!row) return handleUrlSubmit(value)
    setRecentCursor(-1)
    handleUrlSubmit(row.url)
  }

  const clipboardOffered = Boolean(clipboardUrl) && urlInput === ''
  const clipboardAccepted = Boolean(clipboardUrl) && urlInput === clipboardUrl

  let hints: Array<[string, string]> = [...HINTS[phase.name], ['^t', `theme:${theme.mode}`]]
  if (phase.name === 'input' && recentRows.length > 0) {
    hints = [hints[0]!, ['↑↓', 'recent'], ...hints.slice(1)]
  }
  if (phase.name === 'picking' && asking) {
    hints = [['↵', 'ask'], ['esc', 'back to saving'], ['^c', 'quit'], ['^t', `theme:${theme.mode}`]]
  }
  if (phase.name === 'answered' && asking) {
    hints = [['↵', 'ask'], ['esc', 'back to the answer'], ['^c', 'quit'], ['^t', `theme:${theme.mode}`]]
  }
  if (phase.name === 'answered' && !asking && revealed) {
    hints = [
      ['↑↓', 'choose'],
      ['↵', 'expand'],
      ['c', 'copy'],
      ['esc', 'fold'],
      ['^c', 'quit'],
      ['^t', `theme:${theme.mode}`],
    ]
  }
  if (phase.name === 'answered' && !asking && !phase.answer) {
    hints = [['↵', 'back'], ['^c', 'quit'], ['^t', `theme:${theme.mode}`]]
  }

  const hintAction = (key: string): (() => void) | undefined => {
    if (key === '^c') return () => exit()
    if (key === '^t') return cycleTheme
    if (key === 'c') return handleCopy
    if (key === 'esc') {
      if (phase.name === 'answered') {
        if (asking) {
          return () => {
            setAsking(false)
            setQuestion('')
          }
        }
        return revealed ? () => setRevealed(false) : backToPicking
      }
      if (phase.name === 'answering') return cancelTurn
      if (phase.name === 'error') return leaveError
      return phase.name === 'probing' || phase.name === 'downloading' || phase.name === 'transcribing'
        ? cancelRun
        : resetToInput
    }
    if (key === '↵') {
      if (phase.name === 'input') return () => handleHomeSubmit(urlInput)
      if (phase.name === 'picking')
        return asking ? () => handleAsk(question) : () => handlePick({value: highlightRef.current})
      if (phase.name === 'answered') {
        if (asking) return () => handleAsk(question)
        if (!phase.answer) return backToPicking
        const receipts = phase.answer.receipts
        if (!revealed) {
          return () => {
            setRevealed(true)
            setReceiptCursor(0)
          }
        }
        const target = receipts[receiptCursor] ?? receipts[0]
        return target ? () => handleExpand(target) : undefined
      }
      if (phase.name === 'error') return leaveError
      if (phase.name === 'done') return resetToInput
    }
    return undefined
  }

  const clickTargets: ClickTarget[] = []
  if (phase.name === 'input') {
    clickTargets.push({match: `  ${YOINK_BUTTON}  `, padY: 1, action: () => handleHomeSubmit(urlInput)})
    for (const row of recentRows) {
      clickTargets.push({match: recentTitle(row, recentWidth), action: () => handleUrlSubmit(row.url)})
    }
  }
  if (phase.name === 'picking') {
    for (const [index, choice] of choices.entries()) {
      clickTargets.push({match: choiceLabel(choice), action: () => handlePick({value: index})})
    }
  }
  if (phase.name === 'done') {
    clickTargets.push({match: DONE_LABEL, padX: 4, padY: 1, action: resetToInput})
  }
  for (const [key, label] of hints) {
    const action = hintAction(key)
    if (action) clickTargets.push({match: `${key} ${label}`, action})
  }

  useMouseClick(
    (x, y) => {
      const taglineRow = findFrameRow(TAGLINE)
      if (taglineRow > 3 && y - 1 >= taglineRow - 4 && y - 1 <= taglineRow - 2) {
        const span = frameRowSpan(y - 1)
        if (span && x >= span[0] - 1 && x <= span[1] + 1) {
          if (
            phase.name === 'probing' ||
            phase.name === 'downloading' ||
            phase.name === 'transcribing' ||
            phase.name === 'answering'
          )
            cancelRun()
          else if (phase.name !== 'input') resetToInput()
          return
        }
      }
      clickTargetAt(x, y, clickTargets)?.action()
    },
    Boolean(process.stdin.isTTY),
  )

  const statusLine = `saving to ${shortenPath(config.outDir, os.homedir(), 32)} · lang:${config.lang} · cookies:${config.cookies}`

  return (
    <FullScreen>
      <Logo />
      <Gap />
      <Text color={theme.primary}>{TAGLINE}</Text>
      <Text color={theme.gray} dimColor={theme.dimSecondary}>
        youtube · x · instagram · threads · tiktok · +1800 more · v{version}
      </Text>
      <Gap />

      {phase.name === 'input' && (
        <HomeScreen
          boxWidth={boxWidth}
          recentWidth={recentWidth}
          urlInput={urlInput}
          onUrlInputChange={setUrlInput}
          onSubmit={handleHomeSubmit}
          warning={phase.warning}
          clipboardUrl={clipboardUrl}
          clipboardOffered={clipboardOffered}
          clipboardAccepted={clipboardAccepted}
          recentRows={recentRows}
          recentCursor={recentCursor}
          statusLine={statusLine}
        />
      )}

      {(phase.name === 'probing' ||
        phase.name === 'downloading' ||
        phase.name === 'transcribing' ||
        phase.name === 'answering') && (
        <ProgressScreen
          phase={phase}
          url={url}
          platform={platform}
          info={info}
          boxWidth={boxWidth}
          contentWidth={contentWidth}
        />
      )}

      {phase.name === 'picking' && platform && (
        <PickScreen
          contentWidth={contentWidth}
          boxWidth={boxWidth}
          platform={platform}
          info={info}
          chapters={chapters}
          availableLanguages={availableLanguages}
          choices={choices}
          asking={asking}
          question={question}
          onQuestionChange={setQuestion}
          onPick={handlePick}
          onHighlight={value => (highlightRef.current = value)}
          onAsk={handleAsk}
        />
      )}

      {phase.name === 'answered' && (
        <AnswerScreen
          contentWidth={contentWidth}
          boxWidth={boxWidth}
          question={phase.question}
          answer={phase.answer}
          dropped={phase.dropped}
          revealed={revealed}
          receiptCursor={receiptCursor}
          asking={asking}
          followUp={question}
          copiedNotice={copiedNotice}
          onFollowUpChange={setQuestion}
          onAsk={handleAsk}
        />
      )}

      {phase.name === 'done' && <DoneScreen filepath={phase.filepath} copiedNotice={copiedNotice} />}

      {phase.name === 'error' && <ErrorScreen message={phase.message} columns={columns} />}

      {hints.length > 0 ? (
        <>
          <Gap lines={2} />
          <Shortcuts
            items={hints}
            leading={
              phase.name === 'probing' ? (
                <Text>
                  <Text color={theme.primary}>
                    <Spinner type="dots" />
                  </Text>
                  <Text color={theme.gray} dimColor={theme.dimSecondary}> {phase.status}</Text>
                </Text>
              ) : undefined
            }
          />
        </>
      ) : null}
    </FullScreen>
  )
}
