import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Repo } from '../../shared/repository/repo-types'
import type * as RemovalOwnership from './worktrees/removal/worktree-removal-ownership'
import type * as WorktreeListing from '../git/worktrees/catalog/worktree-listing'
import type { WorktreeIpcContext } from './worktrees/worktree-ipc-context'

const mocks = vi.hoisted(() => ({
  listWorktreesStrict: vi.fn(),
  purgeMetadata: vi.fn(async () => {}),
  notifyWorktreesChanged: vi.fn(),
  killAllProcessesForWorktree: vi.fn(async () => {})
}))

vi.mock('../git/worktrees/catalog/worktree-listing', async (importOriginal) => ({
  ...(await importOriginal<typeof WorktreeListing>()),
  listWorktreesStrict: mocks.listWorktreesStrict
}))
vi.mock('./worktrees/removal/worktree-removal-ownership', async (importOriginal) => ({
  ...(await importOriginal<typeof RemovalOwnership>()),
  removeWorktreeMetadataAndTransientState: mocks.purgeMetadata
}))
vi.mock('./worktrees/worktree-change-notifications', () => ({
  notifyWorktreesChanged: mocks.notifyWorktreesChanged
}))
vi.mock('../runtime/workspaces/removal/lazy-worktree-teardown', () => ({
  killAllProcessesForWorktree: mocks.killAllProcessesForWorktree
}))
vi.mock('../workspaces/removal/folder-workspace-archive-hook', () => ({
  gateFolderWorkspaceRemovalOnArchiveHook: vi.fn(async () => undefined),
  removeFolderWorkspaceRunnerFiles: vi.fn()
}))
vi.mock('./pty/provider/registry', () => ({ getLocalPtyProvider: vi.fn(() => ({})) }))

import { executeWorktreeRemoval } from './worktrees/removal/execute-worktree-removal'

describe('in-place workspace removal', () => {
  beforeEach(() => {
    for (const mock of Object.values(mocks)) {
      mock.mockClear()
    }
  })

  it('forgets an in-place workspace on a git project without touching its shared checkout', async () => {
    const worktreeId = 'repo-git::/workspace/monolith::workspace:child-1'
    const repo: Repo = {
      id: 'repo-git',
      path: '/workspace/monolith',
      displayName: 'monolith',
      badgeColor: '#000',
      addedAt: 0,
      kind: 'git',
      inPlaceWorkspaces: true
    }
    const mainWindow = { webContents: { send: vi.fn() } }
    const finish = vi.fn(async () => {})
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: folder removal reads only these context members.
    const context = {
      mainWindow,
      store: { getWorktreeMeta: () => undefined, getWorktreeMetaForHost: () => undefined },
      runtime: { acquireFileWatcherRemoval: async () => ({ finish }) }
    } as unknown as WorktreeIpcContext

    await executeWorktreeRemoval(
      context,
      { worktreeId, force: true },
      repo,
      'repo-git',
      '/workspace/monolith',
      'local'
    )

    expect(mocks.listWorktreesStrict).not.toHaveBeenCalled()
    expect(mocks.purgeMetadata).toHaveBeenCalledWith(
      expect.objectContaining({ entryPoint: 'folder-removal' }),
      worktreeId,
      'local',
      undefined
    )
    expect(mocks.notifyWorktreesChanged).toHaveBeenCalledWith(mainWindow, 'repo-git')
    expect(finish).toHaveBeenCalledWith(false)
  })
})
