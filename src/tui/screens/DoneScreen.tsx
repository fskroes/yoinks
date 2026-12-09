import React from 'react'
import os from 'node:os'
import {Box, Text} from 'ink'
import {shortenPath} from '../../lib/format.js'
import {useTheme} from '../../theme.js'
import {DONE_LABEL, Gap} from '../types.js'

type Props = {
  filepath: string
  copiedNotice?: string
}

export function DoneScreen({filepath, copiedNotice}: Props) {
  const theme = useTheme()
  return (
    <Box flexDirection="column" alignItems="center">
      <Text>
        <Text bold color={theme.primary}>✓ yoinked! </Text>
        <Text color={theme.primary}>find your file in:</Text>
      </Text>
      <Text color={theme.gray} dimColor={theme.dimSecondary}>{shortenPath(filepath, os.homedir(), 60)}</Text>
      {copiedNotice ? <Text color={theme.primary}>✓ {copiedNotice}</Text> : null}
      <Gap />
      <Box
        borderStyle="round"
        borderColor={theme.gray}
        borderDimColor={theme.dimSecondary}
        borderBackgroundColor={theme.background}
        paddingX={3}
      >
        <Text bold color={theme.primary}>{DONE_LABEL}</Text>
      </Box>
    </Box>
  )
}
