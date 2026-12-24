import { describe, expect, it, vi } from 'vitest'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { WorktreeMeta } from '../../../../shared/worktree/meta-types'
import type { HostWorktreeTarget } from '../../../../shared/worktree/host-qualified-identity'
import { mergeWorktreeMetaForWrite } from '../../../persistence/loading-store/worktree-metadata/worktree-meta-write-normalization'
import { partialRuntimeStore } from '../../construction/test-context/runtime-store-partial-fixture'

const { addWorktreeMock, removeWorktreeMock } = vi.hoisted(() => ({
  addWorktreeMock: vi.fn(),
  removeWorktreeMock: vi.fn()
}))
vi.mock('../../../git/worktrees/creation/worktree-add', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  addWorktree: addWorktreeMock
}))
vi.mock('../../../git/worktrees/removal/worktree-removal', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  removeWorktree: removeWorktreeMock
}))

import { OrcaRuntimeService } from '../../orca-runtime'

describe('runtime in-place git workspace', () => {
  it('registers another workspace without git add and forgets it after the mode is disabled', async () => {
    const repo: Repo = {
      id: 'git-repo',
      path: '/workspace/git',
      displayName: 'Git',
      badgeColor: 'blue',
      addedAt: 1,
      kind: 'git',
      inPlaceWorkspaces: true,
      executionHostId: 'runtime:env-1'
    }
    const metaById: Record<string, WorktreeMeta> = {}
    const runtime = new OrcaRuntimeService(
      partialRuntimeStore({
        getRepos: () => [repo],
        getRepo: (id) => (id === repo.id ? repo : undefined),
        getAllWorktreeMeta: () => metaById,
        getWorktreeMeta: (id) => metaById[id],
        setWorktreeMeta: ({ id }: HostWorktreeTarget, meta: Partial<WorktreeMeta>) => {
          metaById[id] = mergeWorktreeMetaForWrite(metaById[id], meta)
          return metaById[id]
        },
        removeWorktreeMeta: ({ id }: HostWorktreeTarget) => {
          delete metaById[id]
        }
      })
    )

    const result = await runtime.createManagedWorktree({ repoSelector: 'id:git-repo', name: 'api' })

    expect(addWorktreeMock).not.toHaveBeenCalled()
    expect(result.worktree).toMatchObject({
      id: expect.stringMatching(/^git-repo::\/workspace\/git::workspace:[0-9a-f-]{36}$/),
      path: repo.path,
      repoId: repo.id,
      displayName: 'api',
      isMainWorktree: false
    })
    expect(metaById[result.worktree.id]).toMatchObject({
      displayName: 'api',
      instanceId: result.worktree.instanceId,
      orcaCreationSource: 'runtime'
    })

    repo.inPlaceWorkspaces = false
    await expect(runtime.removeManagedWorktree(`id:${result.worktree.id}`)).resolves.toEqual({})
    expect(removeWorktreeMock).not.toHaveBeenCalled()
    expect(metaById[result.worktree.id]).toBeUndefined()
  })
})
