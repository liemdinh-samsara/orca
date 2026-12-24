// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ContextMenu, ContextMenuTrigger } from '@/components/ui/context-menu'
import type { BrowserWorkspace } from '../../../../shared/browser/workspaces/browser-workspace-types'
import { BrowserTabContextMenu } from './browser-tabs/BrowserTabContextMenu'

// Why: ReopenClosedTabMenuItem.test.tsx covers the item itself; this only checks its placement.
vi.mock('./ReopenClosedTabMenuItem', () => ({
  ReopenClosedTabMenuItem: ({
    worktreeId,
    menuKind
  }: {
    worktreeId: string
    menuKind?: string
  }) => <span data-testid="reopen" data-worktree={worktreeId} data-menu-kind={menuKind} />
}))

vi.mock('./pane-actions/tab-move-to-pane-column', () => ({
  canMoveTabToNewPaneColumn: () => true,
  moveTabToNewPaneColumn: vi.fn()
}))

vi.mock('./pane-actions/tab-window-menu-model', () => ({
  useTabWindowMenuModel: () => null
}))

function makeBrowserTab(worktreeId: string): BrowserWorkspace {
  return {
    id: 'browser-1',
    worktreeId,
    url: 'https://example.com/',
    title: 'Example',
    faviconUrl: null,
    loadError: null,
    loading: false,
    canGoBack: false,
    canGoForward: false,
    createdAt: 0,
    activePageId: 'page-1',
    pageIds: ['page-1']
  }
}

afterEach(() => {
  cleanup()
})

describe('BrowserTab Reopen Closed Tab', () => {
  it('ends the context menu with Reopen Closed Tab for the browser worktree', () => {
    render(
      <ContextMenu open>
        <ContextMenuTrigger>Example</ContextMenuTrigger>
        <BrowserTabContextMenu
          tab={makeBrowserTab('browser-wt')}
          unifiedTabId="browser-1"
          groupId="group-1"
          isPinned={false}
          tabCount={1}
          showAudioControl={false}
          audioMuted={false}
          toggleAudioMutedLabel="Mute"
          onToggleAudioMuted={vi.fn()}
          onTogglePin={vi.fn()}
          onClose={vi.fn()}
          onCloseOthers={vi.fn()}
          onOpenExternally={vi.fn()}
        />
      </ContextMenu>
    )

    const menu = document.body.querySelector('[role="menu"]')
    const last = menu?.lastElementChild
    expect(last?.getAttribute('data-testid')).toBe('reopen')
    expect(last?.getAttribute('data-worktree')).toBe('browser-wt')
    expect(last?.getAttribute('data-menu-kind')).toBe('context')
    expect(last?.previousElementSibling?.getAttribute('role')).toBe('separator')
  })
})
