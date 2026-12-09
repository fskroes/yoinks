export function rootHelp(version: string): string {
  return `yoinks ${version} - media downloader, timed transcript extractor, and receipt-gated Q&A CLI/TUI

Usage
  $ yoinks [url] [options]
  $ yoinks <command> [args] [options]

Commands
  probe       Inspect media metadata, formats, chapters, and caption languages
  download    Download video or audio from a source URL
  transcript  Extract a timed, skippable-marked transcript (txt, md, json, srt)
  ask         Ask a question or summarize a source with timestamp-checked receipts
  recent      Manage recent yoinked sources (list, show, search, add, delete, clear)
  config      Manage persistent defaults (list, get, set, reset)
  doctor      Check yt-dlp, ffmpeg, whisper.cpp, and AI assistant binaries
  update      Update the yt-dlp binary

TUI Options
  --theme <mode>  Use auto, light, or dark for the interactive TUI
  -h, --help      Show help
  -v, --version   Show version

Exit Codes
  0  Success
  1  Runtime or upstream error
  2  Usage error or write refused without --yes
  3  Authentication or cookie access error

Examples
  $ yoinks https://youtu.be/dQw4w9WgXcQ
  $ yoinks probe https://youtu.be/dQw4w9WgXcQ --json
  $ yoinks transcript https://youtu.be/dQw4w9WgXcQ --format md --stdout
  $ yoinks ask https://youtu.be/dQw4w9WgXcQ "What is their setup?" --json
  $ yoinks recent list --limit 10 --json
  $ yoinks doctor --json
`
}

