import type * as RuntimeRpcCallModule from '@/runtime/rpc/calls/runtime-rpc-call'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestStore, seedStore } from '@/store/testing/app-store-test-fixture'
import { makeTabGroup, makeUnifiedTab } from '@/store/slices/tabs/tab-group.test-fixture'
import { makeWorktree } from '@/store/slices/worktrees/worktree.test-fixture'
import { makeTab } from '@/store/terminals/testing/terminal-tab.test-fixture'
import {
  drawTabsFromMain,
  type TabsDrawnFromMain
} from '@/store/slices/tabs/tabs-drawn-from-main.test-fixture'
import { openUrlInTabBesideBrowserPage } from './browser-page-tab-opening'

const mocks = vi.hoisted(() => ({ getState: vi.fn() }))
vi.mock('@/store/index', () => ({ useAppStore: { getState: () => mocks.getState() } }))
// Browser tabs open through main's layout owner; these stand in for main and its frames.
vi.mock('@/runtime/rpc/calls/runtime-rpc-call', async (importOriginal) =>
  (
    await import('@/runtime/workspace-layout/testing/layout-apply-test-transport.test-fixture')
  ).runtimeRpcClientWithLayoutApply({
    ...(await importOriginal<typeof RuntimeRpcCallModule>()),
    callRuntimeRpc: vi.fn().mockResolvedValue({ ok: true })
  })
)
vi.mock('@/runtime/workspace-layout/frames/runtime-layout-client', async (importOriginal) =>
  (
    await import('@/runtime/workspace-layout/testing/layout-apply-test-transport.test-fixture')
  ).runtimeLayoutClientWithTestFrames(await importOriginal())
)

const WORKSPACE = 'repo1::/repo'
let store: ReturnType<typeof createTestStore>
let main: TabsDrawnFromMain | undefined

beforeEach(async () => {
  store = createTestStore()
  seedStore(store, {
    activeWorktreeId: WORKSPACE,
    activeWorkspaceExecutionHostId: 'local',
    worktreesByRepo: {
      repo1: [makeWorktree({ id: WORKSPACE, repoId: 'repo1', path: '/repo', hostId: 'local' })]
    },
    groupsByWorktree: {
      [WORKSPACE]: [
        makeTabGroup({
          id: 'a',
          worktreeId: WORKSPACE,
          activeTabId: 'source',
          tabOrder: ['source']
        })
      ]
    },
    unifiedTabsByWorktree: {
      [WORKSPACE]: [
        makeUnifiedTab({
          id: 'source',
          entityId: 'source-terminal',
          groupId: 'a',
          worktreeId: WORKSPACE,
          executionHostId: 'local'
        })
      ]
    },
    tabsByWorktree: { [WORKSPACE]: [makeTab({ id: 'source-terminal', worktreeId: WORKSPACE })] },
    activeGroupIdByWorktree: { [WORKSPACE]: 'a' },
    layoutByWorktree: { [WORKSPACE]: { type: 'leaf', groupId: 'a' } }
  })
  mocks.getState.mockImplementation(() => store.getState())
  main = await drawTabsFromMain(store)
})

afterEach(() => {
  main?.close()
  main = undefined
})

describe('openUrlInTabBesideBrowserPage', () => {
  it('keeps a link from a page pinned to this desktop on this desktop', async () => {
    // A server-owned workspace's local pages are pinned with null; omitted, the new tab infers a streamed page.
    const source = store.getState().createBrowserTab(WORKSPACE, 'https://example.com/', {
      browserRuntimeEnvironmentId: null,
      activate: false
    })
    await main!.settle()

    const openedPageId = openUrlInTabBesideBrowserPage({
      sourcePageId: source.activePageId!,
      worktreeId: WORKSPACE,
      url: 'https://example.com/popup',
      activate: false
    })
    await main!.settle()

    const opened = Object.values(store.getState().browserPagesByWorkspace)
      .flat()
      .find((page) => page.id === openedPageId)
    expect(opened?.url).toBe('https://example.com/popup')
    expect(opened?.browserRuntimeEnvironmentId).toBe(null)
  })
})
