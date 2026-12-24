import { isValidElement } from 'react'
import { describe, expect, it } from 'vitest'
import { renderTabBarItems } from './tab-bar-item-surface'
import type { TabBarItem } from './tab-bar-item-model'
import type { TabBarItemActions } from './use-tab-bar-item-actions'

const item: TabBarItem = {
  type: 'terminal',
  id: 'terminal-1',
  unifiedTabId: 'unified-1',
  isPinned: false,
  data: {
    id: 'terminal-1',
    ptyId: null,
    worktreeId: 'wt-1',
    title: 'Terminal',
    customTitle: null,
    color: null,
    sortOrder: 0,
    createdAt: 0
  }
}

function rowProps(orientation: 'horizontal' | 'vertical' | undefined): Record<string, unknown> {
  const rows = renderTabBarItems({
    items: [item],
    segments: [{ kind: 'tabs', start: 0, end: 1 }],
    props: {
      worktreeId: 'wt-1',
      activeTabId: 'terminal-1',
      activeTabType: 'terminal',
      expandedPaneByTabId: {},
      ...(orientation ? { orientation } : {})
    },
    runtime: {
      resolvedGroupId: 'group-1',
      generatedTabTitlesEnabled: false,
      unifiedTabByVisibleId: new Map(),
      tabAgentTypesByTabId: {},
      nativeChatTabWideFallbackUnsafeTabsById: {},
      nativeChatTranscriptIsLocalReadable: false,
      managedBrowserCreationEnabled: false,
      statusByRelativePath: new Map()
    },
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: rows only capture actions; nothing here calls them.
    actions: {} as TabBarItemActions,
    dropIndicatorByVisibleId: new Map(),
    activeClientHostedBrowserRowId: null
  })
  const row = rows[0]
  if (!isValidElement<Record<string, unknown>>(row)) {
    throw new Error('Expected a tab row element')
  }
  return row.props
}

describe('renderTabBarItems strip orientation', () => {
  it('marks rows of a vertical list so drags insert by y', () => {
    expect(rowProps('vertical')).toHaveProperty('stripOrientation', 'vertical')
  })

  it.each([undefined, 'horizontal'] as const)('leaves %s strip rows unmarked', (orientation) => {
    expect(rowProps(orientation)).not.toHaveProperty('stripOrientation')
  })
})
