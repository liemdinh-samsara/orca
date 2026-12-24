import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BrowserManager } from '../browser-manager'
import { initializeBrowserProcessUserAgent } from '../../../identity/browser-process-user-agent'

const guestsById = new Map<number, Electron.WebContents>()

vi.mock('electron', () => ({
  BrowserWindow: { fromWebContents: () => null },
  WebContentsView: class {},
  app: { getPath: () => '/downloads', isReady: () => false, userAgentFallback: 'Chrome/140' },
  clipboard: { writeText: vi.fn() },
  shell: { openExternal: vi.fn() },
  Menu: { buildFromTemplate: vi.fn() },
  screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }) },
  webContents: { fromId: (id: number) => guestsById.get(id) ?? null }
}))

initializeBrowserProcessUserAgent('clean')

const DEVBOX_URL = 'https://orca-e2e.3.us-west-2.devbox.internal.samsara.com:8443/'

function createMockGuest(id: number) {
  let currentUrl = 'about:blank'
  const emitter = new EventEmitter()
  const guest = Object.assign(emitter, {
    id,
    debugger: new EventEmitter(),
    mainFrame: { frameTreeNodeId: 1, url: currentUrl, isDestroyed: () => false },
    session: { id: 'session-1' },
    getType: () => 'webview',
    getURL: () => currentUrl,
    setURL: (next: string) => {
      currentUrl = next
    },
    getTitle: () => 'Devbox',
    getUserAgent: () => 'Chrome/140',
    setUserAgent: () => {},
    isDestroyed: () => false,
    isCrashed: () => false,
    isLoading: () => false,
    isLoadingMainFrame: () => false,
    isCurrentlyAudible: () => false,
    isAudioMuted: () => false,
    setAudioMuted: () => {},
    navigationHistory: { canGoBack: () => false, canGoForward: () => false },
    setWindowOpenHandler: () => {},
    send: () => {}
  })
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: policy attachment and registration read only the WebContents members mocked above.
  const typed = guest as unknown as Electron.WebContents & { setURL: (next: string) => void }
  guestsById.set(id, typed)
  return typed
}

let manager: BrowserManager
let guest: Electron.WebContents & { setURL: (next: string) => void }

beforeEach(() => {
  guestsById.clear()
  guest = createMockGuest(100)
  manager = new BrowserManager()
  manager.registerOffscreenGuest({ browserPageId: 'page-1', webContentsId: guest.id })
})

afterEach(() => {
  manager.unregisterAll()
  guestsById.clear()
})

it('drops a certificate failure that lands after Proceed once the retried page commits', () => {
  guest.emit('did-start-navigation', {}, DEVBOX_URL, false, true)
  // Proceed retries the page before Chromium has reported the first attempt's failure.
  guest.emit('did-start-navigation', {}, DEVBOX_URL, false, true)
  guest.emit('did-fail-load', {}, -202, 'ERR_CERT_AUTHORITY_INVALID', DEVBOX_URL, true)
  expect(manager.getBrowserPageLoadError('page-1')?.code).toBe(-202)

  guest.setURL(DEVBOX_URL)
  guest.emit('did-navigate', {}, DEVBOX_URL, 200, 'OK')
  expect(manager.getBrowserPageLoadError('page-1')).toBeNull()
})

it('keeps a load failure that no later commit replaces', () => {
  guest.emit('did-start-navigation', {}, DEVBOX_URL, false, true)
  guest.emit('did-fail-load', {}, -105, 'ERR_NAME_NOT_RESOLVED', DEVBOX_URL, true)
  guest.emit('did-navigate-in-page', {}, `${DEVBOX_URL}#top`, true)
  expect(manager.getBrowserPageLoadError('page-1')?.code).toBe(-105)
})
