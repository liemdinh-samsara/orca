import type { Store } from '../../persistence/loading-store/store'
import type { Repo } from '../../../shared/repository/repo-types'
import type {
  ProjectHostSetupExistingFolderArgs,
  ProjectHostSetupResult
} from '../../../shared/project/project-types'
import { getProjectHostSetupForRepo } from '../../../shared/project/host-setup/project-host-setup-lookup'
import {
  linkImportedFolderToProject,
  rollbackUnclaimedRegistration,
  type RepositoryMetadataOwner
} from '../../workspaces/catalog/imported-folder-project-link'
import { readCurrentGitRemoteIdentity } from '../../workspaces/catalog/repo-git-remote-identity'
import {
  getRepoExecutionHostId,
  parseExecutionHostId
} from '../../../shared/execution-host/execution-host'
import { invalidateAuthorizedRootsCache } from '../worktrees/removal/registered-worktree-roots-cache'
import { addLocalRepoFromPath } from './local-repo-registration'
import { sshHostWithoutServerMessage } from '../../../shared/project/host-setup/project-host-setup-target'
import { getSshTargetRegistryStore } from '../../ssh/targets/ssh-target-registry'

export function buildProjectHostSetupResult(store: Store, repo: Repo): ProjectHostSetupResult {
  const setup = getProjectHostSetupForRepo(store.getProjectHostSetups(), repo)
  const project = store.getProjects().find((entry) => entry.id === setup.projectId)
  if (!project) {
    throw new Error(`Project setup was created without a project record: ${setup.projectId}`)
  }
  return { project, setup, repo }
}

/** Registers an existing folder on the local host and links it to the requested project. */
export async function setupExistingFolderOnHost(
  store: Store,
  // Why a plain string host: IPC args arrive unbranded and are parsed here.
  args: Omit<ProjectHostSetupExistingFolderArgs, 'hostId'> & { hostId: string },
  metadata: RepositoryMetadataOwner
): Promise<{ result: ProjectHostSetupResult; alreadyExisted: boolean }> {
  const parsedHost = parseExecutionHostId(args.hostId)
  if (!parsedHost) {
    throw new Error(`Unsupported host: ${args.hostId}`)
  }
  if (parsedHost.kind === 'local' && args.kind === 'folder') {
    const { assertExistingLocalFolder } =
      await import('../../workspaces/catalog/existing-local-folder')
    await assertExistingLocalFolder(args.path, store)
  }
  const registered =
    parsedHost.kind === 'local'
      ? await addLocalRepoFromPath(store, args.path, args.kind, undefined, {
          preserveExistingKind: true
        })
      : parsedHost.kind === 'ssh'
        ? {
            error: sshHostWithoutServerMessage(
              getSshTargetRegistryStore()?.getTarget(parsedHost.targetId)?.label ??
                parsedHost.targetId
            )
          }
        : {
            error:
              'Runtime hosts must be set up through the runtime projectHostSetup.setupExistingFolder RPC.'
          }
  if ('error' in registered) {
    throw new Error(registered.error)
  }
  // Stored remotes may predate changes made in the checkout.
  const folderRemote =
    registered.alreadyExisted || registered.repo.gitRemoteIdentity === undefined
      ? await readCurrentGitRemoteIdentity(registered.repo)
      : registered.repo
  try {
    const repo = await linkImportedFolderToProject(
      () => store,
      registered.repo,
      folderRemote,
      { ...args, hostId: getRepoExecutionHostId(registered.repo) },
      metadata
    )
    return {
      result: buildProjectHostSetupResult(store, repo),
      alreadyExisted: registered.alreadyExisted
    }
  } catch (err) {
    // Failed linking must not leave a newly registered repo or authorization root.
    if (!registered.alreadyExisted) {
      rollbackUnclaimedRegistration(store, registered.repo)
      invalidateAuthorizedRootsCache()
    }
    throw err
  }
}
