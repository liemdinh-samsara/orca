// @vitest-environment happy-dom
import type * as RuntimeRpcCallModule from '../../../runtime/rpc/calls/runtime-rpc-call'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CreateTerminalTabCommand } from '../../../../../shared/rpc-contract/workspace-layout/workspace-layout-terminal-tab-params'
import { layoutApplyTestTransport } from '@/runtime/workspace-layout/testing/layout-apply-test-transport.test-fixture'
import { makeWorktree } from '@/store/slices/worktrees/worktree.test-fixture'
import { makeOpenFile } from '@/store/slices/editor/types/open-file.test-fixture'
import { drawTabsFromMain, type TabsDrawnFromMain } from './tabs-drawn-from-main.test-fixture'
import { canReopenClosedTab } from './recently-closed-tabs'

// Why: a terminal tab is created main-first through terminal.create, so main must answer it too.
vi.mock('../../../runtime/rpc/calls/runtime-rpc-call', async (importOriginal) => {
  const { runtimeRpcClientWithLayoutApply } =
    await import('@/runtime/workspace-layout/testing/layout-apply-test-transport.test-fixture')
  const actual = await importOriginal<typeof RuntimeRpcCallModule>()
  const base = runtimeRpcClientWithLayoutApply(actual)
  async function callRuntimeRpc<TResult>(
    target: Parameters<typeof actual.callRuntimeRpc>[0],
    method: string,
    params?: unknown,
    options?: Parameters<typeof actual.callRuntimeRpc>[3]
  ): Promise<TResult> {
    if (
      target.kind === 'local' &&
      method === 'terminal.create' &&
      typeof params === 'object' &&
      params !== null &&
      'windowTabCreate' in params
    ) {
      const parsed = CreateTerminalTabCommand.parse(params.windowTabCreate)
      const reply = await layoutApplyTestTransport.call({ command: parsed })
      const response = reply.ok
        ? { terminal: { ptyId: 'pty-created' }, frameSeq: reply.frameSeq }
        : { refused: reply.code, frameSeq: reply.frameSeq }
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: terminal.create callers expect WindowTabCreateReply.
      return response as TResult
    }
    return base.callRuntimeRpc<TResult>(target, method, params, options)
  }
  return { ...base, callRuntimeRpc }
})
vi.mock('@/runtime/workspace-layout/frames/runtime-layout-client', async (importOriginal) =>
  (
    await import('@/runtime/workspace-layout/testing/layout-apply-test-transport.test-fixture')
  ).runtimeLayoutClientWithTestFrames(await importOriginal())
)

const { useAppStore } = await import('@/store')

const WT = 'wt-1'
let main: TabsDrawnFromMain | undefined

beforeEach(async () => {
  useAppStore.setState({
    activeWorktreeId: WT,
    activeWorkspaceExecutionHostId: 'local',
    getKnownWorktreeById: (id: string) =>
      id === WT ? makeWorktree({ id, repoId: 'repo-1', path: '/repo' }) : undefined
  })
  main = await drawTabsFromMain(useAppStore)
})

afterEach(() => {
  main?.close()
  main = undefined
  layoutApplyTestTransport.reset()
  const { remoteBrowserPageHandlesByPageId } = useAppStore.getState()
  useAppStore.setState({ ...useAppStore.getInitialState(), remoteBrowserPageHandlesByPageId }, true)
})

function canReopen(): boolean {
  return canReopenClosedTab(useAppStore.getState(), WT)
}

