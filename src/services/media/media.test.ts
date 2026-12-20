import assert from 'node:assert/strict'
import test from 'node:test'
import {
  choiceForPreset,
  cleanYtDlpError,
  commandOutput,
  commandWorks,
  cookieArgs,
  detectPlatform,
  extractAvailableLanguages,
  extractChapters,
  extractPlaylistEntries,
  resolveCaptionLangs,
  timestampUrl,
  type SpawnFn,
} from './index.js'

test('detectPlatform recognizes expanded platforms', () => {
  assert.equal(detectPlatform('https://www.loom.com/share/abc123').key, 'loom')
  assert.equal(detectPlatform('https://bsky.app/profile/alice/post/1').key, 'bluesky')
  assert.equal(detectPlatform('https://www.linkedin.com/posts/123').key, 'linkedin')
  assert.equal(detectPlatform('https://soundcloud.com/artist/track').key, 'soundcloud')
  assert.equal(detectPlatform('not a url').key, 'unknown')
})

test('timestampUrl builds platform-specific jump links', () => {
  assert.equal(timestampUrl('https://youtu.be/dQw4w9WgXcQ', 236), 'https://youtu.be/dQw4w9WgXcQ?t=236s')
  assert.equal(timestampUrl('https://www.youtube.com/watch?v=abc&list=1', 90), 'https://www.youtube.com/watch?v=abc&list=1&t=90s')
  assert.equal(timestampUrl('https://vimeo.com/123456', 45), 'https://vimeo.com/123456#t=45s')
  assert.equal(timestampUrl('https://www.twitch.tv/videos/123', 3665), 'https://www.twitch.tv/videos/123?t=1h1m5s')
  assert.equal(timestampUrl('https://www.loom.com/share/abc', 12), 'https://www.loom.com/share/abc?t=12')
  assert.equal(timestampUrl('https://example.com/video', 10), undefined)
  assert.equal(timestampUrl('https://youtu.be/abc', -5), undefined)
})

test('cookieArgs handles explicit browser, none, and auto', () => {
  assert.deepEqual(cookieArgs('https://youtu.be/abc', 'chrome'), ['--cookies-from-browser', 'chrome'])
  assert.deepEqual(cookieArgs('https://instagram.com/p/123', 'none'), [])
  assert.deepEqual(cookieArgs('https://youtu.be/abc', 'auto'), [])
})

test('extractChapters, extractAvailableLanguages, and extractPlaylistEntries normalize yt-dlp metadata', () => {
  const info = {
    title: 'Demo',
    _type: 'playlist',
    chapters: [
      {title: ' Intro ', start_time: 0, end_time: 42.8},
      {title: '', start_time: 42.8, end_time: 50},
    ],
    subtitles: {nl: [], en: [], live_chat: []},
    automatic_captions: {'en-orig': [], de: []},
    entries: [
      {id: 'v1', title: 'First', webpage_url: 'https://youtu.be/v1', duration: 120},
      {id: 'v2', url: 'https://youtu.be/v2'},
    ],
  }
  assert.deepEqual(extractChapters(info), [{title: 'Intro', startTime: 0, endTime: 42}])
  assert.deepEqual(extractAvailableLanguages(info), ['de', 'en', 'en-orig', 'nl'])
  assert.equal(extractPlaylistEntries(info).length, 2)
  assert.equal(extractPlaylistEntries(info)[0]!.url, 'https://youtu.be/v1')
})

test('choiceForPreset maps best, mp3, transcript, and heights', () => {
  assert.equal(choiceForPreset('mp3').kind, 'audio')
  assert.equal(choiceForPreset('transcript').kind, 'transcript')
  assert.equal(choiceForPreset('1080p').label, '1080p · mp4')
  assert.equal(choiceForPreset('best').label, 'best available · mp4')
})

test('resolveCaptionLangs expands auto and en defaults', () => {
  assert.equal(resolveCaptionLangs('en'), 'en,en-orig,en-US')
  assert.equal(resolveCaptionLangs('auto'), 'en,en-US,en-orig,en-GB')
  assert.equal(resolveCaptionLangs('nl,en'), 'nl,en')
})

test('cleanYtDlpError extracts the final ERROR line without extractor prefix', () => {
  const stderr = 'WARNING: something\nERROR: [youtube] dQw4: Sign in to confirm you are not a bot'
  assert.equal(cleanYtDlpError(stderr), 'dQw4: Sign in to confirm you are not a bot')
})

test('commandWorks and commandOutput resolve safely on synchronous EPERM and EACCES spawn errors', async () => {
  const throwingSpawn = (code: 'EPERM' | 'EACCES'): SpawnFn =>
    (() => {
      const error = new Error(`spawn ${code}`) as NodeJS.ErrnoException
      error.code = code
      throw error
    }) as unknown as SpawnFn

  assert.equal(await commandWorks('yt-dlp', ['--version'], throwingSpawn('EPERM')), false)
  assert.equal(await commandWorks('yt-dlp', ['--version'], throwingSpawn('EACCES')), false)
  assert.equal(await commandOutput('yt-dlp', ['--version'], 1000, throwingSpawn('EPERM')), undefined)
  assert.equal(await commandOutput('yt-dlp', ['--version'], 1000, throwingSpawn('EACCES')), undefined)
  assert.equal(await commandWorks('\0restricted', ['--version']), false)
  assert.equal(await commandOutput('\0restricted', ['--version'], 1000), undefined)
})
