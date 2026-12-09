import {EXIT_OK, type ExitCode} from '../../contracts/index.js'

export type Io = {
  stdout: (text: string) => void
  stderr: (text: string) => void
}

export const defaultIo: Io = {
  stdout: text => process.stdout.write(text),
  stderr: text => process.stderr.write(text),
}

export function emit(io: Io, data: unknown, plain: string, asJson: boolean): ExitCode {
  if (asJson) {
    io.stdout(`${JSON.stringify(data, null, 2)}\n`)
  } else {
    io.stdout(plain.endsWith('\n') ? plain : `${plain}\n`)
  }
  return EXIT_OK
}

export function fail(io: Io, message: string, code: ExitCode, asJson: boolean): ExitCode {
  if (asJson) {
    io.stderr(`${JSON.stringify({error: message, code})}\n`)
  } else {
    io.stderr(`yoinks: ${message}\n`)
  }
  return code
}