describe('canReopenClosedTab', () => {
  it('is true for a local terminal snapshot and matches reopenClosedTab', async () => {
    useAppStore.setState({
      recentlyClosedTerminalTabsByWorktree: { [WT]: [{ startupCwd: '/repo/api' }] },
      recentlyClosedTabKindsByWorktree: { [WT]: ['terminal'] }
    })

    expect(canReopen()).toBe(true)
    expect(useAppStore.getState().reopenClosedTab(WT)).toBe(true)
    await main!.settle()
    expect(useAppStore.getState().tabsByWorktree[WT]?.[0]?.startupCwd).toBe('/repo/api')
    expect(canReopen()).toBe(false)
  })

  it('is true for an editor snapshot and matches reopenClosedTab', async () => {
    useAppStore.setState({
      recentlyClosedEditorTabsByWorktree: {
        [WT]: [makeOpenFile({ id: '/repo/a.ts', filePath: '/repo/a.ts', worktreeId: WT })]
      },
      recentlyClosedTabKindsByWorktree: { [WT]: ['editor'] }
    })

    expect(canReopen()).toBe(true)
    expect(useAppStore.getState().reopenClosedTab(WT)).toBe(true)
    await main!.settle()
    expect(useAppStore.getState().openFiles).toEqual([
      expect.objectContaining({ filePath: '/repo/a.ts', worktreeId: WT })
    ])
    expect(canReopen()).toBe(false)
  })

  it('finds a later restorable kind after drained kinds, matching reopenClosedTab', async () => {
    useAppStore.setState({
      recentlyClosedTabKindsByWorktree: { [WT]: ['browser', 'editor', 'terminal'] },
      recentlyClosedBrowserTabsByWorktree: { [WT]: [] },
      recentlyClosedEditorTabsByWorktree: { [WT]: [] },
      recentlyClosedTerminalTabsByWorktree: { [WT]: [{ startupCwd: '/repo/api' }] }
    })

    expect(canReopen()).toBe(true)
    expect(useAppStore.getState().reopenClosedTab(WT)).toBe(true)
    await main!.settle()
    expect(useAppStore.getState().tabsByWorktree[WT]?.[0]?.startupCwd).toBe('/repo/api')
    expect(useAppStore.getState().recentlyClosedTabKindsByWorktree[WT]).toEqual([])
    expect(canReopen()).toBe(false)
    expect(useAppStore.getState().reopenClosedTab(WT)).toBe(false)
  })

  it('follows a browser tab through close and reopen', async () => {
    expect(canReopen()).toBe(false)

    const browser = useAppStore
      .getState()
      .createBrowserTab(WT, 'https://example.com', { title: 'Ex' })
    await main!.settle()
    useAppStore.getState().closeBrowserTab(browser.id)
    await main!.settle()
    expect(canReopen()).toBe(true)

    expect(useAppStore.getState().reopenClosedTab(WT)).toBe(true)
    await main!.settle()
    expect(canReopen()).toBe(false)
  })

  it('ignores kind entries whose snapshot has drained, like reopenClosedTab', () => {
    useAppStore.setState({
      recentlyClosedTabKindsByWorktree: { [WT]: ['browser', 'editor'] },
      recentlyClosedBrowserTabsByWorktree: { [WT]: [] },
      recentlyClosedEditorTabsByWorktree: { [WT]: [] }
    })
    expect(canReopen()).toBe(false)
    expect(useAppStore.getState().reopenClosedTab(WT)).toBe(false)
  })

  it('is false for a terminal snapshot on a remote-runtime worktree', () => {
    const worktree = makeWorktree({
      id: WT,
      repoId: 'repo-1',
      path: '/repo',
      hostId: 'runtime:env-1',
      runtimeOwnerEnvironmentId: 'env-1'
    })
    useAppStore.setState({
      // Why: the app names the active workspace's host; beforeEach's 'local' would claim it locally.
      activeWorkspaceExecutionHostId: 'runtime:env-1',
      repos: [
        {
          id: 'repo-1',
          path: '/repo',
          displayName: 'repo',
          badgeColor: '#000000',
          addedAt: 0,
          connectionId: 'env-1',
          executionHostId: 'runtime:env-1'
        }
      ],
      worktreesByRepo: { 'repo-1': [worktree] },
      getKnownWorktreeById: (id: string) => (id === WT ? worktree : undefined),
      recentlyClosedTerminalTabsByWorktree: { [WT]: [{ startupCwd: '/repo/api' }] },
      recentlyClosedTabKindsByWorktree: { [WT]: ['terminal'] }
    })
    expect(canReopen()).toBe(false)
    expect(useAppStore.getState().reopenClosedTab(WT)).toBe(false)
  })
})

