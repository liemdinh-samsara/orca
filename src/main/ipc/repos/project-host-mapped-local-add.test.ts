import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { IpcHandleListener, IpcHandleRegistrar } from '../lazy-ipc-handle-group'

const mocks = vi.hoisted(() => ({
  setupProjectAtMappedPath: vi.fn(),
  emitRepoAdded: vi.fn(),
  invalidateAuthorizedRootsCache: vi.fn(),
  prepareLocalWorktreeRootForRepo: vi.fn(),
  restoreOrphanedChats: vi.fn()
}))

vi.mock('electron', () => ({ ipcRenderer: { invoke: vi.fn() } }))
vi.mock('./project-host-mapped-setup', () => ({
  setupProjectAtMappedPath: mocks.setupProjectAtMappedPath
}))
vi.mock('./repo-added-telemetry', () => ({ emitRepoAdded: mocks.emitRepoAdded }))
vi.mock('../worktrees/removal/registered-worktree-roots-cache', () => ({
  invalidateAuthorizedRootsCache: mocks.invalidateAuthorizedRootsCache
}))
vi.mock('../../workspaces/creation/worktree-root-preparation', () => ({
  prepareLocalWorktreeRootForRepo: mocks.prepareLocalWorktreeRootForRepo
}))
vi.mock('../../runtime/repositories/orphaned-chat-restore', () => ({
  restoreOrphanedChats: mocks.restoreOrphanedChats
}))
vi.mock('../worktrees/listing/folder-repo-git-upgrade-wake', () => ({
  wakeFolderRepoGitUpgradeWatch: vi.fn()
}))
vi.mock('../worktrees/creation/worktree-base-directory-watcher', () => ({
  scheduleCurrentWorktreeBaseDirectoryWatcherSync: vi.fn()
}))

import { ipcRenderer } from 'electron'
import { BACKEND_CATALOG_IPC_INVOKE_CHANNELS } from '../../../shared/backend/backend-runtime-contract'
import { registerProjectHostSetupHandlers } from './project-host-setup-handlers'
import { projectsApi } from '../../../preload/api/projects/projects-bridge'

const channel = 'projectHostSetups:setupMappedFolder'
const args = { projectId: 'project-1', hostId: 'ssh:devbox' as const }
const result = {
  project: { id: args.projectId, displayName: 'Project' },
  setup: { id: 'setup-1', projectId: args.projectId, hostId: args.hostId },
  repo: { id: 'repo-1', path: '/home/dev/project', connectionId: 'devbox' }
}
const handlers = new Map<string, IpcHandleListener>()
const registrar: IpcHandleRegistrar = {
  handle: (name, listener) => handlers.set(name, listener)
}
const mockWindow = { isDestroyed: () => false, webContents: { send: vi.fn() } }
const mockStore = {}
const metadata = {
  enqueueRepositoryMetadata: vi.fn(),
  resolveRepositoryMetadata: vi.fn(async () => false)
}

function registerHandlers(): void {
  Reflect.apply(registerProjectHostSetupHandlers, undefined, [
    mockWindow,
    mockStore,
    metadata,
    registrar
  ])
}

function invokeMapped(rawArgs: unknown): Promise<unknown> {
  const handler = handlers.get(channel)
  if (!handler) {
    throw new Error(`${channel} is not registered`)
  }
  return Promise.resolve().then(() => Reflect.apply(handler, undefined, [null, rawArgs]))
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.setupProjectAtMappedPath.mockReset()
  handlers.clear()
  registerHandlers()
})

describe('mapped project folder IPC', () => {
  // Upstream registers catalog channels once on the backend; there is no per-window removeHandler.
  it('registers the channel for the backend catalog and again on each registration', () => {
    expect(BACKEND_CATALOG_IPC_INVOKE_CHANNELS).toContain(channel)
    const original = handlers.get(channel)
    expect(original).toEqual(expect.any(Function))

    registerHandlers()

    expect(handlers.get(channel)).toEqual(expect.any(Function))
    expect(handlers.get(channel)).not.toBe(original)
  })

  it.each([
    { projectId: '', hostId: args.hostId },
    { projectId: args.projectId, hostId: '' }
  ])('rejects invalid mapped setup arguments %j before setup', async (invalidArgs) => {
    await expect(invokeMapped(invalidArgs)).rejects.toThrow(
      'project_host_setup_mapped_invalid_args'
    )
    expect(mocks.setupProjectAtMappedPath).not.toHaveBeenCalled()
    expect(mocks.invalidateAuthorizedRootsCache).not.toHaveBeenCalled()
    expect(mockWindow.webContents.send).not.toHaveBeenCalled()
  })

  it.each([false, true])(
    'finishes a ready setup with alreadyExisted=%s',
    async (alreadyExisted) => {
      mocks.setupProjectAtMappedPath.mockResolvedValue({ status: 'ready', result, alreadyExisted })

      await expect(invokeMapped(args)).resolves.toEqual({ status: 'ready', result })

      expect(mocks.setupProjectAtMappedPath).toHaveBeenCalledExactlyOnceWith(
        mockStore,
        args,
        metadata
      )
      expect(mocks.invalidateAuthorizedRootsCache).toHaveBeenCalledTimes(1)
      expect(mockWindow.webContents.send).toHaveBeenCalledExactlyOnceWith('repos:changed')
      expect(mocks.emitRepoAdded).toHaveBeenCalledExactlyOnceWith('folder_picker', alreadyExisted)
      if (alreadyExisted) {
        expect(mocks.prepareLocalWorktreeRootForRepo).toHaveBeenCalledExactlyOnceWith(
          mockStore,
          result.repo
        )
      } else {
        expect(mocks.prepareLocalWorktreeRootForRepo).not.toHaveBeenCalled()
      }
    }
  )

  it('passes the suggested missing folder through without announcing a catalog change', async () => {
    const outcome = {
      status: 'unavailable',
      reason: 'not-found',
      suggestedPath: '/home/dev/project'
    }
    mocks.setupProjectAtMappedPath.mockResolvedValue(outcome)

    await expect(invokeMapped(args)).resolves.toBe(outcome)

    expect(mocks.invalidateAuthorizedRootsCache).not.toHaveBeenCalled()
    expect(mockWindow.webContents.send).not.toHaveBeenCalled()
    expect(mocks.emitRepoAdded).not.toHaveBeenCalled()
    expect(mocks.prepareLocalWorktreeRootForRepo).not.toHaveBeenCalled()
  })

  it('exposes the same arguments and outcome through the preload bridge', async () => {
    const outcome = { status: 'unavailable', reason: 'not-connected' }
    vi.mocked(ipcRenderer.invoke).mockResolvedValue(outcome)

    await expect(projectsApi.setupMappedFolder(args)).resolves.toBe(outcome)

    expect(ipcRenderer.invoke).toHaveBeenCalledExactlyOnceWith(channel, args)
  })
})
