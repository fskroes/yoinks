import {spawn} from 'node:child_process'

export function commandWorks(cmd: string, args: string[]): Promise<boolean> {
  return new Promise(resolve => {
    const child = spawn(cmd, args, {stdio: 'ignore'})
    child.on('error', () => resolve(false))
    child.on('close', code => resolve(code === 0))
  })
}

export function commandOutput(cmd: string, args: string[], timeoutMs = 4000): Promise<string | undefined> {
  return new Promise(resolve => {
    const child = spawn(cmd, args, {stdio: ['ignore', 'pipe', 'pipe']})
    let out = ''
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      child.kill('SIGTERM')
      resolve(undefined)
    }, timeoutMs)

    child.stdout.on('data', chunk => (out += chunk))
    child.on('error', () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(undefined)
    })
    child.on('close', code => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(code === 0 ? out.trim() : undefined)
    })
  })
}
