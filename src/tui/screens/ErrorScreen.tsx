import React from 'react'
import {Box, Text} from 'ink'
import {useTheme} from '../../theme.js'

type Props = {
  message: string
  columns: number
}

export function ErrorScreen({message, columns}: Props) {
  const theme = useTheme()
  return (
    <Box flexDirection="column" alignItems="center" width={Math.max(10, Math.min(columns - 6, 72))}>
      <Text bold color={theme.primary}>✗ {message}</Text>
    </Box>
  )
}
