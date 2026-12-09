import React from 'react'
import {Box, Text} from 'ink'
import {FramedInput} from '../../components/framed-input.js'
import {TextInput} from '../../components/text-input.js'
import type {Answer} from '../../contracts/index.js'
import {truncate, wrapText} from '../../lib/format.js'
import {stamp} from '../../services/transcript/index.js'
import {useTheme} from '../../theme.js'
import {Gap} from '../types.js'

type Props = {
  contentWidth: number
  boxWidth: number
  question: string
  answer: Answer | undefined
  dropped: number
  revealed: boolean
  receiptCursor: number
  asking: boolean
  followUp: string
  copiedNotice?: string
  onFollowUpChange: (value: string) => void
  onAsk: (value: string) => void
}

export function AnswerScreen({
  contentWidth,
  boxWidth,
  question,
  answer,
  dropped,
  revealed,
  receiptCursor,
  asking,
  followUp,
  copiedNotice,
  onFollowUpChange,
  onAsk,
}: Props) {
  const theme = useTheme()
  const activeReceipt = revealed && answer ? answer.receipts[receiptCursor] : undefined

  return (
    <Box flexDirection="column" width={contentWidth}>
      <Text color={theme.gray} dimColor={theme.dimSecondary}>? {truncate(question, contentWidth - 2)}</Text>
      <Gap />
      {!answer ? (
        <Text color={theme.primary}>The source doesn’t answer that.</Text>
      ) : (
        <>
          {wrapText(answer.gist, contentWidth - 2).map((line, row) => (
            <Text key={row} color={theme.primary}>
              {'  '}
              {line}
            </Text>
          ))}
          <Gap />
          {revealed ? (
            <>
              {answer.receipts.map((receipt, index) => (
                <Box key={index} flexDirection="column" flexShrink={0}>
                  {wrapText(`[${stamp(receipt.at)}] ${receipt.text}`, contentWidth - 4).map((line, row) => (
                    <Text
                      key={row}
                      color={row === 0 ? theme.primary : theme.gray}
                      dimColor={row > 0 && theme.dimSecondary}
                    >
                      {row === 0 ? (
                        <Text color={theme.primary}>
                          {'  '}
                          {index === receiptCursor && !asking ? '❯ ' : '  '}
                        </Text>
                      ) : (
                        '    '
                      )}
                      {line}
                    </Text>
                  ))}
                </Box>
              ))}
              {activeReceipt?.jumpUrl ? (
                <Text color={theme.gray} dimColor={theme.dimSecondary}>
                  {'    '}↗ {truncate(activeReceipt.jumpUrl, contentWidth - 6)}
                </Text>
              ) : null}
            </>
          ) : (
            <Text color={theme.gray} dimColor={theme.dimSecondary}>
              {'    '}
              {answer.receipts.length === 1
                ? '1 place in the source backs this — ↵ shows it'
                : `${answer.receipts.length} places in the source back this — ↵ shows them`}
            </Text>
          )}
        </>
      )}
      {dropped > 0 && (
        <Text color={theme.gray} dimColor={theme.dimSecondary}>
          {'  '}
          {dropped === 1
            ? '1 line pointed at a time this source doesn’t have — dropped'
            : `${dropped} lines pointed at times this source doesn’t have — dropped`}
        </Text>
      )}
      {copiedNotice ? (
        <Text color={theme.primary}>{'  '}✓ {copiedNotice}</Text>
      ) : null}
      <Gap />
      {asking ? (
        <FramedInput title="ask a follow-up" width={boxWidth}>
          <TextInput
            value={followUp}
            onChange={onFollowUpChange}
            onSubmit={onAsk}
            placeholder="what about…?"
            width={boxWidth - 6}
          />
        </FramedInput>
      ) : (
        <Text color={theme.gray} dimColor={theme.dimSecondary}>
          {!answer
            ? '…or just start typing to ask something else'
            : revealed
              ? '↵ expands · c copies link · esc folds — or start typing to ask'
              : '↵ shows sources · c copies answer — or start typing to ask'}
        </Text>
      )}
    </Box>
  )
}
