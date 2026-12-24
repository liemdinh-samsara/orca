import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { WorktreeMeta } from '../../../../shared/worktree/meta-types'
import type { DetectedWorktree, Worktree } from '../../../../shared/worktree/types'
import { toDetectedWorktree } from '../../../../shared/worktree/visibility/ownership'
import type { Store } from '../../../persistence/loading-store/store'
import { isFolderRepo } from '../../../../shared/repository/repo-kind'
import { FOLDER_WORKSPACE_INSTANCE_SEPARATOR } from '../../../../shared/worktree/id'
import { getFolderWorkspaceRootId, mergeFolderWorkspace } from '../folder-workspace-model'

/**
 * Git listings only report what `git worktree list` sees, so in-place workspaces (metadata rows on the
 * project checkout) are appended here. Listed regardless of the repo setting so turning it off later
 * does not orphan entries that already own terminals.
 */
export function appendInPlaceGitWorkspaces<T extends Worktree>(
  repo: Repo,
  worktrees: T[],
  metadata: Readonly<Record<string, WorktreeMeta>>
): (T | Worktree)[] {
  // Why the undefined check: the toggle saves false, so only a repo that never used in-place
  // workspaces skips this scan, which keeps large listings to one metadata pass.
  if (isFolderRepo(repo) || repo.inPlaceWorkspaces === undefined) {
    return worktrees
  }
  const prefix = `${getFolderWorkspaceRootId(repo)}${FOLDER_WORKSPACE_INSTANCE_SEPARATOR}`
  const instanceIds = Object.keys(metadata).filter((worktreeId) => worktreeId.startsWith(prefix))
  const root = worktrees.find((worktree) => worktree.isMainWorktree)
  if (instanceIds.length === 0 || !root) {
    return worktrees
  }
  const instances = instanceIds.map((worktreeId): Worktree => ({
    ...mergeFolderWorkspace(repo, worktreeId, metadata[worktreeId]),
    hostId: metadata[worktreeId].hostId ?? root.hostId,
    // Why: the entry shares the root checkout, so git status, branch and PR lookups follow it.
    head: root.head,
    branch: root.branch
  }))
  return [...worktrees, ...instances]
}

/** Detected-listing twin: the sidebar refresh is authoritative, so a missing row would be purged. */
/** In-place rows for a runtime listing, run through the caller's detector on its host. */
export function detectInPlaceGitWorkspaces<T>(
  repo: Repo,
  worktrees: Worktree[],
  metadata: Readonly<Record<string, WorktreeMeta>>,
  hostId: ExecutionHostId,
  detect: (worktree: Worktree, meta: WorktreeMeta | null) => T
): T[] {
  return appendInPlaceGitWorkspaces(repo, worktrees, metadata)
    .slice(worktrees.length)
    .map((worktree) =>
      detect({ ...worktree, hostId: worktree.hostId ?? hostId }, metadata[worktree.id] ?? null)
    )
}

export function appendInPlaceDetectedGitWorkspaces<T extends DetectedWorktree>(
  store: Pick<Store, 'getSettings'>,
  repo: Repo,
  detected: T[],
  metadata: Readonly<Record<string, WorktreeMeta>>
): (T | DetectedWorktree)[] {
  const appended = appendInPlaceGitWorkspaces(repo, detected, metadata).slice(detected.length)
  if (appended.length === 0) {
    return detected
  }
  const settings = store.getSettings()
  return [
    ...detected,
    ...appended.map((worktree) =>
      toDetectedWorktree({
        repo,
        worktree,
        meta: metadata[worktree.id],
        settings,
        knownOrcaLayouts: [],
        isLegacyRepoForVisibility: true
      })
    )
  ]
}
