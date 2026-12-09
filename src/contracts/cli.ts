export const EXIT_OK = 0
export const EXIT_ERROR = 1
export const EXIT_USAGE = 2
export const EXIT_AUTH = 3

export type ExitCode = typeof EXIT_OK | typeof EXIT_ERROR | typeof EXIT_USAGE | typeof EXIT_AUTH

export type DoctorCheck = {
  name: string
  status: 'ok' | 'warn' | 'missing'
  version?: string
  path?: string
  hint?: string
}

export type DoctorReport = {
  ok: boolean
  platform: string
  nodeVersion: string
  configDir: string
  outDir: string
  checks: DoctorCheck[]
}
