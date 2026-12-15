import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createStoreCascadesMockApi } from '@/store/slices/store-cascades-test-harness'
import {
  createBrowserLinkTestStore,
  WORKSPACE,
  type BrowserLinkTestStore
} from './browser-link-open.test-fixture'
import { openUrlInTabBesideBrowserPage } from './browser-page-tab-opening'

const mocks = vi.hoisted(() => ({ getState: vi.fn() }))
vi.mock('@/store', () => ({ useAppStore: { getState: () => mocks.getState() } }))
let store: BrowserLinkTestStore

beforeEach(() => {
  createStoreCascadesMockApi()
  store = createBrowserLinkTestStore()
  mocks.getState.mockImplementation(() => store.getState())
})

describe('openUrlInTabBesideBrowserPage', () => {
  it('keeps a link from a page pinned to this desktop on this desktop', () => {
    // A server-owned workspace's local pages are pinned with null; omitted, the new tab infers a streamed page.
    const source = store.getState().createBrowserTab(WORKSPACE, 'https://example.com/', {
      browserRuntimeEnvironmentId: null,
      activate: false
    })

    const openedPageId = openUrlInTabBesideBrowserPage({
      sourcePageId: source.activePageId!,
      worktreeId: WORKSPACE,
      url: 'https://example.com/popup',
      activate: false
    })

    const opened = Object.values(store.getState().browserPagesByWorkspace)
      .flat()
      .find((page) => page.id === openedPageId)
    expect(opened?.url).toBe('https://example.com/popup')
    expect(opened?.browserRuntimeEnvironmentId).toBe(null)
  })
})
