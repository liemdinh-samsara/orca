import { describe, expect, it, vi } from 'vitest'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { ResolvedWorktree } from '../catalog/runtime-worktree-path-identity'
import { RuntimeWorktreeLineageController } from './runtime-worktree-lineage-controller'

function resolvedWorktree(
  repoId: string,
  name: string,
  overrides: Partial<ResolvedWorktree> = {}
): ResolvedWorktree {
  const path = `/repos/${repoId}/${name}`
  return {
    id: `${repoId}::${path}`,
    instanceId: `${name}-instance`,
    repoId,
    path,
    head: 'abc123',
    branch: name,
    isBare: false,
    isMainWorktree: false,
    displayName: name,
    comment: '',
    linkedIssue: null,
    linkedPR: null,
    linkedLinearIssue: null,
    isArchived: false,
    isUnread: false,
    isPinned: false,
    sortOrder: 0,
    lastActivityAt: 1,
    parentWorktreeId: null,
    childWorktreeIds: [],
    lineage: null,
    git: { path, head: 'abc123', branch: name, isBare: false, isMainWorktree: false },
    ...overrides
  }
}

function controller(): RuntimeWorktreeLineageController {
  return new RuntimeWorktreeLineageController({
    getStore: () => null,
    getDb: () => null,
    resolveWorkspace: vi.fn(),
    showTerminal: vi.fn()
  })
}

function pair(childHostId?: ExecutionHostId, parentHostId?: ExecutionHostId, parentProject = 'p') {
  return {
    child: resolvedWorktree('repo-devbox', 'swissport', {
      projectId: 'p',
      ...(childHostId ? { hostId: childHostId } : {})
    }),
    parent: resolvedWorktree('repo-mac', 'peek', {
      projectId: parentProject,
      ...(parentHostId ? { hostId: parentHostId } : {})
    })
  }
}

describe('RuntimeWorktreeLineageController manual lineage across repos of one project', () => {
  it('accepts a parent from another repo setup of the same project', () => {
    const { child, parent } = pair()
    expect(() => controller().validateParent(child, parent)).not.toThrow()
  })

  it.each([
    { childHostId: 'local', parentHostId: 'ssh:target-a' },
    { childHostId: 'ssh:target-a', parentHostId: 'local' }
  ] as const)(
    'accepts a same-project parent across $childHostId -> $parentHostId',
    ({ childHostId, parentHostId }) => {
      const { child, parent } = pair(childHostId, parentHostId)
      expect(() => controller().validateParent(child, parent)).not.toThrow()
    }
  )

  it('rejects a parent of another project on another host', () => {
    const { child, parent } = pair('local', 'ssh:target-a', 'other')
    expect(() => controller().validateParent(child, parent)).toThrow(
      'Parent worktree must be on the same execution host, or belong to the same project.'
    )
  })

  it('keeps a paired runtime host scoped to its own lineage', () => {
    const { child, parent } = pair('runtime:env-1', 'local')
    expect(() => controller().validateParent(child, parent)).toThrow(
      'Parent worktree must be on the same execution host, or belong to the same project.'
    )
  })
})
