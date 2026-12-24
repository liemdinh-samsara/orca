import { describe, expect, it, vi } from 'vitest'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { WorktreeMeta } from '../../../../shared/worktree/meta-types'
import type { GitWorktreeInfo } from '../../../../shared/worktree/types'
import type { RuntimeStore } from '../../construction/runtime-store-contract'
import type { WitnessedRuntimeWorktreeScan } from './runtime-witnessed-worktree-scan'

const { scanMock } = vi.hoisted(() => ({
  scanMock: vi.fn<() => Promise<WitnessedRuntimeWorktreeScan>>()
}))
vi.mock('./runtime-witnessed-worktree-scan', () => ({
  scanRuntimeWorktreesUntilNotOvertaken: scanMock
}))
vi.mock('../../../workspaces/catalog/worktree-lineage-pruning', () => ({
  pruneLineageForMissingRepoWorktrees: vi.fn()
}))

import { RuntimeManagedWorktreeQueries } from './runtime-managed-worktree-queries'

const settings: ReturnType<RuntimeStore['getSettings']> = {
  workspaceDir: '/worktrees',
  nestWorkspaces: true,
  refreshLocalBaseRefOnWorktreeCreate: false,
  branchPrefix: 'none',
  branchPrefixCustom: ''
}

function metadata(overrides: Partial<WorktreeMeta> = {}): WorktreeMeta {
  return {
    displayName: '',
    comment: '',
    linkedIssue: null,
    linkedPR: null,
    linkedLinearIssue: null,
    isArchived: false,
    isUnread: false,
    isPinned: false,
    sortOrder: 0,
    lastActivityAt: 0,
    ...overrides
  }
}

function witnessedScan(worktrees: GitWorktreeInfo[]): WitnessedRuntimeWorktreeScan {
  return {
    ok: true,
    worktrees,
    superseded: false,
    scanGeneration: 0,
    metadataPruneExpectation: undefined,
    lineagePrune: null,
    authorityCurrent: () => true
  }
}

describe('in-place detected runtime workspaces', () => {
  it('appends instance metadata as visible selected checkouts in an authoritative git scan', async () => {
    const repo: Repo = {
      id: 'repo-1',
      path: '/workspace/app',
      displayName: 'Local app',
      badgeColor: '#000000',
      addedAt: 1,
      kind: 'git',
      inPlaceWorkspaces: true
    }
    const rootId = `${repo.id}::${repo.path}`
    const instanceId = `${rootId}::workspace:11111111-2222-3333-4444-555555555555`
    const metaById = {
      [instanceId]: metadata({ displayName: 'api', instanceId: 'api-instance', hostId: 'local' })
    }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the listing uses only these store methods; scan and pruning are mocked above.
    const store = {
      getRepos: () => [repo],
      getRepo: () => repo,
      getAllWorktreeMeta: () => metaById,
      getWorktreeMeta: (id: string) => metaById[id],
      setWorktreeMeta: vi.fn((_id, updates) => metadata(updates)),
      getAllWorktreeLineage: () => ({}),
      getAllWorkspaceLineage: () => ({}),
      getSettings: () => settings
    } as unknown as RuntimeStore
    scanMock.mockResolvedValue(
      witnessedScan([
        {
          path: repo.path,
          head: 'root-head',
          branch: 'refs/heads/main',
          isBare: false,
          isMainWorktree: true
        }
      ])
    )
    const queries = new RuntimeManagedWorktreeQueries({
      getStore: () => store,
      listResolved: async () => [],
      resolveRepo: async () => repo,
      selectRepos: () => [repo],
      scanRepo: async () => ({ ok: true, worktrees: [] }),
      listKnownHostIds: () => []
    })

    const result = await queries.listDetected(repo)

    expect(result.authoritative).toBe(true)
    expect(result.worktrees.map((row) => row.id)).toEqual([rootId, instanceId])
    expect(result.worktrees[1]).toMatchObject({
      id: instanceId,
      path: repo.path,
      displayName: 'api',
      instanceId: 'api-instance',
      hostId: 'local',
      visible: true,
      selectedCheckout: true,
      branch: 'refs/heads/main',
      head: 'root-head'
    })
  })
})
