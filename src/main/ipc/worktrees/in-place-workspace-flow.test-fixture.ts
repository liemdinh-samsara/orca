import type { IpcMainInvokeEvent } from 'electron'
import { vi } from 'vitest'
import type { Repo } from '../../../shared/repository/repo-types'
import type { WorktreeMeta } from '../../../shared/worktree/meta-types'
import type { HostWorktreeTarget } from '../../../shared/worktree/host-qualified-identity'
import type { IpcHandleListener } from '../lazy-ipc-handle-group'
import type { WorktreeIpcContext } from './worktree-ipc-context'
import { registerWorktreeCreateHandlers } from './create/register-worktree-create-handlers'
import { registerWorktreeRemovalHandlers } from './removal/register-worktree-removal-handlers'
import { registerDetectedWorktreeHandlers } from './listing/register-detected-worktree-handlers'

type HandlerMap = Record<string, (event: unknown, args: unknown) => unknown>

export const handlers: HandlerMap = {}

export const mainWindow = {
  isDestroyed: () => false,
  webContents: {
    id: 1,
    isDestroyed: () => false,
    send: vi.fn<(channel: string, ...args: unknown[]) => void>()
  }
}

export const store = {
  getProfileStorageDirectory: vi.fn(() => '/profile'),
  getRepo: vi.fn<(id: string) => Repo | undefined>(),
  getRepos: vi.fn<() => Repo[]>(),
  getSettings: vi.fn(() => ({ branchPrefix: 'none', workspaceDir: '/workspace' })),
  getProjectHostSetups: vi.fn(() => []),
  getWorktreeMeta: vi.fn<(id: string) => WorktreeMeta | undefined>(),
  getAllWorktreeMeta: vi.fn<() => Record<string, WorktreeMeta>>(),
  setWorktreeMeta: vi.fn<(target: HostWorktreeTarget, patch: Partial<WorktreeMeta>) => unknown>(),
  removeWorktreeMeta: vi.fn<(target: HostWorktreeTarget) => void>(),
  getAllWorkspaceSessionPartitionIds: vi.fn((): string[] => [])
}

export function makeWorktreeMeta(overrides: Record<string, unknown> = {}): WorktreeMeta {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: tests override only the fields the handlers read.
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
  } as WorktreeMeta
}

function createRuntime() {
  return {
    workspaceLifecycle: null,
    noteWorkspaceCreated: vi.fn(async () => {}),
    windowOwnership: { reconcileNewProjectWorkspacesIfDirty: vi.fn(), claim: vi.fn() },
    resolveWorkspaceIdentity: vi.fn((workspaceKey: string, hostId: string) => ({
      kind: 'workspace',
      hostId,
      workspaceKey
    })),
    resolveRemoteTrackingBase: vi.fn(async () => null),
    hasRemoteTrackingRef: vi.fn(async () => false),
    getOrStartRemoteTrackingBaseRefresh: vi.fn(async () => ({ ok: true })),
    getOrStartRemoteFetch: vi.fn(async () => ({ ok: true })),
    fetchRemoteWithCache: vi.fn(async () => {}),
    emitWorktreeBaseStatus: vi.fn(),
    recordOptimisticReconcileToken: vi.fn(() => 'token-1'),
    reconcileWorktreeBaseStatus: vi.fn(),
    invalidateWorktreeCatalog: vi.fn(),
    notifyWorktreesChangedForRemoteClients: vi.fn(),
    hydrateInferredWorktreeLineage: vi.fn(async () => {}),
    assertNoLiveChildWorker: vi.fn(),
    acquireFileWatcherRemoval: vi.fn(async () => ({ finish: async () => {} })),
    closeFileWatchersForRemoval: vi.fn(async () => {}),
    stopTerminalsForWorktree: vi.fn(async () => ({ stopped: 0 })),
    clearOptimisticReconcileToken: vi.fn(),
    releaseRemovedWorktreeHostSessions: vi.fn(),
    // The desktop runtime broadcasts removals to the window, which the removal cases assert.
    publishWorktreeRemovalChange: vi.fn((repoId: string) => {
      mainWindow.webContents.send('worktrees:changed', { repoId })
    })
  }
}

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: handlers only hand the sender to the stub create host.
const ipcEvent = { sender: { id: 1 } } as unknown as IpcMainInvokeEvent

const createHost = {
  resolveSenderWindow: () => null,
  ownerOf: () => 'main',
  sendToSenderWindow: vi.fn(),
  getUserDataPath: () => '/profile'
}

export function setupWorktreeHandlers(): void {
  vi.resetAllMocks()
  for (const key of Object.keys(handlers)) {
    delete handlers[key]
  }
  store.getWorktreeMeta.mockReturnValue(undefined)
  store.getAllWorktreeMeta.mockReturnValue({})
  const context = {
    mainWindow,
    store,
    runtime: createRuntime(),
    detectedWorktreeCancellations: {},
    worktreeRemovalsInFlight: new Map()
  }
  const ipc = {
    handle: (channel: string, listener: IpcHandleListener) => {
      // Cases pass a null event; create reads the sender window from it.
      handlers[channel] = (_event, args) => listener(ipcEvent, args)
    }
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the stubs implement every store/runtime member these handlers read.
  const worktreeContext = context as unknown as WorktreeIpcContext
  registerWorktreeCreateHandlers(worktreeContext, ipc, createHost)
  registerWorktreeRemovalHandlers(worktreeContext, ipc)
  registerDetectedWorktreeHandlers(worktreeContext, ipc)
}
