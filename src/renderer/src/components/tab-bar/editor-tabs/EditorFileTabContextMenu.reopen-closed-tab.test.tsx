// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ContextMenu, ContextMenuTrigger } from '@/components/ui/context-menu'
import { EditorFileTabContextMenu } from './EditorFileTabContextMenu'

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

vi.mock('../pane-actions/TabWorkspaceLayoutMenuSection', () => ({
  TabWorkspaceLayoutMenuSection: () => null
}))

function renderMenu() {
  return render(
    <ContextMenu open>
      <ContextMenuTrigger>foo.md</ContextMenuTrigger>
      <EditorFileTabContextMenu
        file={{
          id: 'file-1',
          tabId: 'tab-1',
          filePath: '/repo/foo.md',
          relativePath: 'foo.md',
          worktreeId: 'wt-1',
          language: 'markdown',
          isDirty: false,
          mode: 'edit'
        }}
        unifiedTabId="tab-1"
        groupId="group-1"
        isPinned={false}
        isRenaming={false}
        hasTabsToRight={false}
        hasTabsToLeft={false}
        tabCount={1}
        canRename
        canShowMarkdownPreview
        resolvedLanguage="markdown"
        repoConnectionId={null}
        skipMenuFocusRestoreRef={{ current: false }}
        onActivate={vi.fn()}
        onOpenRenameInput={vi.fn()}
        onTogglePin={vi.fn()}
        onClose={vi.fn()}
        onCloseOthers={vi.fn()}
        onCloseAll={vi.fn()}
        onCloseToRight={vi.fn()}
        onCloseToLeft={vi.fn()}
        onOpenMarkdownPreview={vi.fn()}
      />
    </ContextMenu>
  )
}

afterEach(() => {
  cleanup()
})

describe('EditorFileTabContextMenu Reopen Closed Tab', () => {
  it('places Reopen Closed Tab for the file worktree between the close and markdown groups', () => {
    renderMenu()

    const reopen = document.body.querySelectorAll('[data-testid="reopen"]')
    expect(reopen).toHaveLength(1)
    expect(reopen[0].getAttribute('data-worktree')).toBe('wt-1')
    expect(reopen[0].getAttribute('data-menu-kind')).toBe('context')

    // Why: Close split pane renders nothing when the pane is not split.
    const before = reopen[0].previousElementSibling
    expect(before?.getAttribute('role')).toBe('separator')
    expect(before?.previousElementSibling?.textContent).toContain('Close All Editor Tabs')
    const after = reopen[0].nextElementSibling
    expect(after?.getAttribute('role')).toBe('separator')
    expect(after?.nextElementSibling?.textContent).toContain('Open Markdown Preview')
  })
})
