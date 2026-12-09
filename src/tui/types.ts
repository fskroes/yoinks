import React from 'react'
import {Box, Text} from 'ink'
import type {Answer, DownloadChoice, DownloadProgress} from '../contracts/index.js'
import {formatBytes, formatEta, formatSpeed} from '../lib/format.js'

export const YOINK_BUTTON = 'yoink'
export const DONE_LABEL = '↵ yoink another'
export const TAGLINE = 'yoink any video. paste. yoink. done.'

const AUDIO_GLYPH = '♪ '
const TRANSCRIPT_GLYPH = '✎ '
const VIDEO_GLYPH = '▶ '

export const choiceLabel = (choice: DownloadChoice) =>
  `${choice.kind === 'audio' ? AUDIO_GLYPH : choice.kind === 'transcript' ? TRANSCRIPT_GLYPH : VIDEO_GLYPH}${choice.label}`

export type Outcome = {filepath?: string}

export type Phase =
  | {name: 'input'; warning?: string}
  | {name: 'probing'; status: string}
  | {name: 'picking'}
  | {
      name: 'downloading'
      choice: DownloadChoice
      progress?: DownloadProgress
      processing: boolean
      refreshing?: boolean
    }
  | {name: 'transcribing'; status: string; percent?: number}
  | {name: 'answering'; status: string}
  | {name: 'answered'; question: string; answer: Answer | undefined; dropped: number}
  | {name: 'done'; filepath: string}
  | {name: 'error'; message: string}

export const HINTS: Record<Phase['name'], Array<[string, string]>> = {
  input: [
    ['↵', 'yoink'],
    ['^c', 'quit'],
  ],
  probing: [
    ['esc', 'cancel'],
    ['^c', 'quit'],
  ],
  picking: [
    ['↑↓', 'choose'],
    ['↵', 'yoink'],
    ['esc', 'back'],
    ['^c', 'quit'],
  ],
  downloading: [
    ['esc', 'cancel'],
    ['^c', 'quit'],
  ],
  transcribing: [
    ['esc', 'cancel'],
    ['^c', 'quit'],
  ],
  answering: [
    ['esc', 'cancel'],
    ['^c', 'quit'],
  ],
  answered: [
    ['↵', 'sources'],
    ['c', 'copy'],
    ['esc', 'back'],
    ['^c', 'quit'],
  ],
  done: [
    ['c', 'copy path'],
    ['^c', 'quit'],
  ],
  error: [
    ['↵', 'try again'],
    ['^c', 'quit'],
  ],
}

export const Gap = ({lines = 1}: {lines?: number}) =>
  React.createElement(
    Box,
    {flexDirection: 'column', flexShrink: 0},
    Array.from({length: lines}, (_, i) => React.createElement(Text, {key: i}, ' ')),
  )

function partLabel(progress: DownloadProgress): string {
  return progress.totalParts > 1 ? `part ${progress.part + 1}/${progress.totalParts}  ` : ''
}

export function downloadMeta(progress: DownloadProgress): string {
  const speed = progress.speed ? formatSpeed(progress.speed) : ''
  const eta = progress.eta ? `${formatEta(progress.eta)} left` : ''
  return `${partLabel(progress)}${speed.padStart(10)}  ${eta.padEnd(12)}`
}

export function indeterminateMeta(progress: DownloadProgress): string {
  const bytes = formatBytes(progress.downloadedBytes)
  const speed = progress.speed ? formatSpeed(progress.speed) : ''
  return `${partLabel(progress)}${bytes.padStart(8)}  ${speed.padEnd(10)}`
}
