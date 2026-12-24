import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browserManager as manager } from '../browser-manager'
import { initializeBrowserProcessUserAgent } from '../../../identity/browser-process-user-agent'

const webContentsById = new Map<number, Electron.WebContents>()
const viewer = vi.hoisted(() => ({
  install: vi.fn(),
  disposers: [] as ReturnType<typeof vi.fn>[]
}))

vi.mock('electron', () => ({
  BrowserWindow: { fromWebContents: () => null },
  WebContentsView: class {},
  app: { getPath: () => '/downloads', isReady: () => false, userAgentFallback: 'Chrome/140' },
  clipboard: { writeText: vi.fn() },
  shell: { openExternal: vi.fn() },
  Menu: { buildFromTemplate: vi.fn() },
  screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }) },
  webContents: { fromId: (id: number) => webContentsById.get(id) ?? null }
}))
vi.mock('../../../browser-guest-markdown-viewer', () => ({
  installGuestMarkdownViewer: viewer.install
}))

function createMockContents(id: number, type: 'webview' | 'window'): Electron.WebContents {
  const emitter = new EventEmitter()
  Object.assign(emitter, {
    id,
    debugger: new EventEmitter(),
    mainFrame: { frameTreeNodeId: id },
    session: { id: 'session-1' },
    getType: () => type,
    getURL: () => 'https://example.com/',
    getTitle: () => '',
    getUserAgent: () => 'Chrome/140',
    setUserAgent: () => {},
    isDestroyed: () => false,
    isCrashed: () => false,
    isLoading: () => false,
    isLoadingMainFrame: () => false,
    isCurrentlyAudible: () => false,
    navigationHistory: {
      canGoBack: () => false,
      canGoForward: () => false,
      getAllEntries: () => []
    },
    setWindowOpenHandler: () => {},
    send: () => {},
    close: vi.fn()
  })
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: policy attachment only calls the WebContents members mocked above.
  const contents = emitter as unknown as Electron.WebContents
  webContentsById.set(id, contents)
  return contents
}

initializeBrowserProcessUserAgent('clean')

beforeEach(() => {
  viewer.disposers = []
  viewer.install.mockReset()
  viewer.install.mockImplementation(() => {
    const dispose = vi.fn()
    viewer.disposers.push(dispose)
    return dispose
  })
})

afterEach(() => {
  manager.unregisterAll()
  webContentsById.clear()
})

describe('browsing guest markdown viewer', () => {
  it('gives a browsing guest the markdown viewer', () => {
    const guest = createMockContents(300, 'webview')

    manager.attachGuestPolicies(guest)

    expect(viewer.install).toHaveBeenCalledExactlyOnceWith(guest)
  })

  // Why: like link routing, sign-in child windows keep native behavior.
  it('does not give a popup child window the markdown viewer', () => {
    const browsing = createMockContents(310, 'webview')
    const popup = createMockContents(311, 'window')

    manager.attachGuestPolicies(browsing)
    manager.attachGuestPolicies(popup, {
      browserTabId: 'tab-owner',
      rootGuestWebContentsId: browsing.id
    })

    expect(viewer.install).toHaveBeenCalledExactlyOnceWith(browsing)
  })

  // Why: unregisterGuest runs a browsing guest's policy cleanup; a leftover listener pins the guest.
  it('removes the markdown viewer when a browsing guest is unregistered, and reinstalls on reattach', () => {
    const renderer = createMockContents(900, 'window')
    const guest = createMockContents(320, 'webview')
    manager.attachGuestPolicies(guest)
    manager.registerGuest({
      browserPageId: 'page-md',
      webContentsId: guest.id,
      rendererWebContentsId: renderer.id
    })

    manager.unregisterGuest('page-md')

    expect(viewer.disposers).toHaveLength(1)
    expect(viewer.disposers[0]).toHaveBeenCalledOnce()
    manager.attachGuestPolicies(guest)
    expect(viewer.install).toHaveBeenCalledTimes(2)
  })
})
