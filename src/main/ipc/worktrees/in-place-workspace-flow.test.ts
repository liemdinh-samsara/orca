import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Repo } from '../../../shared/repository/repo-types'
import type * as WorktreeAdd from '../../git/worktrees/creation/worktree-add'
import type * as WorktreeRemoval from '../../git/worktrees/removal/worktree-removal'
import type * as WorktreeListing from '../../git/worktrees/catalog/worktree-listing'
import type * as WorktreeScanCache from '../../git/worktrees/catalog/worktree-scan-cache'
import type * as GitExecFile from '../../git/command-runner/git-exec-file'
import type * as DefaultBaseRef from '../../git/refs/resolution/repo-default-base-ref'
import type * as GitUsername from '../../git/repositories/git-username'
import {
  handlers,
  mainWindow,
  makeWorktreeMeta,
  setupWorktreeHandlers,
  store
} from './in-place-workspace-flow.test-fixture'
import * as nestedRemoval from './removal/nested-worktree-removal'
import { hostWorktreeTarget } from '../../../shared/worktree/host-qualified-identity'

const { addWorktreeMock, listWorktreesMock, removeWorktreeMock, gitExecFileAsyncMock } = vi.hoisted(
  () => ({
    addWorktreeMock: vi.fn(),
    listWorktreesMock: vi.fn(),
    removeWorktreeMock: vi.fn(),
    gitExecFileAsyncMock: vi.fn(async () => ({ stdout: '', stderr: '' }))
  })
)

// The repo path is fictional, so every Git read answers empty instead of spawning.
vi.mock('../../git/command-runner/git-exec-file', async (importOriginal) => ({
  ...(await importOriginal<typeof GitExecFile>()),
  gitExecFileAsync: gitExecFileAsyncMock
}))
vi.mock('../../git/refs/resolution/repo-default-base-ref', async (importOriginal) => ({
  ...(await importOriginal<typeof DefaultBaseRef>()),
  readDefaultBaseRefWithLocalGit: async () => 'origin/main'
}))
vi.mock('../../git/repositories/git-username', async (importOriginal) => ({
  ...(await importOriginal<typeof GitUsername>()),
  resolveLocalGitUsername: async () => ''
}))

vi.mock('../../git/worktrees/creation/worktree-add', async (importOriginal) => ({
  ...(await importOriginal<typeof WorktreeAdd>()),
  addWorktree: addWorktreeMock
}))
vi.mock('../../git/worktrees/removal/worktree-removal', async (importOriginal) => ({
  ...(await importOriginal<typeof WorktreeRemoval>()),
  removeWorktree: removeWorktreeMock
}))
// One listing spy across the cached and strict readers, as git sees one worktree list.
vi.mock('../../git/worktrees/catalog/worktree-listing', async (importOriginal) => ({
  ...(await importOriginal<typeof WorktreeListing>()),
  listWorktreesStrict: listWorktreesMock,
  listWorktreesUnshared: listWorktreesMock
}))
vi.mock('../../git/worktrees/catalog/worktree-scan-cache', async (importOriginal) => ({
  ...(await importOriginal<typeof WorktreeScanCache>()),
  listWorktrees: listWorktreesMock,
  listWorktreeGraph: listWorktreesMock,
  listVisibleWorktreeGraphSharedStrict: listWorktreesMock,
  listWorktreesSharedStrict: listWorktreesMock,
  listWorktreesSharedStrictAllowingTrueEmpty: listWorktreesMock,
  listWorktreeGraphSharedStrict: listWorktreesMock
}))

const repo: Repo = {
  id: 'repo-git',
  path: '/workspace/mono',
  displayName: 'mono',
  badgeColor: 'blue',
  addedAt: 0,
  kind: 'git'
}
const instanceId = `${repo.id}::${repo.path}::workspace:11111111-2222-3333-4444-555555555555`

beforeEach(() => {
  setupWorktreeHandlers()
  store.getRepo.mockReturnValue(repo)
  store.getRepos.mockReturnValue([repo])
})

describe('in-place git workspace creation', () => {
  it('registers an instance at the project checkout without git worktree add', async () => {
    store.getRepo.mockReturnValue({ ...repo, inPlaceWorkspaces: true })
    store.setWorktreeMeta.mockImplementation((_id, updates) => makeWorktreeMeta(updates))

    const result = await handlers['worktrees:create'](null, { repoId: repo.id, name: 'api' })

    expect(addWorktreeMock).not.toHaveBeenCalled()
    expect(result).toMatchObject({
      worktree: {
        id: expect.stringMatching(/^repo-git::\/workspace\/mono::workspace:[0-9a-f-]{36}$/),
        repoId: repo.id,
        path: repo.path,
        displayName: 'api'
      }
    })
    expect(store.setWorktreeMeta).toHaveBeenCalledWith(
      expect.objectContaining({ id: expect.stringContaining('::workspace:') }),
      expect.objectContaining({ displayName: 'api' })
    )
    expect(mainWindow.webContents.send).toHaveBeenCalledWith('worktrees:changed', {
      repoId: repo.id
    })
  })

  it('still adds a git worktree when in-place workspaces are explicitly disabled', async () => {
    store.getRepo.mockReturnValue({ ...repo, inPlaceWorkspaces: false })
    listWorktreesMock.mockResolvedValue([
      { path: '/workspace/api', head: 'abc', branch: 'api', isBare: false, isMainWorktree: false }
    ])
    await handlers['worktrees:create'](null, { repoId: repo.id, name: 'api' })
    expect(addWorktreeMock).toHaveBeenCalledOnce()
    expect(addWorktreeMock.mock.calls[0]?.[0]).toBe(repo.path)
  })
})

