# yoinks (`@fskroes/yoinkster`)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
  <img src="assets/logo-light.svg" alt="yoinks" width="288">
</picture>

Terminal media downloader, timed transcript extractor, and receipt-gated Q&A CLI/TUI for YouTube, X, Instagram, Threads, TikTok, and 1,800+ sites.

> **Fork lineage:** Maintained fork of [pablostanley/yoinks](https://github.com/pablostanley/yoinks) (`0.6.0`, MIT). Published as **`@fskroes/yoinkster`** (`2.0.0`) to avoid colliding with upstream `yoinks` on npm. Installs the `yoinks` command.

## Install

Requires Node 18+. `yt-dlp` and `ffmpeg` are detected on `PATH` or fetched/bundled automatically.

### From GitHub Packages

Configure the `@fskroes` scope in `~/.npmrc` (requires a GitHub token with `read:packages`):

```sh
@fskroes:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=YOUR_GITHUB_TOKEN
```

Then install globally:

```sh
npm install -g @fskroes/yoinkster
```

### From a GitHub Release tarball (no package registry token)

Each tagged release attaches the packed `.tgz` asset on [GitHub Releases](https://github.com/fskroes/yoinks/releases):

```sh
npm install -g https://github.com/fskroes/yoinks/releases/download/v2.0.0/fskroes-yoinkster-2.0.0.tgz
```

### From source (one-command local install)

Clone the repository and run the idempotent build + global link script:

```sh
git clone https://github.com/fskroes/yoinks.git
cd yoinks
npm run install:local
```

Verify the install:

```sh
$ yoinks --version
$ yoinks doctor --json
```

## What this v2 fork adds over upstream 0.6.0

- **Headless and agent CLI:** 8 subcommands (`probe`, `download`, `transcript`, `ask`, `recent`, `config`, `doctor`, `update`) with `--json`, `--dry-run`, `--yes` write guards, and structured exit codes (`0` ok, `1` runtime error, `2` usage or refused write, `3` auth or cookie error).
- **Persistent config and env overrides:** `~/.config/yoinks/config.json` managed via `yoinks config`, plus `YOINKS_*` environment variables for isolated runs and scripting.
- **Multi-format transcripts:** `txt`, `md`, `json`, and `srt` output with `--lang`, `--whisper-model`, and `--stdout`.
- **Expanded Q&A:** `ask --mode` (`qa`, `summary`, `chapters`, `quotes`), `--save <path>`, Gemini CLI support alongside Claude Code and Codex, and clickable timestamp jump URLs.
- **Media and TUI upgrades:** clip ranges (`--section`), playlist probing (`--playlist`), multi-browser `--cookies`, clipboard URL prefill on launch, `c` to copy answers/receipts/paths in the TUI, and a `scripts/verify` check suite.

<img src="assets/home.png" alt="yoinks home screen" width="100%">

## CLI Subcommands

All 8 subcommands run without the TUI, never prompt on stdin, support `--json`, and require `--yes` (or `--dry-run` to preview) before writing files or state.

| Subcommand | Purpose | Write guard |
| --- | --- | --- |
| `probe <url>` | Inspect metadata, formats, chapters, captions, and playlists | Read-only |
| `download <url>` | Download video, audio (`mp3`), or clip sections (`--section`) | `--yes` or `--dry-run` |
| `transcript <url>` | Extract timed, skippable-marked transcripts (`txt`, `md`, `json`, `srt`) | `--stdout`, `--yes`, or `--dry-run` |
| `ask <url> [question]` | Ask a question or run `summary`, `chapters`, or `quotes` with checked receipts | `--yes` when `--save` is used |
| `recent <action>` | Manage recent history (`list`, `show`, `search`, `add`, `delete`, `clear`) | `--yes` on `add`, `delete`, `clear` |
| `config <action>` | Manage `config.json` defaults (`list`, `get`, `set`, `reset`) | `--yes` on `set`, `reset` |
| `doctor` | Check `yt-dlp`, `ffmpeg`, `whisper.cpp`, and AI assistant binaries | Read-only |
| `update` | Update the `yt-dlp` binary (`yt-dlp -U`) | `--yes` or `--dry-run` |

### `probe`

```sh
$ yoinks probe https://youtu.be/dQw4w9WgXcQ --json
$ yoinks probe https://youtu.be/dQw4w9WgXcQ --playlist --cookies auto --json
```

### `download`

Presets for `--quality`: `best` (default), `mp3`, `1080p`, `720p`, `480p`.

```sh
$ yoinks download https://youtu.be/dQw4w9WgXcQ --quality mp3 -o ~/Downloads --yes --json
$ yoinks download https://youtu.be/dQw4w9WgXcQ --quality 1080p --section 0:30-1:45 --yes --json
$ yoinks download https://youtu.be/dQw4w9WgXcQ --quality best --dry-run --json
```

### `transcript`

Supported `--format` values:

- `txt`: plain timed blocks (`[m:ss] text`) with skippable region markers and cue phrases.
- `md`: Markdown with title, URL, chapter links, skippable blockquotes, and clickable timestamp links.
- `json`: structured object with `title`, `url`, `language`, `chapters`, `skippableRegions`, and timed `blocks` with `jumpUrl`.
- `srt`: SubRip subtitle cues (`HH:MM:SS,000 --> HH:MM:SS,000`).

```sh
$ yoinks transcript https://youtu.be/dQw4w9WgXcQ --format txt --stdout
$ yoinks transcript https://youtu.be/dQw4w9WgXcQ --format md --lang en --stdout
$ yoinks transcript https://youtu.be/dQw4w9WgXcQ --format json --stdout
$ yoinks transcript https://youtu.be/dQw4w9WgXcQ --format srt -o ~/Downloads --yes --json
```

### `ask`

`ask` hands the timed transcript to an assistant on `PATH` (`claude`, `codex`, or `gemini`), verifies every cited timestamp against real transcript blocks, drops invented timestamps, and refuses to show an answer when no receipt survives.

- `--mode qa` (default): answers `<question>` with a short gist and timestamped receipts.
- `--mode summary`: summarizes key points (`<question>` optional).
- `--mode chapters`: outlines topics in order (`<question>` optional).
- `--mode quotes`: extracts verbatim quotes (`<question>` optional).
- `--save <path>`: writes the answer and receipts as Markdown to `<path>` (requires `--yes`; preview with `--dry-run`).

```sh
$ yoinks ask https://youtu.be/dQw4w9WgXcQ "What is their setup?" --json
$ yoinks ask https://youtu.be/dQw4w9WgXcQ --mode summary --save notes.md --yes --json
$ yoinks ask https://youtu.be/dQw4w9WgXcQ --mode chapters --assistant auto --dry-run --json
$ yoinks ask https://youtu.be/dQw4w9WgXcQ --mode quotes --dry-run --json
```

### `recent`

Manages `~/.config/yoinks/history.json` (up to 50 rows).

```sh
$ yoinks recent add https://youtu.be/dQw4w9WgXcQ --title "Demo clip" --artifact mp4 --yes --json
$ yoinks recent list --limit 10 --json
$ yoinks recent search "Demo" --json
$ yoinks recent show https://youtu.be/dQw4w9WgXcQ --json
$ yoinks recent delete https://youtu.be/dQw4w9WgXcQ --yes --json
$ yoinks recent clear --yes --json
```

### `config`

Manages `~/.config/yoinks/config.json`.

```sh
$ yoinks config list --json
$ yoinks config get outDir --json
$ yoinks config set cookies chrome --yes --json
$ yoinks config reset --yes --json
```

### `doctor` and `update`

```sh
$ yoinks doctor --json
$ yoinks update --dry-run --json
$ yoinks update --yes --json
```

## Configuration (`config.json`)

Persistent defaults live in `~/.config/yoinks/config.json` (or `$YOINKS_CONFIG_DIR/config.json`).

| Key | Default | Valid values |
| --- | --- | --- |
| `outDir` | `~/Downloads` (or `$YOINKS_OUT_DIR`) | Non-empty directory path |
| `lang` | `"en"` | Language code or comma list, for example `en`, `nl`, `nl,en`, `auto` |
| `cookies` | `"auto"` | `auto`, `none`, `safari`, `chrome`, `firefox`, `brave`, `edge`, `chromium` |
| `assistant` | `"auto"` | `auto`, `claude`, `codex`, `gemini` |
| `whisperModel` | `"ggml-base.bin"` | Whisper GGML model filename or absolute path |
| `transcriptFormat` | `"txt"` | `txt`, `md`, `json`, `srt` |
| `theme` | `"auto"` | `auto`, `light`, `dark` |
| `timeoutMs` | `120000` | Integer from `5000` to `600000` |

## Environment Variables (`YOINKS_*`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `YOINKS_CONFIG_DIR` | `~/.config/yoinks` | Directory for `config.json`, `history.json`, and `asks.jsonl` |
| `YOINKS_DATA_DIR` | `~/.yoinks` | Directory for managed `yt-dlp` (`bin/`) and Whisper models (`models/`) |
| `YOINKS_OUT_DIR` | `~/Downloads` | Default output folder when `outDir` is not set in `config.json` |
| `YOINKS_WHISPER_MODEL` | unset | Path to a custom Whisper GGML model file |
| `YOINKS_ASSISTANT` | `"auto"` | Library fallback (`auto`, `claude`, `codex`, `gemini`) for `findAssistant()` without a preference; CLI and TUI use `--assistant` or `config.json` `assistant` |

## Interactive TUI

```sh
$ yoinks https://youtu.be/dQw4w9WgXcQ
$ yoinks
$ yoinks --theme light
$ yoinks --help
```

- Launches full-screen and restores terminal scrollback on exit.
- Bare `yoinks` checks the clipboard and pre-suggests a copied URL when present.
- Pick a format with arrow keys or mouse clicks.
- Start typing on the pick screen to ask a question instead of saving a file.
- Press `enter` on an answer to unfold timestamped receipts, move with arrow keys or `1`-`9`, and press `enter` to ask for more about that moment.
- Press `c` on an answer to copy Markdown, on an unfolded receipt to copy its timestamp jump URL (`?t=...`), or on the done screen to copy the saved file path.
- Press `^t` (or click the theme control) to cycle `auto`, `light`, and `dark`.

<img src="assets/download-options.png" alt="yoinks format picker" width="100%">

Local state files in `~/.config/yoinks` (all local and safe to delete):

- `config.json`: persistent CLI and TUI defaults.
- `history.json`: last 50 sources (`id`, `url`, `title`, `artifact` or `asked`, `at`, optional `filepath`). Holds no transcript or answer text.
- `asks.jsonl`: append-only log of questions and receipt gate counts. Never read back by `yoinks`.

## How it works

- Media extraction uses [yt-dlp](https://github.com/yt-dlp/yt-dlp). If `yt-dlp` is not on `PATH`, `yoinks` downloads the standalone binary to `~/.yoinks/bin`.
- Audio/video merging uses `ffmpeg` on `PATH`, with `ffmpeg-static` as a bundled fallback.
- Captions are fetched from the platform when available. Sources without captions fall back to local transcription via [whisper.cpp](https://github.com/ggerganov/whisper.cpp) (`brew install whisper-cpp`), downloading `ggml-base.bin` (~142 MB) to `~/.yoinks/models` unless present in `~/.cache/whisper` or set by `YOINKS_WHISPER_MODEL`.
- Q&A delegates to an installed CLI assistant (`claude`, `codex`, or `gemini`) with no bundled API keys.
- The TUI is built with [Ink](https://github.com/vadimdemedes/ink).

## Development

All build, test, and verification scripts use `npm` directly so local builds never hang on interactive Corepack prompts:

```sh
npm run typecheck
npm run build
npm test
npm run verify
npm run install:local
```

Releasing a tagged version (`v2.0.0`): bump `package.json`, push tag `v2.0.0`, and `.github/workflows/release.yml` verifies tag-to-version parity, runs `scripts/verify`, publishes `@fskroes/yoinkster` to GitHub Packages, and attaches the packed `.tgz` to a GitHub Release.

## Roadmap

- [ ] Batch download for full playlists and multi-video threads
- [ ] Standalone Homebrew tap or shell installer

## Fair use

`yoinks` is a personal archiving tool. Downloading content may violate platform terms of service. Only archive media you have the right to keep.

## License

[MIT](LICENSE) - original work Copyright (c) 2026 Pablo Stanley ([pablostanley/yoinks](https://github.com/pablostanley/yoinks)).
