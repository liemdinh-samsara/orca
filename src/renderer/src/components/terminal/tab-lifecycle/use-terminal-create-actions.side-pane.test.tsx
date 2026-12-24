// @vitest-environment happy-dom

import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useTerminalCreateActions } from './use-terminal-create-actions'
import type { TerminalColdActivationController } from '../workspace-mounting/terminal-cold-activation'

const mocks = vi.hoisted(() => ({
  state: {} as Record<string, unknown>,
  createBrowserTab: vi.fn(),
  openNewBrowserTabInActiveWorkspace: vi.fn()
}))

vi.mock('../../../store/index', () => ({ useAppStore: { getState: () => mocks.state } }))
vi.mock('@/lib/workspace/creation/surface-policy/client-creation-action-policy', () => ({
  getClientCreationActionPolicy: () => ({
    'managed-browser': { state: 'enabled', provider: 'local-client' }
  })
}))
vi.mock('../workbench/terminal-workspace-model', () => ({
  getActiveWorktreeRuntimeEnvironmentId: () => null
}))

const WORKTREE_ID = 'repo-1::/repo/worktree'

function renderActions() {
  return renderHook(() =>
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the hook reads only these controller fields.
    useTerminalCreateActions({
      activeWorktreeId: WORKTREE_ID,
      createBrowserTab: mocks.createBrowserTab,
      createTab: vi.fn(),
      openNewBrowserTabInActiveWorkspace: mocks.openNewBrowserTabInActiveWorkspace,
      openNewMarkdownInActiveWorkspace: vi.fn(),
      openNewTerminalTabInActiveWorkspace: vi.fn(),
      setActiveTabType: vi.fn()
    } as unknown as TerminalColdActivationController)
  ).result.current
}

describe('useTerminalCreateActions browser side pane', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.state = {
      activeGroupIdByWorktree: {},
      groupsByWorktree: {},
      browserDefaultUrl: 'about:blank'
    }
  })

  it('requests side-pane placement for a new browser tab when no pane group exists', () => {
    renderActions().handleNewBrowserTab()

    expect(mocks.createBrowserTab).toHaveBeenCalledExactlyOnceWith(
      WORKTREE_ID,
      'about:blank',
      expect.objectContaining({ placement: 'side-pane' })
    )
    expect(mocks.openNewBrowserTabInActiveWorkspace).not.toHaveBeenCalled()
  })
})
