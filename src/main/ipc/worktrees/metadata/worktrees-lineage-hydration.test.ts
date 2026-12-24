import { describe, expect, it, vi } from 'vitest'
import type { IpcHandleListener } from '../../lazy-ipc-handle-group'
import type { WorktreeIpcContext } from '../worktree-ipc-context'
import type { WorktreeLineage } from '../../../../shared/worktree/lineage-types'
import { registerWorktreeMetadataHandlers } from './register-worktree-metadata-handlers'

const DEVBOX_CHILD = 'devbox::/home/ubuntu/mono'
const MAC_PARENT = 'mac::/Users/me/mono::workspace:peek'

const crossHostEdge: WorktreeLineage = {
  worktreeId: DEVBOX_CHILD,
  worktreeInstanceId: 'devbox-child',
  parentWorktreeId: MAC_PARENT,
  parentWorktreeInstanceId: 'mac-parent',
  origin: 'manual',
  capture: { source: 'manual-action', confidence: 'explicit' },
  createdAt: 1
}

function registerHandlers() {
  const handlers = new Map<string, IpcHandleListener>()
  const store = {
    getAllWorktreeLineage: vi.fn(() => ({ [DEVBOX_CHILD]: crossHostEdge })),
    getAllWorkspaceLineage: vi.fn(() => ({})),
    getAllCrossStoreWorkspaceLineage: vi.fn(() => ({})),
    getWorktreeMeta: vi.fn((id: string) => ({
      hostId: id.startsWith('devbox::') ? 'ssh:target-a' : 'local'
    })),
    getWorktreeLineage: vi.fn(() => undefined),
    setWorktreeLineage: vi.fn((_target: unknown, lineage: WorktreeLineage) => lineage),
    removeWorktreeLineage: vi.fn()
  }
  const runtime = { readStoreInstallationId: vi.fn(async () => 'install-1') }
  const context = {
    mainWindow: null,
    store,
    runtime,
    detectedWorktreeCancellations: {},
    worktreeRemovalsInFlight: new Map()
  }
  registerWorktreeMetadataHandlers(
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the stubs implement every store/runtime method these handlers call.
    context as unknown as WorktreeIpcContext,
    { handle: (channel, listener) => handlers.set(channel, listener) }
  )
  const invoke = (channel: string, args?: unknown): unknown => {
    const handler = handlers.get(channel)
    if (!handler) {
      throw new Error(`No handler for ${channel}`)
    }
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: these handlers never read the IPC event.
    return handler({} as Parameters<IpcHandleListener>[0], args)
  }
  return { invoke, store }
}

describe('worktree lineage hydration across hosts', () => {
  it('hydrates a cross-host project edge after a restart without pruning it', async () => {
    const { invoke, store } = registerHandlers()

    await expect(invoke('worktrees:listLineage')).resolves.toMatchObject({
      lineage: { [DEVBOX_CHILD]: crossHostEdge }
    })
    expect(store.removeWorktreeLineage).not.toHaveBeenCalled()
  })

  it('registers the desktop-held cross-host lineage write', async () => {
    const { invoke, store } = registerHandlers()

    await invoke('worktrees:setCrossHostLineage', { clearChildId: DEVBOX_CHILD })

    expect(store.removeWorktreeLineage).toHaveBeenCalledWith(
      expect.objectContaining({ id: DEVBOX_CHILD })
    )
  })
})
