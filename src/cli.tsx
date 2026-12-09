import React from 'react'
import {createRequire} from 'node:module'
import {render} from 'ink'
import {App, type Outcome} from './app.js'
import {EXIT_USAGE} from './contracts/index.js'
import {parseArgs} from './lib/args.js'
import {captureFrames} from './lib/click-map.js'
import {rootHelp, runSubcommand, SUBCOMMANDS} from './services/cli/index.js'
import {isProbablyUrl} from './services/media/index.js'
import {loadConfig, readClipboard} from './services/storage/index.js'

const VERSION: string = createRequire(import.meta.url)('../package.json').version
const argv = process.argv.slice(2)

if (argv[0] && SUBCOMMANDS.has(argv[0])) {
  const code = await runSubcommand(argv, VERSION)
  process.exit(code)
}

const args = parseArgs(argv)

if (args.error) {
  console.error(`yoinks: ${args.error}\nTry “yoinks --help” for usage.`)
  process.exit(EXIT_USAGE)
}

if (args.help) {
  console.log(rootHelp(VERSION))
  process.exit(0)
}

if (args.version) {
  console.log(VERSION)
  process.exit(0)
}

if (args.initialUrl && !isProbablyUrl(args.initialUrl)) {
  console.error(`yoinks: unknown command “${args.initialUrl}”\nTry “yoinks --help” for usage.`)
  process.exit(EXIT_USAGE)
}

const initialUrl = args.initialUrl
const config = loadConfig()
const initialThemeMode = args.themeMode ?? config.theme
const isTTY = Boolean(process.stdout.isTTY)

if (!isTTY) {
  console.error('yoinks: interactive TUI requires a terminal. Use a subcommand such as `yoinks probe <url> --json` or `yoinks --help`.')
  process.exit(EXIT_USAGE)
}

let clipboardUrl: string | undefined
if (!initialUrl && isTTY) {
  const clipped = readClipboard().trim()
  if (clipped && !/\s/.test(clipped) && isProbablyUrl(clipped)) clipboardUrl = clipped
}
const enterAltScreen = () => process.stdout.write('\x1b[?1049h\x1b[H')
const leaveAltScreen = () => process.stdout.write('\x1b[?1006l\x1b[?1000l\x1b[?1049l')

enterAltScreen()
process.on('exit', leaveAltScreen)
for (const event of ['uncaughtException', 'unhandledRejection'] as const) {
  process.on(event, (error: unknown) => {
    leaveAltScreen()
    console.error(error)
    process.exit(1)
  })
}

let outcome: Outcome = {}
const {waitUntilExit} = render(
  <App
    version={VERSION}
    initialUrl={initialUrl}
    clipboardUrl={clipboardUrl}
    initialThemeMode={initialThemeMode}
    onOutcome={result => (outcome = result)}
  />,
  {stdout: captureFrames(process.stdout)},
)

await waitUntilExit()

leaveAltScreen()
if (outcome.filepath) {
  console.log(`✓ yoinked → ${outcome.filepath}`)
}