export const COMMAND_HELP: Record<string, string> = {
  probe: `yoinks probe - Inspect media metadata, formats, chapters, and caption languages

Usage
  $ yoinks probe <url> [options]

Options
  --cookies <browser>  Browser cookies: auto, none, safari, chrome, firefox, brave, edge, chromium
  --playlist           Inspect playlist entries instead of a single item
  --json               Output machine-readable JSON
  -h, --help           Show this help

Example
  $ yoinks probe https://youtu.be/dQw4w9WgXcQ --json
`,
  download: `yoinks download - Download video or audio from a source URL

Usage
  $ yoinks download <url> [options]

Options
  --quality <preset>   Video height or preset: best, mp3, 1080p, 720p, 480p (default: best)
  -o, --out <dir>      Output directory (default: configured outDir)
  --section <range>    Download a clip range, for example 0:30-1:45
  --cookies <browser>  Browser cookies: auto, none, safari, chrome, firefox, brave, edge, chromium
  --dry-run            Print the download plan without writing files
  --yes                Confirm writing the downloaded file
  --json               Output machine-readable JSON
  -h, --help           Show this help

Example
  $ yoinks download https://youtu.be/dQw4w9WgXcQ --quality mp3 -o ~/Downloads --yes --json
`,
  transcript: `yoinks transcript - Extract a timed, skippable-marked transcript

Usage
  $ yoinks transcript <url> [options]

Options
  --format <fmt>           Output format: txt, md, json, srt (default: configured transcriptFormat)
  --lang <lang>            Caption language(s), for example en, nl, auto (default: configured lang)
  --whisper-model <model>  Whisper GGML model filename or absolute path
  --cookies <browser>      Browser cookies: auto, none, safari, chrome, firefox, brave, edge, chromium
  -o, --out <dir>          Output directory when saving to disk
  --stdout                 Print the transcript to stdout without writing a file
  --dry-run                Print the extraction plan without writing files
  --yes                    Confirm writing the transcript file
  --json                   Output machine-readable JSON
  -h, --help               Show this help

Example
  $ yoinks transcript https://youtu.be/dQw4w9WgXcQ --format md --stdout
`,
  ask: `yoinks ask - Ask a question about a source with timestamp-checked receipts

Usage
  $ yoinks ask <url> <question> [options]

Options
  --mode <mode>            Prompt mode: qa, summary, chapters, quotes (default: qa)
  --assistant <name>       Assistant CLI: auto, claude, codex, gemini
  --lang <lang>            Caption language(s) (default: configured lang)
  --whisper-model <model>  Whisper GGML model filename or absolute path
  --cookies <browser>      Browser cookies: auto, none, safari, chrome, firefox, brave, edge, chromium
  --save <path>            Write the answer as Markdown to a file (requires --yes)
  --dry-run                Print the plan without calling the assistant or writing files
  --yes                    Confirm writing when --save is used
  --json                   Output machine-readable JSON
  -h, --help               Show this help

Example
  $ yoinks ask https://youtu.be/dQw4w9WgXcQ "What mic does he use?" --json
`,
  recent: `yoinks recent - Manage recent yoinked sources

Usage
  $ yoinks recent <subcommand> [args] [options]

Subcommands
  list    List recent sources
  show    Show one recent source by id or URL
  search  Search recent sources by title, URL, or artifact
  add     Add or update a recent source entry
  delete  Delete one recent source by id or URL
  clear   Clear all recent sources

Example
  $ yoinks recent list --limit 10 --json
`,
  'recent list': `yoinks recent list - List recent yoinked sources

Usage
  $ yoinks recent list [options]

Options
  --limit <n>  Maximum rows to return (default: 20)
  --json       Output machine-readable JSON
  -h, --help   Show this help

Example
  $ yoinks recent list --limit 5 --json
`,
  'recent show': `yoinks recent show - Show one recent source by id or URL

Usage
  $ yoinks recent show <id-or-url> [options]

Options
  --json      Output machine-readable JSON
  -h, --help  Show this help

Example
  $ yoinks recent show a1b2c3d4 --json
`,
  'recent search': `yoinks recent search - Search recent sources

Usage
  $ yoinks recent search <query> [options]

Options
  --limit <n>  Maximum rows to return (default: 20)
  --json       Output machine-readable JSON
  -h, --help   Show this help

Example
  $ yoinks recent search "setup" --json
`,
  'recent add': `yoinks recent add - Add or update a recent source entry

Usage
  $ yoinks recent add <url> [options]

Options
  --title <text>     Source title (default: url)
  --artifact <ext>   Artifact type, for example mp4, mp3, txt, asked (default: asked)
  --filepath <path>  Optional saved file path
  --dry-run          Preview the entry without modifying history
  --yes              Confirm writing to history
  --json             Output machine-readable JSON
  -h, --help         Show this help

Example
  $ yoinks recent add https://youtu.be/dQw4w9WgXcQ --title "Demo" --artifact mp4 --yes --json
`,
  'recent delete': `yoinks recent delete - Delete one recent source by id or URL

Usage
  $ yoinks recent delete <id-or-url> [options]

Options
  --dry-run   Preview what would be deleted without modifying history
  --yes       Confirm deleting the entry
  --json      Output machine-readable JSON
  -h, --help  Show this help

Example
  $ yoinks recent delete a1b2c3d4 --yes --json
`,
  'recent clear': `yoinks recent clear - Clear all recent sources

Usage
  $ yoinks recent clear [options]

Options
  --dry-run   Preview how many rows would be removed
  --yes       Confirm clearing all recent rows
  --json      Output machine-readable JSON
  -h, --help  Show this help

Example
  $ yoinks recent clear --yes --json
`,
  config: `yoinks config - Manage persistent yoinks defaults

Usage
  $ yoinks config <subcommand> [args] [options]

Subcommands
  list   List all configuration values
  get    Get one configuration value
  set    Set one configuration value
  reset  Reset all configuration values to defaults

Example
  $ yoinks config list --json
`,
  'config list': `yoinks config list - List all configuration values

Usage
  $ yoinks config list [options]

Options
  --json      Output machine-readable JSON
  -h, --help  Show this help

Example
  $ yoinks config list --json
`,
  'config get': `yoinks config get - Get one configuration value

Usage
  $ yoinks config get <key> [options]

Options
  --json      Output machine-readable JSON
  -h, --help  Show this help

Example
  $ yoinks config get outDir --json
`,
  'config set': `yoinks config set - Set one configuration value

Usage
  $ yoinks config set <key> <value> [options]

Keys
  outDir, lang, cookies, assistant, whisperModel, transcriptFormat, theme, timeoutMs

Options
  --dry-run   Preview the config change without writing
  --yes       Confirm writing config.json
  --json      Output machine-readable JSON
  -h, --help  Show this help

Example
  $ yoinks config set lang nl --yes --json
`,
  'config reset': `yoinks config reset - Reset configuration to defaults

Usage
  $ yoinks config reset [options]

Options
  --dry-run   Preview default values without writing
  --yes       Confirm resetting config.json
  --json      Output machine-readable JSON
  -h, --help  Show this help

Example
  $ yoinks config reset --yes --json
`,
  doctor: `yoinks doctor - Check yt-dlp, ffmpeg, whisper.cpp, and AI assistants

Usage
  $ yoinks doctor [options]

Options
  --json      Output machine-readable JSON
  -h, --help  Show this help

Example
  $ yoinks doctor --json
`,
  update: `yoinks update - Update the yt-dlp binary

Usage
  $ yoinks update [options]

Options
  --dry-run   Show which yt-dlp binary would be updated
  --yes       Confirm running yt-dlp -U
  --json      Output machine-readable JSON
  -h, --help  Show this help

Example
  $ yoinks update --yes --json
`,
}
