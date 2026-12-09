import React from 'react'
import {Box, Text} from 'ink'
import {FramedInput} from '../../components/framed-input.js'
import {Recent} from '../../components/recent.js'
import {TextInput} from '../../components/text-input.js'
import type {RecentRow} from '../../contracts/index.js'
import {isProbablyUrl} from '../../services/media/index.js'
import {useTheme} from '../../theme.js'
import {Gap, YOINK_BUTTON} from '../types.js'

type Props = {
  boxWidth: number
  recentWidth: number
  urlInput: string
  onUrlInputChange: (value: string) => void
  onSubmit: (value: string) => void
  warning?: string
  clipboardUrl?: string
  clipboardOffered: boolean
  clipboardAccepted: boolean
  recentRows: RecentRow[]
  recentCursor: number
  statusLine?: string
}

export function HomeScreen({
  boxWidth,
  recentWidth,
  urlInput,
  onUrlInputChange,
  onSubmit,
  warning,
  clipboardUrl,
  clipboardOffered,
  clipboardAccepted,
  recentRows,
  recentCursor,
  statusLine,
}: Props) {
  const theme = useTheme()
  return (
    <Box flexDirection="column" alignItems="center">
      <FramedInput title="Paste a link" width={boxWidth} button={YOINK_BUTTON}>
        <TextInput
          value={urlInput}
          onChange={onUrlInputChange}
          onSubmit={onSubmit}
          placeholder="https://youtube.com/watch?v=…"
          width={boxWidth - 6}
          submitOnPaste={isProbablyUrl}
          onTab={() => {
            if (clipboardOffered && clipboardUrl) onUrlInputChange(clipboardUrl)
          }}
        />
      </FramedInput>
      {warning ? (
        <Text color={theme.gray} dimColor={theme.dimSecondary}>✗ {warning}</Text>
      ) : clipboardOffered ? (
        <Text color={theme.gray} dimColor={theme.dimSecondary}>link in your clipboard — ⇥ to paste it</Text>
      ) : clipboardAccepted ? (
        <Text color={theme.gray} dimColor={theme.dimSecondary}>from your clipboard — ↵ to yoink it</Text>
      ) : statusLine ? (
        <Text color={theme.gray} dimColor={theme.dimSecondary}>{statusLine}</Text>
      ) : null}
      {recentRows.length > 0 ? (
        <>
          <Gap />
          <Recent rows={recentRows} selected={recentCursor} width={recentWidth} />
        </>
      ) : null}
    </Box>
  )
}
