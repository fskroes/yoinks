import React from 'react'
import {Box, Text} from 'ink'
import SelectInput, {type IndicatorProps, type ItemProps} from 'ink-select-input'
import {FramedInput} from '../../components/framed-input.js'
import {Panel} from '../../components/panel.js'
import {TextInput} from '../../components/text-input.js'
import type {Chapter, DownloadChoice, Platform, VideoInfo} from '../../contracts/index.js'
import {formatDuration, wrapText} from '../../lib/format.js'
import {useTheme} from '../../theme.js'
import {choiceLabel, Gap} from '../types.js'

function ChoiceIndicator({isSelected}: IndicatorProps) {
  const theme = useTheme()
  return (
    <Box marginRight={1}>
      <Text color={theme.primary}>{isSelected ? '❯' : ' '}</Text>
    </Box>
  )
}

function ChoiceItem({isSelected, label, rule}: ItemProps & {rule?: boolean}) {
  const theme = useTheme()
  const item = (
    <Text color={theme.primary} bold={isSelected}>
      {label}
    </Text>
  )
  if (!rule) return item
  return (
    <Box flexDirection="column">
      {item}
      <Text color={theme.gray} dimColor={theme.dimSecondary}>{'┈'.repeat(28)}</Text>
    </Box>
  )
}

type Props = {
  contentWidth: number
  boxWidth: number
  platform: Platform
  info?: VideoInfo
  chapters: Chapter[]
  availableLanguages: string[]
  choices: DownloadChoice[]
  asking: boolean
  question: string
  onQuestionChange: (value: string) => void
  onPick: (item: {value: number}) => void
  onHighlight: (index: number) => void
  onAsk: (question: string) => void
}

export function PickScreen({
  contentWidth,
  boxWidth,
  platform,
  info,
  chapters,
  availableLanguages,
  choices,
  asking,
  question,
  onQuestionChange,
  onPick,
  onHighlight,
  onAsk,
}: Props) {
  const theme = useTheme()
  return (
    <Box flexDirection="column" alignItems="center">
      <Box width={contentWidth}>
        <Box flexDirection="column" flexGrow={1} flexBasis={0} paddingTop={1} paddingRight={3}>
          {wrapText(info?.title ?? '', Math.max(10, contentWidth - 41)).map((line, index) => (
            <Text key={index} bold color={theme.primary}>
              {line}
            </Text>
          ))}
          <Gap />
          <Text color={theme.gray} dimColor={theme.dimSecondary}>
            ▸ {platform.label}
            {info?.duration ? ` · ${formatDuration(info.duration)}` : ''}
            {info?.uploader ? ` · ${info.uploader}` : ''}
          </Text>
          {chapters.length > 0 || availableLanguages.length > 0 ? (
            <Text color={theme.gray} dimColor={theme.dimSecondary}>
              {[
                chapters.length > 0 ? `${chapters.length} chapters` : '',
                availableLanguages.length > 0
                  ? `captions: ${availableLanguages.slice(0, 4).join(', ')}${availableLanguages.length > 4 ? '…' : ''}`
                  : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          ) : null}
        </Box>
        <Panel title="Save as" width={38}>
          <SelectInput
            indicatorComponent={ChoiceIndicator}
            itemComponent={ChoiceItem}
            items={choices.map((choice, index) => ({
              key: String(index),
              label: choiceLabel(choice),
              value: index,
              rule: choice.kind === 'video' && choices[index + 1]?.kind !== 'video',
            }))}
            onSelect={onPick}
            onHighlight={item => onHighlight(item.value)}
            isFocused={!asking}
          />
        </Panel>
      </Box>
      <Gap />
      {asking ? (
        <FramedInput title="ask about it" width={boxWidth}>
          <TextInput
            value={question}
            onChange={onQuestionChange}
            onSubmit={onAsk}
            placeholder="what does he say about…?"
            width={boxWidth - 6}
          />
        </FramedInput>
      ) : (
        <Text color={theme.gray} dimColor={theme.dimSecondary}>
          …or just start typing to ask about it
        </Text>
      )}
    </Box>
  )
}
