import {spawn} from 'node:child_process'
import type {Assistant, Turn} from '../../contracts/index.js'
import {commandWorks} from '../media/index.js'

function parseLine(line: string): unknown {
  if (!line.trim()) return undefined
  try {
    return JSON.parse(line)
  } catch {
    return undefined
  }
}

export const KNOWN: Assistant[] = [
  {
    id: 'claude',
    name: 'Claude Code',
    command: 'claude',
    argsFor: () => ['-p', '--output-format', 'json'],
    resumeArgsFor: conversation => ['-p', '--resume', conversation, '--output-format', 'json'],
    parse: stdout => {
      for (const line of stdout.split('\n')) {
        const event = parseLine(line) as {type?: string; result?: string; session_id?: string} | undefined
        if (event?.type !== 'result') continue
        if (typeof event.result !== 'string' || !event.session_id) break
        return {text: event.result, conversation: event.session_id}
      }
      throw new Error('Claude Code replied in a shape Yoinks does not recognise.')
    },
  },
  {
    id: 'codex',
    name: 'Codex',
    command: 'codex',
    argsFor: () => ['exec', '--json', '--skip-git-repo-check', '-'],
    resumeArgsFor: conversation => ['exec', 'resume', conversation, '-', '--json', '--skip-git-repo-check'],
    parse: stdout => {
      let conversation = ''
      const texts: string[] = []
      for (const line of stdout.split('\n')) {
        const event = parseLine(line) as
          | {type?: string; thread_id?: string; item?: {type?: string; text?: string}}
          | undefined
        if (!event) continue
        if (event.type === 'thread.started' && event.thread_id) conversation = event.thread_id
        if (event.item?.type === 'agent_message' && event.item.text) texts.push(event.item.text)
      }
      if (!conversation || !texts.length) {
        throw new Error('Codex replied in a shape Yoinks does not recognise.')
      }
      return {text: texts.join('\n'), conversation}
    },
  },
  {
    id: 'gemini',
    name: 'Gemini CLI',
    command: 'gemini',
    argsFor: () => ['-p', '', '--output-format', 'json'],
    resumeArgsFor: conversation => ['--resume', conversation, '-p', '', '--output-format', 'json'],
    parse: stdout => {
      const parsed = parseLine(stdout.trim()) as {response?: string; session_id?: string} | undefined
      if (parsed && typeof parsed.response === 'string') {
        return {text: parsed.response, conversation: parsed.session_id || 'gemini-session'}
      }
      const trimmed = stdout.trim()
      if (trimmed) return {text: trimmed, conversation: 'gemini-session'}
      throw new Error('Gemini CLI replied in a shape Yoinks does not recognise.')
    },
  },
]

export async function findAssistant(preferred?: string): Promise<Assistant> {
  const target = (preferred || process.env['YOINKS_ASSISTANT'] || 'auto').trim().toLowerCase()
  if (target && target !== 'auto') {
    const match = KNOWN.find(a => a.id === target || a.command === target || a.name.toLowerCase() === target)
    if (!match) {
      throw new Error(`Unknown assistant "${target}". Supported: ${KNOWN.map(a => a.id).join(', ')}.`)
    }
    if (await commandWorks(match.command, ['--version'])) return match
    throw new Error(`Assistant "${match.name}" (${match.command}) is not installed on your PATH.`)
  }
  for (const assistant of KNOWN) {
    if (await commandWorks(assistant.command, ['--version'])) return assistant
  }
  throw new Error(
    'Answering needs an assistant on your PATH — install one with “npm i -g @anthropic-ai/claude-code” and try again.',
  )
}

export function ask(
  assistant: Assistant,
  prompt: string,
  opts?: {conversation?: string; signal?: AbortSignal; timeoutMs?: number},
): Promise<Turn> {
  return new Promise((resolve, reject) => {
    const args = opts?.conversation ? assistant.resumeArgsFor(opts.conversation) : assistant.argsFor()
    const child = spawn(assistant.command, args, {signal: opts?.signal, stdio: ['pipe', 'pipe', 'pipe']})

    let stdout = ''
    let stderr = ''
    let timedOut = false
    const timeoutMs = opts?.timeoutMs ?? 120_000
    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true
            child.kill('SIGTERM')
          }, timeoutMs)
        : undefined

    const finish = (fn: () => void) => {
      if (timer) clearTimeout(timer)
      fn()
    }

    child.stdout.setEncoding('utf8')
    child.stdout.on('data', chunk => (stdout += chunk))
    child.stderr.on('data', chunk => (stderr += chunk))
    child.on('error', err => finish(() => reject(err)))
    child.stdin.on('error', () => {})
    child.stdin.end(prompt)
    child.on('close', code => {
      if (timedOut) {
        finish(() => reject(new Error(`${assistant.name} timed out after ${Math.round(timeoutMs / 1000)}s.`)))
        return
      }
      if (code === 0) {
        try {
          const turn = assistant.parse(stdout)
          finish(() => resolve(turn))
        } catch (error) {
          finish(() => reject(error))
        }
        return
      }
      const last = stderr.trim().split('\n').filter(Boolean).at(-1)
      finish(() => reject(new Error(last || `${assistant.name} exited with code ${code}.`)))
    })
  })
}