describe('in-place git workspace removal', () => {
  it.each([false, undefined])(
    'forgets the instance after the setting becomes %s',
    async (inPlaceWorkspaces) => {
      store.getRepo.mockReturnValue({ ...repo, inPlaceWorkspaces })
      await handlers['worktrees:remove'](null, { worktreeId: instanceId, force: true })
      expect(listWorktreesMock).not.toHaveBeenCalled()
      expect(removeWorktreeMock).not.toHaveBeenCalled()
      expect(store.removeWorktreeMeta).toHaveBeenCalledWith(
        hostWorktreeTarget({ id: instanceId, hostId: 'local' })
      )
      expect(mainWindow.webContents.send).toHaveBeenCalledWith('worktrees:changed', {
        repoId: repo.id
      })
    }
  )

  it('skips approved nested removals beneath the shared checkout', async () => {
    const removeNested = vi.spyOn(nestedRemoval, 'removeApprovedNestedWorktrees')
    try {
      await handlers['worktrees:remove'](null, {
        worktreeId: instanceId,
        force: true,
        approvedNestedWorktrees: [
          {
            path: '/workspace/mono/nested',
            head: 'abc',
            branch: 'refs/heads/nested',
            isBare: false,
            isMainWorktree: false
          }
        ]
      })
      expect(removeNested).not.toHaveBeenCalled()
      expect(listWorktreesMock).not.toHaveBeenCalled()
      expect(removeWorktreeMock).not.toHaveBeenCalled()
      expect(store.removeWorktreeMeta).toHaveBeenCalledWith(
        hostWorktreeTarget({ id: instanceId, hostId: 'local' })
      )
    } finally {
      removeNested.mockRestore()
    }
  })

  it('returns an empty nested removal preview without scanning git', async () => {
    await expect(
      handlers['worktrees:previewNestedRemoval'](null, { worktreeId: instanceId })
    ).resolves.toEqual([])
    expect(listWorktreesMock).not.toHaveBeenCalled()
    expect(removeWorktreeMock).not.toHaveBeenCalled()
  })
})

describe('in-place git workspace IPC listings', () => {
  // Upstream retired the legacy worktrees:list IPC (#32942); the detected listing is the sidebar's source.
  it.each([null, 'ssh-1'])(
    'includes instance rows in the detected listing on host %s',
    async (connectionId) => {
      const owner = { ...repo, connectionId, inPlaceWorkspaces: true }
      store.getRepo.mockReturnValue(owner)
      store.getRepos.mockReturnValue([owner])
      const hostId = connectionId ? ('ssh:ssh-1' as const) : ('local' as const)
      const metadata = {
        [instanceId]: makeWorktreeMeta({ displayName: 'api', instanceId: 'api-instance', hostId })
      }
      store.getAllWorktreeMeta.mockReturnValue(metadata)
      store.getWorktreeMeta.mockImplementation((id) => metadata[id])
      const root = {
        path: repo.path,
        head: 'root-head',
        branch: 'refs/heads/main',
        isBare: false,
        isMainWorktree: true
      }
      listWorktreesMock.mockResolvedValue([root])

      const detected = await handlers['worktrees:listDetected'](null, { repoId: repo.id })
      if (connectionId) {
        // An unserved SSH host lists from metadata; the instance row keeps the checkout path.
        expect(detected).toMatchObject({
          authoritative: false,
          source: 'metadata-fallback',
          worktrees: [
            expect.objectContaining({
              id: instanceId,
              path: repo.path,
              isMainWorktree: false,
              displayName: 'api',
              instanceId: 'api-instance',
              hostId
            })
          ]
        })
        expect(listWorktreesMock).not.toHaveBeenCalled()
        return
      }
      expect(detected).toMatchObject({
        authoritative: true,
        worktrees: [
          expect.objectContaining({ id: `${repo.id}::${repo.path}` }),
          expect.objectContaining({
            id: instanceId,
            visible: true,
            selectedCheckout: true,
            displayName: 'api',
            instanceId: 'api-instance',
            hostId
          })
        ]
      })
      expect(listWorktreesMock).toHaveBeenCalled()
    }
  )
})
