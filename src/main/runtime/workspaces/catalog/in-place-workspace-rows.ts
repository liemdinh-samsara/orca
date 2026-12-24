import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { WorktreeMeta } from '../../../../shared/worktree/meta-types'
import { appendInPlaceGitWorkspaces } from '../../../ipc/worktrees/listing/in-place-workspace-catalog'
import type { RepoWorktreeRow } from './repo-worktree-row-resolution'

/** In-place workspaces of a git project, as rows after the scanned git worktrees. */
export function withInPlaceWorkspaceRows(
  repo: Repo,
  gitRows: RepoWorktreeRow[],
  metaById: Readonly<Record<string, WorktreeMeta>>,
  expectedHostId: ExecutionHostId
): RepoWorktreeRow[] {
  const inPlace = appendInPlaceGitWorkspaces(repo, gitRows, metaById)
    .slice(gitRows.length)
    .map((worktree): RepoWorktreeRow => ({
      ...worktree,
      hostId: worktree.hostId ?? expectedHostId,
      parentWorktreeId: null,
      childWorktreeIds: [],
      lineage: null,
      git: {
        path: worktree.path,
        head: worktree.head,
        branch: worktree.branch,
        isBare: worktree.isBare,
        isMainWorktree: worktree.isMainWorktree
      }
    }))
  return inPlace.length === 0 ? gitRows : [...gitRows, ...inPlace]
}
