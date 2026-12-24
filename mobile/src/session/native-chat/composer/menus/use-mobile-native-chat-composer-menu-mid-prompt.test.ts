import { createElement, useState } from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DiscoveredSkill } from '../../../../../../src/shared/skills/discovery/skills'
import type { NativeChatSkillDiscoverySnapshot } from '../../../../../../src/shared/native-chat/input/composer/native-chat-picker-items'
import type { ComposerMenuRow } from './MobileNativeChatComposerMenu'
import type { MobileComposerStructuredCatalog } from './mobile-native-chat-composer-menu'

vi.mock('./MobileNativeChatComposerMenu', () => ({
  isMentionBotRow: (row: ComposerMenuRow) =>
    row.kind === 'bot' ||
    row.kind === 'bot-back' ||
    row.kind === 'bot-chat' ||
    row.kind === 'bot-chats-state'
}))

vi.mock('../../../../storage/mirrored-storage-keys', () => ({
  readMirroredKeyOrStore: vi.fn().mockResolvedValue(null),
  persistMirrored: vi.fn().mockResolvedValue(undefined),
  subscribeMirroredKey: () => () => {}
}))

vi.mock('../../../../i18n/use-mobile-translation', () => ({
  useMobileTranslation: () => (_key: string, fallback?: string) => fallback ?? ''
}))

import { useMobileNativeChatComposerMenu } from './use-mobile-native-chat-composer-menu'

// Fork guard: the phone's `/` skill menu must open after other words, not only at message start.

function skill(name: string, description: string | null = null): DiscoveredSkill {
  return {
    id: name,
    name,
    description,
    providers: ['claude'],
    sourceKind: 'home',
    sourceLabel: '~/.claude/skills',
    rootPath: '/home/u/.claude/skills',
    directoryPath: `/home/u/.claude/skills/${name}`,
    skillFilePath: `/home/u/.claude/skills/${name}/SKILL.md`,
    installed: true,
    updatedAt: null
  }
}

const DISCOVERY: NativeChatSkillDiscoverySnapshot = {
  status: 'ready',
  skills: [skill('liem-upload-report', 'Publish a report'), skill('tidy-notes')]
}

const STRUCTURED: MobileComposerStructuredCatalog = {
  reported: [
    { name: 'liem-upload-report', kind: 'skill', description: 'Publish a report' },
    { name: 'tidy-notes', kind: 'skill' }
  ],
  conversationCommands: undefined
}

let renderer: ReactTestRenderer | undefined

afterEach(() => {
  if (renderer) {
    act(() => renderer?.unmount())
    renderer = undefined
  }
})

function mountComposer(structuredCatalog: MobileComposerStructuredCatalog | undefined) {
  const onNeedSkills = vi.fn()
  const onChangeText = vi.fn()
  let menu!: ReturnType<typeof useMobileNativeChatComposerMenu>
  let setVal!: (next: string) => void
  function Composer() {
    const [value, setValue] = useState('')
    setVal = setValue
    menu = useMobileNativeChatComposerMenu({
      value,
      onChangeText: (next) => {
        onChangeText(next)
        setValue(next)
      },
      agent: 'claude',
      structuredCatalog,
      filePaths: [],
      skillDiscovery: DISCOVERY,
      onNeedSkills,
      focusField: () => {}
    })
    return null
  }
  act(() => {
    renderer = create(createElement(Composer))
  })
  const type = (next: string) =>
    act(() => {
      setVal(next)
      menu.placeCaret(next.length)
    })
  const skillTokens = () => menu.rows.flatMap((row) => (row.kind === 'skill' ? [row.token] : []))
  return { menu: () => menu, type, skillTokens, onNeedSkills, onChangeText }
}

describe('phone skill menu after other words', () => {
  it.each([
    ['terminal-backed', undefined],
    ['structured', STRUCTURED]
  ] as const)('offers and inserts a skill mid-prompt (%s chat)', (_label, structured) => {
    const composer = mountComposer(structured)
    composer.type('fix this then /liem')

    expect(composer.onNeedSkills).toHaveBeenCalled()
    expect(composer.skillTokens()).toEqual(['/liem-upload-report'])

    const row = composer.menu().rows.find((item) => item.kind === 'skill')!
    act(() => composer.menu().pick(row))
    expect(composer.onChangeText).toHaveBeenLastCalledWith('fix this then /liem-upload-report ')
  })

  it('opens on a bare slash after a newline or a word', () => {
    const composer = mountComposer(undefined)
    composer.type('line one\n/tid')
    expect(composer.skillTokens()).toEqual(['/tidy-notes'])
    composer.type('hi /')
    expect(composer.skillTokens()).toEqual(['/liem-upload-report', '/tidy-notes'])
  })

  it('keeps file paths, URLs and fractions from opening the menu or scanning skills', () => {
    const composer = mountComposer(undefined)
    for (const prose of [
      'open src/main',
      'see https://a.dev/x',
      'about 3/4 done',
      'run /usr/bin',
      'and/or'
    ]) {
      composer.type(prose)
      expect(composer.menu().rows).toEqual([])
    }
    expect(composer.onNeedSkills).not.toHaveBeenCalled()
  })

  it('closes a mid-prompt slash token once a space is typed', () => {
    const composer = mountComposer(undefined)
    composer.type('fix this then /liem')
    expect(composer.skillTokens()).toEqual(['/liem-upload-report'])
    composer.type('fix this then /liem-x ')
    expect(composer.menu().rows).toEqual([])
  })
})
