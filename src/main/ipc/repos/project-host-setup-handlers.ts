import type { BrowserWindow } from 'electron'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import type { Store } from '../../persistence/loading-store/store'
import type {
  ProjectHostSetupCreateArgs,
  ProjectHostSetupCreateResult,
  ProjectHostSetupDeleteArgs,
  ProjectHostSetupDeleteResult,
  ProjectHostMappedSetupArgs,
  ProjectHostMappedSetupIpcOutcome,
  ProjectHostSetupExistingFolderArgs,
  ProjectHostSetupResult,
  ProjectHostSetupUpdateArgs,
  ProjectHostSetupUpdateResult
} from '../../../shared/project/project-types'
import type { RepositoryMetadataOwner } from '../../workspaces/catalog/imported-folder-project-link'
import { prepareLocalWorktreeRootForRepo } from '../../workspaces/creation/worktree-root-preparation'
import { updateProjectHostSetupWithProvenKind } from '../../workspaces/catalog/folder-repo-git-conversion'
import { runWorktreeChangeInvalidators } from '../worktrees/listing/worktree-change-invalidators'
import { invalidateAuthorizedRootsCache } from '../worktrees/removal/registered-worktree-roots-cache'
import { emitRepoAdded } from './repo-added-telemetry'
import { notifyReposChanged } from './repos-changed-notification'
import {
  ProjectHostSetupCreateIpcArgs,
  ProjectHostSetupDeleteIpcArgs,
  ProjectHostMappedSetupIpcArgs,
  ProjectHostSetupExistingFolderIpcArgs,
  ProjectHostSetupUpdateIpcArgs,
  parseProjectGroupIpcArgs
} from './repo-ipc-arg-schemas'
import { restoreOrphanedChats } from '../../runtime/repositories/orphaned-chat-restore'
import { setupExistingFolderOnHost } from './project-host-existing-folder-setup'
import { setupProjectAtMappedPath } from './project-host-mapped-setup'
import {
  assertWslMoveHostSetupIdWritable,
  assertWslMoveHostSetupWritable
} from '../../persistence/moving-wsl-projects/quiescence/wsl-move-scope-guard'

async function finishFolderSetup(
  mainWindow: BrowserWindow | null,
  store: Store,
  result: ProjectHostSetupResult,
  alreadyExisted: boolean
): Promise<void> {
  invalidateAuthorizedRootsCache()
  notifyReposChanged(mainWindow)
  if (result.repo.linkedFolderProjectId) {
    runWorktreeChangeInvalidators(result.repo.id)
  }
  emitRepoAdded('folder_picker', alreadyExisted)
  if (alreadyExisted) {
    await prepareLocalWorktreeRootForRepo(store, result.repo)
  } else {
    // Only now: a failed link deletes the new row without a removal tombstone.
    void restoreOrphanedChats(store, result.repo)
  }
}

/** A failed link rolls back the new row, so the renderer must refetch before the error lands. */
async function withRollbackNotice<T>(
  mainWindow: BrowserWindow | null,
  run: () => Promise<T>
): Promise<T> {
  try {
    return await run()
  } catch (err) {
    notifyReposChanged(mainWindow)
    throw err
  }
}

export function registerProjectHostSetupHandlers(
  mainWindow: BrowserWindow | null,
  store: Store,
  metadata: RepositoryMetadataOwner,
  ipc: IpcHandleRegistrar
): void {
  ipc.handle(
    'projectHostSetups:create',
    (_event, rawArgs: ProjectHostSetupCreateArgs): ProjectHostSetupCreateResult => {
      const args = parseProjectGroupIpcArgs(
        ProjectHostSetupCreateIpcArgs,
        rawArgs,
        'project_host_setup_create_invalid_args'
      )
      assertWslMoveHostSetupWritable(store, args)
      const result = store.createProjectHostSetup(args)
      if (!result) {
        throw new Error(`Project not found: ${args.projectId}`)
      }
      notifyReposChanged(mainWindow)
      return result
    }
  )

  ipc.handle(
    'projectHostSetups:update',
    async (_event, rawArgs: ProjectHostSetupUpdateArgs): Promise<ProjectHostSetupUpdateResult> => {
      const args = parseProjectGroupIpcArgs(
        ProjectHostSetupUpdateIpcArgs,
        rawArgs,
        'project_host_setup_update_invalid_args'
      )
      assertWslMoveHostSetupIdWritable(store, args)
      const result = await updateProjectHostSetupWithProvenKind(
        store,
        (setupArgs) => {
          assertWslMoveHostSetupIdWritable(store, setupArgs)
          return store.updateProjectHostSetup(setupArgs)
        },
        args
      )
      if (!result) {
        throw new Error(`Project host setup not found: ${args.setupId}`)
      }
      if ('worktreeBasePath' in args.updates && result.repo) {
        void prepareLocalWorktreeRootForRepo(store, result.repo)
        invalidateAuthorizedRootsCache()
      }
      notifyReposChanged(mainWindow)
      return result
    }
  )

  ipc.handle(
    'projectHostSetups:delete',
    (_event, rawArgs: ProjectHostSetupDeleteArgs): ProjectHostSetupDeleteResult => {
      const args = parseProjectGroupIpcArgs(
        ProjectHostSetupDeleteIpcArgs,
        rawArgs,
        'project_host_setup_delete_invalid_args'
      )
      assertWslMoveHostSetupIdWritable(store, args)
      const result = store.deleteProjectHostSetup(args)
      if (!result) {
        throw new Error(`Project host setup not found: ${args.setupId}`)
      }
      notifyReposChanged(mainWindow)
      return result
    }
  )

  ipc.handle(
    'projectHostSetups:setupExistingFolder',
    async (
      _event,
      rawArgs: ProjectHostSetupExistingFolderArgs
    ): Promise<ProjectHostSetupResult> => {
      const args = parseProjectGroupIpcArgs(
        ProjectHostSetupExistingFolderIpcArgs,
        rawArgs,
        'project_host_setup_invalid_args'
      )
      const { result, alreadyExisted } = await withRollbackNotice(mainWindow, () =>
        setupExistingFolderOnHost(store, args, metadata)
      )
      await finishFolderSetup(mainWindow, store, result, alreadyExisted)
      return result
    }
  )

  ipc.handle(
    'projectHostSetups:setupMappedFolder',
    async (
      _event,
      rawArgs: ProjectHostMappedSetupArgs
    ): Promise<ProjectHostMappedSetupIpcOutcome> => {
      const args = parseProjectGroupIpcArgs(
        ProjectHostMappedSetupIpcArgs,
        rawArgs,
        'project_host_setup_mapped_invalid_args'
      )
      const outcome = await withRollbackNotice(mainWindow, () =>
        setupProjectAtMappedPath(store, args, metadata)
      )
      if (outcome.status === 'ready') {
        await finishFolderSetup(mainWindow, store, outcome.result, outcome.alreadyExisted)
        return { status: 'ready', result: outcome.result }
      }
      return outcome
    }
  )
}
