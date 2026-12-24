import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppState } from '@/store/types'
import { FLOATING_TERMINAL_WORKTREE_ID } from '../../../../../../shared/workspace/identity/floating-workspace-id'
import { openNewTerminalTabInWorkspace } from './terminal-active-workspace-creation'

const focusTerminalTabSurfaceMock = vi.hoisted(() => vi.fn())

vi.mock('@/components/terminal-pane/input/focus/focus-terminal-tab-surface', () => ({
  focusTerminalTabSurface: focusTerminalTabSurfaceMock
}))
vi.mock('@/lib/workspace/ownership/worktree-runtime-owner', () => ({
  runtimeEnvironmentIdOrLocalUnlessTwin: () => null
}))
vi.mock('@/lib/workspace/ownership/worktree-operation-route', () => ({
  resolveWorktreeOperationRouteResult: () => ({ kind: 'unresolved' })
}))
vi.mock('@/app-shell/platform/web-client-location', () => ({ isWebClientLocation: () => false }))
vi.mock('../../../slices/editor/tabs/workspace-editor-files', () => ({
  workspaceEditorFiles: () => []
}))

function floatingStore() {
  const tabs: { id: string }[] = []
  const createTab = vi.fn<AppState['createTab']>((worktreeId) => {
    const tab = { id: `floating-tab-${tabs.length + 1}`, worktreeId }
    tabs.push(tab)
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the creation path reads only the new tab's id.
    return tab as ReturnType<AppState['createTab']>
  })
  const state = {
    createTab,
    setActiveTab: vi.fn(),
    setActiveTabType: vi.fn(),
    setTabBarOrder: vi.fn(),
    openFiles: [],
    unifiedTabsByWorktree: {},
    browserTabsByWorktree: {},
    tabBarOrderByWorktree: {},
    tabsByWorktree: { [FLOATING_TERMINAL_WORKTREE_ID]: tabs }
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a floating terminal create reads only the fields above.
  const get = (): AppState => state as unknown as AppState
  return { get, createTab }
}

describe('openNewTerminalTabInWorkspace startup folder', () => {
  beforeEach(() => focusTerminalTabSurfaceMock.mockClear())

  it('starts a floating terminal in a requested folder', async () => {
    const { get, createTab } = floatingStore()

    await openNewTerminalTabInWorkspace(get, FLOATING_TERMINAL_WORKTREE_ID, 'floating-group', {
      startupCwd: '/Users/me/co/mono'
    })

    expect(createTab).toHaveBeenCalledWith(
      FLOATING_TERMINAL_WORKTREE_ID,
      'floating-group',
      undefined,
      {
        startupCwd: '/Users/me/co/mono'
      }
    )
    expect(focusTerminalTabSurfaceMock).toHaveBeenCalledWith('floating-tab-1')
  })

  it("keeps the workspace's own folder when none is requested", async () => {
    const { get, createTab } = floatingStore()

    await openNewTerminalTabInWorkspace(get, FLOATING_TERMINAL_WORKTREE_ID, 'floating-group')

    expect(createTab).toHaveBeenCalledWith(
      FLOATING_TERMINAL_WORKTREE_ID,
      'floating-group',
      undefined,
      undefined
    )
  })
})
