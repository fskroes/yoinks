import React from 'react'
import {Box, Text} from 'ink'
import Spinner from 'ink-spinner'
import {FramedInput} from '../../components/framed-input.js'
import {ProgressBar} from '../../components/progress-bar.js'
import type {Platform, VideoInfo} from '../../contracts/index.js'
import {truncate} from '../../lib/format.js'
import {useTheme} from '../../theme.js'
import {downloadMeta, Gap, indeterminateMeta, type Phase, YOINK_BUTTON} from '../types.js'

type Props = {
  phase: Extract<Phase, {name: 'probing' | 'downloading' | 'transcribing' | 'answering'}>
  url: string
  platform?: Platform
  info?: VideoInfo
  boxWidth: number
  contentWidth: number
}

export function ProgressScreen({phase, url, platform, info, boxWidth, contentWidth}: Props) {
  const theme = useTheme()

  if (phase.name === 'probing') {
    return (
      <Box flexDirection="column" alignItems="center">
        <FramedInput title={platform ? platform.label : 'Paste a link'} width={boxWidth} button={YOINK_BUTTON} buttonDim>
          <Text color={theme.gray} dimColor={theme.dimSecondary}>
            {url.length > boxWidth - 8 ? `${url.slice(0, boxWidth - 9)}…` : url}
          </Text>
        </FramedInput>
      </Box>
    )
  }

  if (phase.name === 'downloading') {
    return (
      <Box flexDirection="column" alignItems="center">
        <Text color={theme.gray} dimColor={theme.dimSecondary}>
          {info?.title ? `${truncate(info.title, 42)} · ` : ''}
          {phase.choice.label}
        </Text>
        <Gap />
        {phase.processing ? (
          <>
            <ProgressBar percent={1} />
            <Gap />
            <Text>
              <Text color={theme.primary}>
                <Spinner type="dots" />
              </Text>
              <Text color={theme.gray} dimColor={theme.dimSecondary}> processing…</Text>
            </Text>
          </>
        ) : phase.progress?.totalBytes ? (
          <>
            <ProgressBar percent={phase.progress.downloadedBytes / phase.progress.totalBytes} />
            <Gap />
            <Text color={theme.gray} dimColor={theme.dimSecondary}>{downloadMeta(phase.progress)}</Text>
          </>
        ) : phase.progress ? (
          <>
            <Text>
              <Text color={theme.primary}>
                <Spinner type="dots" />
              </Text>
              <Text color={theme.gray} dimColor={theme.dimSecondary}> downloading…</Text>
            </Text>
            <Gap />
            <Text color={theme.gray} dimColor={theme.dimSecondary}>{indeterminateMeta(phase.progress)}</Text>
          </>
        ) : (
          <>
            <ProgressBar percent={0} />
            <Gap />
            <Text>
              <Text color={theme.primary}>
                <Spinner type="dots" />
              </Text>
              <Text color={theme.gray} dimColor={theme.dimSecondary}>
                {phase.refreshing ? ' link expired — grabbing a fresh one…' : ' starting download…'}
              </Text>
            </Text>
          </>
        )}
      </Box>
    )
  }

  if (phase.name === 'transcribing') {
    return (
      <Box flexDirection="column" alignItems="center">
        <Text color={theme.gray} dimColor={theme.dimSecondary}>
          {info?.title ? `${truncate(info.title, 42)} · ` : ''}
          transcript · txt
        </Text>
        <Gap />
        {phase.percent === undefined ? (
          <>
            <ProgressBar percent={0} />
            <Gap />
            <Text>
              <Text color={theme.primary}>
                <Spinner type="dots" />
              </Text>
              <Text color={theme.gray} dimColor={theme.dimSecondary}> {phase.status}</Text>
            </Text>
          </>
        ) : (
          <>
            <ProgressBar percent={phase.percent} />
            <Gap />
            <Text color={theme.gray} dimColor={theme.dimSecondary}>transcribing with local whisper…</Text>
          </>
        )}
      </Box>
    )
  }

  return (
    <Box flexDirection="column" width={contentWidth}>
      <Box flexDirection="column" alignItems="center">
        <Text color={theme.gray} dimColor={theme.dimSecondary}>
          {info?.title ? `${truncate(info.title, 42)}` : ''}
        </Text>
        <Gap />
      </Box>
      <Box alignItems="center" flexDirection="column">
        <Text>
          <Text color={theme.primary}>
            <Spinner type="dots" />
          </Text>
          <Text color={theme.gray} dimColor={theme.dimSecondary}> {phase.status}</Text>
        </Text>
      </Box>
    </Box>
  )
}
