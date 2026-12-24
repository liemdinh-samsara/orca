// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ContextMenu, ContextMenuTrigger } from '@/components/ui/context-menu'
import { SortableTabContextMenu } from './SortableTabContextMenu'

// Why: the reopen item reads the real store; ReopenClosedTabMenuItem.test.tsx covers it.
vi.mock('../ReopenClosedTabMenuItem', () => ({
  ReopenClosedTabMenuItem: ({
    worktreeId,
    menuKind
  }: {
    worktreeId: string
    menuKind?: string
  }) => <span data-testid="reopen" data-worktree={worktreeId} data-menu-kind={menuKind} />
}))

vi.mock('../pane-actions/TerminalTabSplitMenuSection', () => ({
  TerminalTabSplitMenuSection: () => null
}))

vi.mock('../session-actions/TabSessionSurfaceSwitchMenuItems', () => ({
  TabSessionSurfaceSwitchMenuItems: () => null
}))

vi.mock('./use-allow-auto-close', () => ({ useAllowAutoClose: () => undefined }))

const noop = (): void => {}

function renderMenu() {
  return render(
    <ContextMenu open>
      <ContextMenuTrigger>Tab</ContextMenuTrigger>
      <SortableTabContextMenu
        open
        tab={{ id: 'tab-1', worktreeId: 'wt-1', color: null }}
        unifiedTabId="tab-1"
        groupId="group-1"
        isActive
        tabCount={2}
        hasTabsToRight
        hasTabsToLeft={false}
        isPinned={false}
        onActivate={noop}
        onClose={noop}
        onCloseOthers={noop}
        onCloseToRight={noop}
        onCloseToLeft={noop}
        onRenameOpen={noop}
        onSetTabColor={noop}
        onTogglePin={noop}
      />
    </ContextMenu>
  )
}

afterEach(() => {
  cleanup()
})

describe('SortableTabContextMenu', () => {
  it('includes Reopen Closed Tab for the terminal worktree', () => {
    renderMenu()

    const reopen = document.body.querySelectorAll('[data-testid="reopen"]')
    expect(reopen).toHaveLength(1)
    expect(reopen[0].getAttribute('data-worktree')).toBe('wt-1')
    expect(reopen[0].getAttribute('data-menu-kind')).toBe('context')
  })

  it('separates Reopen Closed Tab from the close and title groups', () => {
    renderMenu()

    const reopen = document.body.querySelector('[data-testid="reopen"]')
    expect(reopen?.previousElementSibling?.getAttribute('role')).toBe('separator')
    expect(reopen?.nextElementSibling?.getAttribute('role')).toBe('separator')
    expect(reopen?.previousElementSibling?.previousElementSibling?.textContent).toContain(
      'Close Others'
    )
  })
})
