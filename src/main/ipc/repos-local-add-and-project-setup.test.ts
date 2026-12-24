import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { Repo } from '../../shared/repository/repo-types'
import type { Store } from '../persistence/loading-store/store'
import type { IpcHandleListener } from './lazy-ipc-handle-group'

const mocks = vi.hoisted(() => ({ inspect: vi.fn() }))

vi.mock('../git/command-runner/host-routing/windows-host-git-environment', () => ({
  awaitWindowsHostGitEnvironmentReady: vi.fn(async () => {})
}))
vi.mock('../git/repositories/discovery/repo-detection', () => ({
  inspectGitRepoForRegistrationAsync: mocks.inspect
}))
vi.mock('../repository-icons/repo-icon-autodetect', () => ({
  detectRepoLocalMetadata: vi.fn(async () => ({}))
}))
vi.mock('../workspaces/catalog/project-realpath-identity', () => ({
  findProjectAtSameRealPath: vi.fn(async () => null)
}))
vi.mock('../workspaces/creation/worktree-root-preparation', () => ({
  prepareLocalWorktreeRootForRepo: vi.fn(async () => {})
}))
vi.mock('./repos/repos-changed-notification', () => ({ notifyReposChanged: vi.fn() }))

import { addLocalRepoFromPath } from './repos/local-repo-registration'
import { registerRepoUpdateHandler } from './repos/repo-update-handler'

function makeStore(rows: Repo[] = []) {
  const fake = {
    getRepos: () => rows,
    getRepo: vi.fn((id: string) => rows.find((row) => row.id === id)),
    getSettings: () => ({}),
    addRepo: vi.fn(),
    updateRepo: vi.fn((_target: Repo, _updates: Partial<Repo>): Repo | null => null)
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: registration and repos:update read only these members.
  return { store: fake as unknown as Store, fake }
}

function gitRootAt(rootPath: string): void {
  mocks.inspect.mockResolvedValue({ isRepo: true, rootPath, mainRepoPath: null })
}

beforeEach(() => {
  mocks.inspect.mockReset()
})

describe('adding a subfolder of a git checkout', () => {
  it('keeps Git at the detected root and starts in the selected subfolder', async () => {
    gitRootAt('/tmp/from-add')
    const { store, fake } = makeStore()

    const result = await addLocalRepoFromPath(store, '/tmp/from-add/packages/web', 'git')

    expect(fake.addRepo).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/tmp/from-add',
        displayName: 'web',
        workspaceStartPath: 'packages/web'
      })
    )
    expect(result).toHaveProperty('repo.path', '/tmp/from-add')
  })

  it('keeps the root name and no start folder when adding the git root itself', async () => {
    gitRootAt('/tmp/from-add')
    const { store, fake } = makeStore()
    const result = await addLocalRepoFromPath(store, '/tmp/from-add', 'git')
    expect(result).toHaveProperty('repo.displayName', 'from-add')
    expect(result).not.toHaveProperty('repo.workspaceStartPath')
    expect(fake.addRepo).toHaveBeenCalledWith(
      expect.not.objectContaining({
        workspaceStartPath: expect.anything()
      })
    )
  })

  it('resolves a symlinked selected subfolder against the real git root', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'orca-start-symlink-'))
    try {
      const root = join(realpathSync(directory), 'repo')
      mkdirSync(join(root, 'packages', 'web'), { recursive: true })
      const alias = join(directory, 'alias')
      symlinkSync(root, alias, process.platform === 'win32' ? 'junction' : 'dir')
      gitRootAt(root)
      const { store, fake } = makeStore()
      const result = await addLocalRepoFromPath(store, join(alias, 'packages', 'web'), 'git')
      expect(result).toHaveProperty('repo.workspaceStartPath', 'packages/web')
      expect(fake.addRepo).toHaveBeenCalledWith(
        expect.objectContaining({ path: root, workspaceStartPath: 'packages/web' })
      )
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })

  it.each(['/tmp/outside', '/orca-nonexistent-start-folder/selected'])(
    'ignores a selection outside the reported root: %s',
    async (path) => {
      gitRootAt('/tmp/from-add')
      const result = await addLocalRepoFromPath(makeStore().store, path, 'git')
      expect(result).toHaveProperty('repo.path', '/tmp/from-add')
      expect(result).not.toHaveProperty('repo.workspaceStartPath')
    }
  )

  it('preserves an explicit display name for a subfolder project', async () => {
    gitRootAt('/tmp/from-add')
    const result = await addLocalRepoFromPath(
      makeStore().store,
      '/tmp/from-add/packages/web',
      'git',
      '  Custom project  '
    )
    expect(result).toHaveProperty('repo.displayName', 'Custom project')
    expect(result).toHaveProperty('repo.workspaceStartPath', 'packages/web')
  })
})

describe('repos:update workspace settings', () => {
  // repos:update resolves the row it writes, so each case seeds the store with it.
  const updateRow: Repo = {
    id: 'repo-update',
    path: '/tmp/repo-update',
    displayName: 'repo-update',
    kind: 'git',
    badgeColor: '#22c55e',
    addedAt: 0
  }

  function updateHandler() {
    const { store, fake } = makeStore([updateRow])
    let handler: IpcHandleListener | undefined
    registerRepoUpdateHandler(null, store, {
      handle: (channel, listener) => {
        if (channel === 'repos:update') {
          handler = listener
        }
      }
    })
    if (!handler) {
      throw new Error('repos:update was not registered')
    }
    const update = handler
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the handler never reads its IPC event.
    const event = {} as Parameters<IpcHandleListener>[0]
    return {
      fake,
      update: (updates: Record<string, unknown>) => update(event, { repoId: updateRow.id, updates })
    }
  }

  it.each([true, false])(
    'persists inPlaceWorkspaces=%s and the normalized start folder through repos:update',
    async (inPlaceWorkspaces) => {
      const updated = { ...updateRow, inPlaceWorkspaces, workspaceStartPath: 'packages/web' }
      const { fake, update } = updateHandler()
      fake.updateRepo.mockReturnValue(updated)
      await expect(
        update({ inPlaceWorkspaces, workspaceStartPath: ' packages//./web/ ' })
      ).resolves.toBe(updated)
      expect(fake.updateRepo).toHaveBeenCalledWith(updateRow, {
        inPlaceWorkspaces,
        workspaceStartPath: 'packages/web'
      })
    }
  )

  it.each(['true', 1, null])(
    'drops non-boolean inPlaceWorkspaces=%s',
    async (inPlaceWorkspaces) => {
      const { fake, update } = updateHandler()
      await update({ inPlaceWorkspaces })
      expect(fake.updateRepo).toHaveBeenCalledWith(updateRow, {})
    }
  )

  it.each(['/absolute', 'C:\\absolute', '../x', 'packages/../../x'])(
    'drops an invalid start folder %s through repos:update',
    async (workspaceStartPath) => {
      const { fake, update } = updateHandler()
      await update({ workspaceStartPath })
      expect(fake.updateRepo).toHaveBeenCalledWith(updateRow, {})
    }
  )

  it.each(['', undefined])(
    'forwards undefined to clear start folder %s through repos:update',
    async (workspaceStartPath) => {
      const { fake, update } = updateHandler()
      await update({ workspaceStartPath })
      expect(fake.updateRepo).toHaveBeenCalledWith(updateRow, {
        workspaceStartPath: undefined
      })
      expect(fake.updateRepo.mock.calls[0]?.[1]).toHaveProperty('workspaceStartPath', undefined)
    }
  )
})
