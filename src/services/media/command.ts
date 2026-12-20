import {spawn, type ChildProcess} from 'node:child_process'

export type SpawnFn = typeof spawn

export function commandWorks(cmd: string, args: string[], spawnFn: SpawnFn = spawn): Promise<boolean> {
  return new Promise(resolve => {
    let child: ChildProcess
    try {
      child = spawnFn(cmd, args, {stdio: 'ignore'})
    } catch {
      resolve(false)
      return
    }
    let settled = false
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      resolve(ok)
    }
    child.on('error', () => finish(false))
    child.on('close', code => finish(code === 0))
  })
}

export function commandOutput(
  cmd: string,
  args: string[],
  timeoutMs = 4000,
  spawnFn: SpawnFn = spawn,
): Promise<string | undefined> {
  return new Promise(resolve => {
    let child: ChildProcess
    try {
      child = spawnFn(cmd, args, {stdio: ['ignore', 'pipe', 'pipe']})
    } catch {
      resolve(undefined)
      return
    }
    let out = ''
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      try {
        child.kill('SIGTERM')
      } catch {
        resolve(undefined)
        return
      }
      resolve(undefined)
    }, timeoutMs)

    child.stdout?.on('data', chunk => (out += chunk))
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