describe('reopenClosedBrowserTab placement', () => {
  async function openSidePaneBrowser() {
    const terminalGroupId = useAppStore.getState().ensureWorktreeRootGroup(WT)
    useAppStore.getState().createTab(WT, terminalGroupId)
    await main!.settle()
    const browser = useAppStore.getState().createBrowserTab(WT, 'https://example.com/docs', {
      placement: 'side-pane',
      targetGroupId: terminalGroupId
    })
    await main!.settle()
    const sideGroupId = useAppStore
      .getState()
      .unifiedTabsByWorktree[WT]?.find((tab) => tab.entityId === browser.id)?.groupId
    if (!sideGroupId) {
      throw new Error('Expected the browser tab in a side pane')
    }
    return { terminalGroupId, sideGroupId, browser }
  }

  async function closeBrowserAndItsPane(browserId: string, sideGroupId: string): Promise<void> {
    useAppStore.getState().closeBrowserTab(browserId)
    await main!.settle()
    useAppStore.getState().closeEmptyGroup(WT, sideGroupId)
    await main!.settle()
  }

  function browserGroupIds(): string[] {
    return (useAppStore.getState().unifiedTabsByWorktree[WT] ?? [])
      .filter((tab) => tab.contentType === 'browser')
      .map((tab) => tab.groupId)
  }

  function groupIds(): string[] {
    return (useAppStore.getState().groupsByWorktree[WT] ?? []).map((group) => group.id)
  }

  function stripOrientationOf(groupId: string): string | undefined {
    return useAppStore.getState().groupsByWorktree[WT]?.find((group) => group.id === groupId)
      ?.tabStripOrientation
  }

  it.each([
    { name: 'a zero-page snapshot whose pane is gone', hasPosition: true, hasPages: false },
    { name: 'a zero-page snapshot with no recorded position', hasPosition: false, hasPages: false },
    { name: 'a snapshot with pages but no recorded position', hasPosition: false, hasPages: true }
  ])('restores $name into a side pane', async ({ hasPosition, hasPages }) => {
    const { terminalGroupId, sideGroupId, browser } = await openSidePaneBrowser()
    const pages = useAppStore.getState().browserPagesByWorkspace[browser.id]
    expect(pages).toHaveLength(1)
    await closeBrowserAndItsPane(browser.id, sideGroupId)
    expect(groupIds()).toEqual([terminalGroupId])
    useAppStore.setState({
      recentlyClosedBrowserTabsByWorktree: {
        [WT]: [
          {
            workspace: browser,
            pages: hasPages ? pages : [],
            position: hasPosition ? { groupId: sideGroupId, groupIndex: 0 } : undefined
          }
        ]
      }
    })

    expect(useAppStore.getState().reopenClosedTab(WT)).toBe(true)
    await main!.settle()

    const restored = useAppStore.getState().browserTabsByWorktree[WT]
    expect(restored).toHaveLength(1)
    expect(restored[0]).toMatchObject({ url: browser.url, title: browser.title })
    expect(useAppStore.getState().browserPagesByWorkspace[restored[0].id]).toEqual([
      expect.objectContaining({ url: browser.url, title: browser.title })
    ])
    const groups = browserGroupIds()
    expect(groups).toHaveLength(1)
    expect(groups[0]).not.toBe(terminalGroupId)
    expect(groups[0]).not.toBe(sideGroupId)
    expect(groupIds()).toHaveLength(2)
    expect(stripOrientationOf(groups[0])).toBe('vertical')
    expect(useAppStore.getState().recentlyClosedBrowserTabsByWorktree[WT]).toEqual([])
  })

  it('restores every page of a multi-page workspace into a new side pane after its pane is removed', async () => {
    const { terminalGroupId, sideGroupId, browser } = await openSidePaneBrowser()
    const second = useAppStore
      .getState()
      .createBrowserPage(browser.id, 'https://example.com/build', {
        title: 'Build',
        activate: true
      })
    useAppStore.getState().createBrowserPage(browser.id, 'https://example.com/review', {
      title: 'Review',
      activate: false
    })
    await main!.settle()
    expect(second).not.toBeNull()
    const pages = useAppStore.getState().browserPagesByWorkspace[browser.id]
    expect(pages).toHaveLength(3)
    await closeBrowserAndItsPane(browser.id, sideGroupId)
    expect(groupIds()).toEqual([terminalGroupId])

    expect(useAppStore.getState().reopenClosedTab(WT)).toBe(true)
    await main!.settle()

    const restored = useAppStore.getState().browserTabsByWorktree[WT]
    expect(restored).toHaveLength(1)
    const restoredPages = useAppStore.getState().browserPagesByWorkspace[restored[0].id]
    expect(restoredPages.map((page) => ({ url: page.url, title: page.title }))).toEqual(
      pages.map((page) => ({ url: page.url, title: page.title }))
    )
    expect(restored[0].pageIds).toEqual(restoredPages.map((page) => page.id))
    expect(restored[0].activePageId).toBe(restoredPages[1].id)
    expect(browserGroupIds()).toHaveLength(1)
    const [newGroupId] = browserGroupIds()
    expect(newGroupId).not.toBe(terminalGroupId)
    expect(newGroupId).not.toBe(sideGroupId)
    expect(groupIds()).toHaveLength(2)
    expect(stripOrientationOf(newGroupId)).toBe('vertical')
  })

  it('returns a tab to the pane it was closed from', async () => {
    const { sideGroupId, browser } = await openSidePaneBrowser()
    useAppStore
      .getState()
      .createBrowserTab(WT, 'https://example.com/keep', { targetGroupId: sideGroupId })
    await main!.settle()

    useAppStore.getState().closeBrowserTab(browser.id)
    await main!.settle()
    expect(useAppStore.getState().reopenClosedTab(WT)).toBe(true)
    await main!.settle()

    expect(browserGroupIds()).toEqual([sideGroupId, sideGroupId])
  })

  it('opens in the side pane again when closing its last tab removed that pane', async () => {
    const { terminalGroupId, sideGroupId, browser } = await openSidePaneBrowser()
    await closeBrowserAndItsPane(browser.id, sideGroupId)
    expect(groupIds()).toEqual([terminalGroupId])

    expect(useAppStore.getState().reopenClosedTab(WT)).toBe(true)
    await main!.settle()

    const [reopenedGroupId] = browserGroupIds()
    expect(reopenedGroupId).not.toBe(terminalGroupId)
    expect(stripOrientationOf(reopenedGroupId)).toBe('vertical')
  })
})
