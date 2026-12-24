import type { Repo } from './repository/repo-types'
import { isFolderRepo, isGitRepoKind } from './repository/repo-kind'
import { FOLDER_WORKSPACE_INSTANCE_SEPARATOR } from './worktree/id'
import type { ExternalWorktreeImportBase } from './worktree/visibility/external-worktree-inbox'

/** Upstream's imported-worktree update base plus the fork's workspace mode, kept out of the full repo-update file. */
export type RepoUpdateImportAndWorkspaceMode = ExternalWorktreeImportBase &
  Partial<Pick<Repo, 'inPlaceWorkspaces' | 'workspaceStartPath'>>

/** True when a new workspace is registered on the project checkout instead of `git worktree add`. */
export function createsWorkspacesInPlace(repo: Pick<Repo, 'kind' | 'inPlaceWorkspaces'>): boolean {
  return isFolderRepo(repo) || repo.inPlaceWorkspaces === true
}

/** Git project whose new workspaces are git worktrees, so branch/base/setup fields apply. */
export function createsGitWorktrees(repo: Pick<Repo, 'kind' | 'inPlaceWorkspaces'>): boolean {
  return isGitRepoKind(repo) && !createsWorkspacesInPlace(repo)
}

/** New git projects create workspaces in place unless the caller already chose a mode. */
export function applyNewProjectWorkspaceDefault(repo: Repo): void {
  if (!isFolderRepo(repo) && repo.inPlaceWorkspaces === undefined) {
    repo.inPlaceWorkspaces = true
  }
}

/** True for a `repoId::path::workspace:<uuid>` entry that shares its checkout with the project root. */
export function isInPlaceWorkspaceInstanceId(worktreeId: string): boolean {
  return worktreeId.includes(FOLDER_WORKSPACE_INSTANCE_SEPARATOR)
}
