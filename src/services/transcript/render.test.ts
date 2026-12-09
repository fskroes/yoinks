import assert from 'node:assert/strict'
import test from 'node:test'
import {parseCaptions, renderTranscriptFormat} from './index.js'

test('parseCaptions supports MM:SS.mmm short VTT timestamps', () => {
  const vtt = `WEBVTT

01:05.000 --> 01:10.000
Hello short timestamp
`
  const blocks = parseCaptions(vtt)
  assert.deepEqual(blocks, [{start: 65, text: 'Hello short timestamp'}])
})

test('renderTranscriptFormat outputs markdown, json, and srt cleanly', () => {
  const opts = {
    title: 'Setup Tour',
    url: 'https://youtu.be/dQw4w9WgXcQ',
    language: 'en',
    chapters: [{title: 'Intro', startTime: 0, endTime: 45}],
    blocks: [
      {start: 0, text: 'Welcome to the setup tour.'},
      {start: 45, text: 'Today sponsor is Acme Cloud.'},
    ],
    regions: [{start: 45, end: 90, kind: 'sponsor' as const, cues: ["today's sponsor"]}],
  }

  const md = renderTranscriptFormat(opts, 'md')
  assert.match(md, /# Setup Tour/)
  assert.match(md, /## Chapters/)
  assert.match(md, /https:\/\/youtu\.be\/dQw4w9WgXcQ\?t=0s/)
  assert.match(md, /Skippable \(sponsor/)

  const json = JSON.parse(renderTranscriptFormat(opts, 'json')) as {
    title: string
    blocks: Array<{start: number; jumpUrl: string}>
    chapters: Array<{title: string}>
  }
  assert.equal(json.title, 'Setup Tour')
  assert.equal(json.chapters.length, 1)
  assert.equal(json.blocks[0]!.jumpUrl, 'https://youtu.be/dQw4w9WgXcQ?t=0s')

  const srt = renderTranscriptFormat(opts, 'srt')
  assert.match(srt, /1\n00:00:00,000 --> 00:00:45,000\nWelcome to the setup tour\./)
  assert.match(srt, /2\n00:00:45,000 --> 00:01:30,000\nToday sponsor is Acme Cloud\./)
})
