import { describe, expect, it } from 'vitest'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { WorktreeMeta } from '../../../../shared/worktree/meta-types'
import type { Worktree } from '../../../../shared/worktree/types'
import { toDetectedWorktree } from '../../../../shared/worktree/visibility/ownership'
import type { Store } from '../../../persistence/loading-store/store'
import {
  appendInPlaceGitWorkspaces,
  appendInPlaceDetectedGitWorkspaces
} from './in-place-workspace-catalog'

const repo: Repo = {
  id: 'repo-1',
  path: '/code/monolith',
  displayName: 'monolith',
  badgeColor: '#000000',
  addedAt: 0,
  kind: 'git',
  inPlaceWorkspaces: true
}
const instanceId = `${repo.id}::${repo.path}::workspace:11111111-2222-3333-4444-555555555555`

function meta(overrides: Partial<WorktreeMeta>): WorktreeMeta {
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

function worktree(overrides: Partial<Worktree>): Worktree {
  return {
    id: `${repo.id}::${repo.path}`,
    repoId: repo.id,
    path: repo.path,
    head: 'abc123',
    branch: 'refs/heads/main',
    isBare: false,
    isMainWorktree: true,
    displayName: 'monolith',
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

describe('appendInPlaceGitWorkspaces', () => {
  it('lists each in-place workspace on the root checkout with its branch', () => {
    const root = worktree({})
    const metadata: Record<string, WorktreeMeta> = {
      [root.id]: meta({ displayName: 'monolith' }),
      [instanceId]: meta({ displayName: 'fleet api', instanceId: 'instance-1' })
    }

    const result = appendInPlaceGitWorkspaces(repo, [root], metadata)

    expect(result).toHaveLength(2)
    expect(result[1]).toMatchObject({
      id: instanceId,
      path: repo.path,
      branch: 'refs/heads/main',
      head: 'abc123',
      isMainWorktree: false,
      displayName: 'fleet api',
      instanceId: 'instance-1'
    })
  })

  it('keeps existing in-place workspaces after the setting is turned off', () => {
    const root = worktree({})
    const result = appendInPlaceGitWorkspaces({ ...repo, inPlaceWorkspaces: false }, [root], {
      [instanceId]: meta({ displayName: 'fleet api' })
    })
    expect(result.map((item) => item.id)).toEqual([root.id, instanceId])
  })

  it('skips the metadata scan for a repo that never used in-place workspaces', () => {
    const root = worktree({})
    const { inPlaceWorkspaces: _unset, ...neverInPlace } = repo
    const metadata = new Proxy(
      { [instanceId]: meta({ displayName: 'x' }) },
      {
        ownKeys: () => {
          throw new Error('scanned metadata')
        }
      }
    )
    expect(appendInPlaceGitWorkspaces(neverInPlace, [root], metadata)).toEqual([root])
  })

  it('ignores other repos and folder projects', () => {
    const root = worktree({})
    const otherRepoInstance = `other::${repo.path}::workspace:11111111-2222-3333-4444-555555555555`
    expect(
      appendInPlaceGitWorkspaces(repo, [root], { [otherRepoInstance]: meta({ displayName: 'x' }) })
    ).toEqual([root])
    expect(
      appendInPlaceGitWorkspaces({ ...repo, kind: 'folder' }, [root], {
        [instanceId]: meta({ displayName: 'x' })
      })
    ).toEqual([root])
  })
})

describe('in-place catalog edge cases', () => {
  it('returns the original scan when it contains no main worktree', () => {
    const rows = [worktree({ isMainWorktree: false })]
    expect(appendInPlaceGitWorkspaces(repo, rows, { [instanceId]: meta({}) })).toBe(rows)
  })

  it.each(['ssh:instance' as const, undefined])(
    'uses instance host %s or falls back to the root host',
    (hostId) => {
      const rows = [worktree({ hostId: 'ssh:root' })]
      const result = appendInPlaceGitWorkspaces(repo, rows, { [instanceId]: meta({ hostId }) })
      expect(result[1]?.hostId).toBe(hostId ?? 'ssh:root')
    }
  )
})

describe('appendInPlaceDetectedGitWorkspaces', () => {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: detection reads only these two settings.
  const settings = { workspaceDir: '/ws', nestWorkspaces: true } as ReturnType<Store['getSettings']>
  const store = { getSettings: () => settings }
  const root = toDetectedWorktree({
    repo,
    worktree: worktree({}),
    meta: undefined,
    settings,
    knownOrcaLayouts: [],
    isLegacyRepoForVisibility: true
  })

  it('appends visible selected checkout rows after the scanned rows', () => {
    const result = appendInPlaceDetectedGitWorkspaces(store, repo, [root], {
      [instanceId]: meta({ displayName: 'fleet api', instanceId: 'instance-1' })
    })
    expect(result).toHaveLength(2)
    expect(result[0]).toBe(root)
    expect(result[1]).toMatchObject({
      id: instanceId,
      path: repo.path,
      visible: true,
      selectedCheckout: true,
      displayName: 'fleet api',
      instanceId: 'instance-1',
      branch: root.branch
    })
  })

  it('returns the same detected array when there is no instance metadata', () => {
    const rows = [root]
    expect(appendInPlaceDetectedGitWorkspaces(store, repo, rows, {})).toBe(rows)
  })
})
