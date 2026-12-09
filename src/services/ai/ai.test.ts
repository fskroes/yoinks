import assert from 'node:assert/strict'
import test from 'node:test'
import {buildPrompt, KNOWN, parseAnswer, receiptOverlap, renderAnswerMarkdown} from './index.js'

const blocks = [
  {start: 0, text: 'He uses a twenty dollar gooseneck mic for recording.'},
  {start: 236, text: 'Opus draws 100% of the weekly limit quickly.'},
]

test('receiptOverlap measures lexical overlap with the cited block', () => {
  assert.equal(receiptOverlap('gooseneck mic for recording', blocks[0]!.text), 1)
  assert.equal(receiptOverlap('completely unrelated banana', blocks[0]!.text), 0)
})

test('parseAnswer accepts bulleted receipts and attaches jumpUrl and overlap when url is given', () => {
  const raw = [
    'He uses a budget gooseneck mic.',
    '- [0:00] twenty dollar gooseneck mic',
    '* [9:99] fabricated citation',
  ].join('\n')
  const parsed = parseAnswer(raw, blocks, 'https://youtu.be/abc123')
  assert.equal(parsed.dropped, 1)
  assert.ok(parsed.answer)
  assert.equal(parsed.answer.receipts.length, 1)
  assert.equal(parsed.answer.receipts[0]!.jumpUrl, 'https://youtu.be/abc123?t=0s')
  assert.equal(parsed.answer.receipts[0]!.overlap, 1)
})

test('buildPrompt adapts task instructions for summary, chapters, and quotes modes', () => {
  const base = {url: 'https://youtu.be/abc', blocks, regions: [], question: 'go'}
  assert.match(buildPrompt({...base, mode: 'summary'}), /Summarize the main points/)
  assert.match(buildPrompt({...base, mode: 'chapters'}), /Outline the main topics/)
  assert.match(buildPrompt({...base, mode: 'quotes'}), /Extract the sharpest verbatim quotes/)
})

test('renderAnswerMarkdown includes clickable timestamp links and dropped notice', () => {
  const md = renderAnswerMarkdown({
    title: 'Mic Setup',
    url: 'https://youtu.be/abc',
    question: 'What mic?',
    answer: {
      gist: 'He uses a gooseneck mic.',
      receipts: [{at: 0, text: 'gooseneck mic', jumpUrl: 'https://youtu.be/abc?t=0s'}],
    },
    dropped: 1,
  })
  assert.match(md, /\[0:00\]\(https:\/\/youtu\.be\/abc\?t=0s\)/)
  assert.match(md, /1 unverified receipt\(s\) dropped/)
})

test('KNOWN includes gemini CLI parser', () => {
  const gemini = KNOWN.find(a => a.id === 'gemini')
  assert.ok(gemini)
  const turn = gemini.parse(JSON.stringify({response: 'Answer text', session_id: 'gem-1'}))
  assert.deepEqual(turn, {text: 'Answer text', conversation: 'gem-1'})
})
