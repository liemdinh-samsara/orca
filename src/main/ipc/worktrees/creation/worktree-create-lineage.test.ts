import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CreateWorktreeArgs } from '../../../../shared/worktree/create-types'
import type { WorktreeMeta } from '../../../../shared/worktree/meta-types'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { Worktree } from '../../../../shared/worktree/types'
import { worktreeWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { recordWorkspaceLineageForCreatedWorktree } from '../worktree-remote'
import type { HostWorktreeTarget } from '../../../../shared/worktree/host-qualified-identity'

const CHILD_ID = 'repo-1::/repos/child'
const PARENT_ID = 'repo-1::/repos/parent'
const CREATED_AT = 1_700_000_000_000

function createdWorktree(overrides: Partial<Worktree> = {}): Worktree {
  return {
    id: CHILD_ID,
    instanceId: 'child-instance',
    repoId: 'repo-1',
    hostId: 'local',
    projectId: 'project-1',
    path: '/repos/child',
    head: 'abc123',
    branch: 'refs/heads/child',
    isBare: false,
    isMainWorktree: false,
    displayName: 'child',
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

function parentMeta(overrides: Partial<WorktreeMeta> = {}): WorktreeMeta {
  return {
    instanceId: 'parent-instance',
    hostId: 'local',
    projectId: 'project-1',
    displayName: 'parent',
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

function createStore(options: {
  metaById?: Record<string, WorktreeMeta>
  folderWorkspaceIds?: string[]
}) {
  const metaById = options.metaById ?? {}
  const folderWorkspaceIds = new Set(options.folderWorkspaceIds ?? [])
  return {
    getWorktreeMeta: vi.fn((id: string) => metaById[id]),
    getWorktreeMetaForHost: vi.fn(
      (_id: string, _hostId: ExecutionHostId): WorktreeMeta | undefined => undefined
    ),
    getFolderWorkspace: vi.fn((id: string) =>
      folderWorkspaceIds.has(id) ? { id, path: `/folders/${id}` } : undefined
    ),
    setWorktreeLineage: vi.fn((_target: HostWorktreeTarget, lineage: unknown) => lineage),
    setWorkspaceLineage: vi.fn((lineage: unknown) => lineage)
  }
}

function record(
  store: ReturnType<typeof createStore>,
  args: Partial<CreateWorktreeArgs>,
  worktree = createdWorktree(),
  noteLineage?: Parameters<typeof recordWorkspaceLineageForCreatedWorktree>[4]
) {
  return recordWorkspaceLineageForCreatedWorktree(
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mock implements every Store method lineage recording calls.
    store as never,
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: tests pass only the create args lineage recording reads.
    args as CreateWorktreeArgs,
    worktree,
    CREATED_AT,
    noteLineage
  )
}

describe('recordWorkspaceLineageForCreatedWorktree', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    ['another repo', 'repo-2::/repos/parent', parentMeta()],
    ['another host', PARENT_ID, parentMeta({ hostId: 'ssh:other-host' })]
  ])('records lineage for a same-project parent in %s', (_label, parentId, meta) => {
    const store = createStore({ metaById: { [parentId]: meta } })

    const result = record(store, { parentWorkspace: worktreeWorkspaceKey(parentId) })

    expect(result.lineage).toMatchObject({ worktreeId: CHILD_ID, parentWorktreeId: parentId })
    expect(result.workspaceLineage).toMatchObject({
      parentWorkspaceKey: worktreeWorkspaceKey(parentId)
    })
  })

  it.each([
    [
      'belongs to another project',
      parentMeta({ hostId: 'ssh:other-host', projectId: 'project-2' })
    ],
    ['has no project', parentMeta({ hostId: 'ssh:other-host', projectId: undefined })]
  ])('skips both lineage records when a parent on another host %s', (_label, meta) => {
    const store = createStore({ metaById: { [PARENT_ID]: meta } })

    const result = record(store, { parentWorkspace: worktreeWorkspaceKey(PARENT_ID) })

    expect(store.setWorktreeLineage).not.toHaveBeenCalled()
    expect(result.lineage).toBeNull()
    expect(store.setWorkspaceLineage).not.toHaveBeenCalled()
    expect(result.workspaceLineage).toBeNull()
  })
})
