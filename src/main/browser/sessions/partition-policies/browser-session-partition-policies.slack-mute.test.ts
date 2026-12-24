import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BrowserSessionProfile } from '../../../../shared/browser/workspaces/browser-workspace-types'

const mocks = vi.hoisted(() => ({
  isRemoteCliDrivenGuest: vi.fn((_webContentsId?: number) => false),
  notifyPermissionDenied: vi.fn()
}))

type FakeSession = {
  on: ReturnType<typeof vi.fn>
  removeListener: ReturnType<typeof vi.fn>
  getUserAgent: () => string
  setUserAgent: ReturnType<typeof vi.fn>
  setPermissionRequestHandler: ReturnType<typeof vi.fn>
  setPermissionCheckHandler: ReturnType<typeof vi.fn>
  setDisplayMediaRequestHandler: ReturnType<typeof vi.fn>
}

const sessionsByPartition = new Map<string, FakeSession>()

function fakeSession(): FakeSession {
  return {
    on: vi.fn(),
    removeListener: vi.fn(),
    getUserAgent: () => 'Mozilla/5.0 Orca',
    setUserAgent: vi.fn(),
    setPermissionRequestHandler: vi.fn(),
    setPermissionCheckHandler: vi.fn(),
    setDisplayMediaRequestHandler: vi.fn()
  }
}

vi.mock('electron', () => ({
  session: {
    fromPartition: (partition: string) => {
      const existing = sessionsByPartition.get(partition)
      if (existing) {
        return existing
      }
      const created = fakeSession()
      sessionsByPartition.set(partition, created)
      return created
    }
  }
}))
vi.mock('../../desktop-browser-bridge/remote-cli-driven-workspaces', () => ({
  isRemoteCliDrivenGuest: mocks.isRemoteCliDrivenGuest
}))
vi.mock('../../guest-lifecycle/manager/browser-manager', () => ({
  browserManager: {
    handleGuestWillDownload: vi.fn(),
    installCertificateRequestGuard: vi.fn(),
    removeCertificateRequestGuard: vi.fn(),
    notifyPermissionDenied: mocks.notifyPermissionDenied,
    requestExternalAppLaunch: vi.fn(),
    resolvePagePromptTarget: vi.fn()
  }
}))
vi.mock('../../document-preview/doc-preview-download-block-notice', () => ({
  noticeDocPreviewDownloadBlocked: vi.fn()
}))
vi.mock('../../site-settings/permissions/browser-media-access', () => ({
  hasSystemMediaAccess: () => false,
  requestSystemMediaAccess: async () => false
}))
vi.mock('../../identity/requests/browser-session-ua', () => ({
  installBrowserSessionUserAgentPolicy: vi.fn(() => vi.fn())
}))
vi.mock('../../identity/browser-process-user-agent', () => ({
  getBrowserProcessUserAgentIdentity: () => ({ mode: 'clean', userAgent: 'Mozilla/5.0 Orca' })
}))
vi.mock('../../webauthn/browser-webauthn-access', () => ({
  allowsBrowserWebAuthnPermission: () => false,
  clearBrowserWebAuthnAccessHandlers: vi.fn(),
  installBrowserWebAuthnAccessHandlers: vi.fn()
}))

type FakeTab = {
  id: number
  getURL: () => string
  mainFrame?: { framesInSubtree: { url: string; origin: string }[] }
}

type RequestHandler = (
  webContents: FakeTab,
  permission: string,
  callback: (allowed: boolean) => void,
  details: Partial<Electron.PermissionRequest> & { externalURL?: string }
) => void

type CheckHandler = (
  webContents: FakeTab | null,
  permission: string,
  requestingOrigin: string,
  details?: Partial<Electron.PermissionCheckHandlerHandlerDetails> & { externalURL?: string }
) => boolean

type PartitionPolicyInstaller = (
  profile: BrowserSessionProfile,
  options?: { permissions?: 'browser' | 'deny'; sitePermissions?: 'saved' | 'session' }
) => void

// Reset module state per test so partition-install memoization cannot reuse earlier listeners.
async function loadInstaller(): Promise<PartitionPolicyInstaller> {
  const module = await import('./browser-session-partition-policies')
  return (profile, options) => {
    module.installBrowserSessionPartitionPoliciesSync(profile, options)
  }
}

function profileFor(partition: string): BrowserSessionProfile {
  return { id: partition, scope: 'isolated', partition, label: partition, source: null }
}

function handlersFor(partition: string): { request: RequestHandler; check: CheckHandler } {
  const sess = sessionsByPartition.get(partition)
  if (!sess) {
    throw new Error(`Expected the session for ${partition}`)
  }
  return {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the installer registered exactly this handler on the fake session.
    request: sess.setPermissionRequestHandler.mock.calls[0][0] as RequestHandler,
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the installer registered exactly this handler on the fake session.
    check: sess.setPermissionCheckHandler.mock.calls[0][0] as CheckHandler
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  sessionsByPartition.clear()
  vi.resetModules()
})

describe('Slack page notification mute', () => {
  it('silently mutes Slack notifications over saved answers while other frames keep theirs', async () => {
    const install = await loadInstaller()
    const partition = 'persist:browsing-1'
    install(profileFor(partition), { sitePermissions: 'session' })
    const { sessionBrowserSitePermissions } =
      await import('../../site-settings/permissions/browser-site-permission-memory')
    const memory = sessionBrowserSitePermissions(partition)
    for (const origin of ['https://app.slack.com', 'https://slack.com', 'https://example.com']) {
      memory.set(origin, ['notifications'], 'allow')
    }
    const { request: requestHandler, check: checkHandler } = handlersFor(partition)
    const slackTab: FakeTab = {
      id: 7,
      getURL: () => 'https://app.slack.com/',
      mainFrame: {
        framesInSubtree: [
          { url: 'https://app.slack.com/', origin: 'https://app.slack.com' },
          { url: 'https://slack.com/', origin: 'https://slack.com' },
          { url: 'https://example.com/', origin: 'https://example.com' }
        ]
      }
    }
    const request = (details: Partial<Electron.PermissionRequest>): Promise<boolean> =>
      new Promise((resolve) => requestHandler(slackTab, 'notifications', resolve, details))

    await expect(request({})).resolves.toBe(false)
    expect(checkHandler(slackTab, 'notifications', 'https://app.slack.com')).toBe(false)
    await expect(
      request({ requestingUrl: 'https://slack.com/', isMainFrame: false })
    ).resolves.toBe(false)
    expect(checkHandler(slackTab, 'notifications', 'https://slack.com')).toBe(false)
    await expect(
      request({ requestingUrl: 'https://example.com/', isMainFrame: false })
    ).resolves.toBe(true)
    expect(checkHandler(slackTab, 'notifications', 'https://example.com')).toBe(true)
    expect(mocks.notifyPermissionDenied).not.toHaveBeenCalled()
  })

  it.each([
    ['local-network-access', {}],
    ['local-network', {}],
    ['loopback-network', {}],
    ['openExternal', { externalURL: 'com-okta-authenticator:/deviceChallenge?x=1' }],
    ['notifications', { requestingUrl: 'https://app.slack.com/' }],
    ['notifications', { requestingUrl: 'https://example.com/' }]
  ])('denies %s with %j on a strict partition', async (permission, details) => {
    const install = await loadInstaller()
    install(profileFor('orca-doc-preview'), { permissions: 'deny' })
    const { request: requestHandler, check: checkHandler } = handlersFor('orca-doc-preview')
    const webContents = { id: 7, getURL: () => 'https://app.slack.com/' }
    const callback = vi.fn()

    requestHandler(webContents, permission, callback, details)
    expect(callback).toHaveBeenCalledExactlyOnceWith(false)
    expect(checkHandler(webContents, permission, '', details)).toBe(false)
  })

  it('mutes Slack page notifications silently over saved profile answers', async () => {
    const install = await loadInstaller()
    const store = await import('../../site-settings/permissions/browser-site-permission-store')
    store.configureBrowserSitePermissionStore(mkdtempSync(join(tmpdir(), 'orca-site-permissions-')))
    const saved: [string, ('notifications' | 'clipboard')[]][] = [
      ['https://app.slack.com', ['notifications', 'clipboard']],
      ['https://acme.slack.com', ['notifications']],
      ['https://example.com', ['notifications']],
      ['https://widget.example.net', ['notifications']]
    ]
    for (const [origin, permissions] of saved) {
      store.setBrowserSitePermissionDecisions('default', origin, permissions, 'allow')
    }
    install({ ...profileFor('persist:orca-browser'), id: 'default' })
    const { request: requestHandler, check: checkHandler } = handlersFor('persist:orca-browser')
    const guestWc: FakeTab = {
      id: 401,
      getURL: () => 'https://example.com/account',
      mainFrame: {
        framesInSubtree: [
          { url: 'https://example.com/account', origin: 'https://example.com' },
          { url: 'https://acme.slack.com/', origin: 'https://acme.slack.com' }
        ]
      }
    }
    const slackWc: FakeTab = {
      id: 402,
      getURL: () => 'https://app.slack.com/client/T1',
      mainFrame: {
        framesInSubtree: [
          { url: 'https://app.slack.com/client/T1', origin: 'https://app.slack.com' },
          { url: 'https://widget.example.net/', origin: 'https://widget.example.net' }
        ]
      }
    }
    const request = (
      webContents: FakeTab,
      permission: string,
      details: Partial<Electron.PermissionRequest> = {}
    ): Promise<boolean> =>
      new Promise((resolve) => requestHandler(webContents, permission, resolve, details))

    // Slack's desktop app already notifies, so its web page is muted silently (no denial notice).
    await expect(request(slackWc, 'notifications')).resolves.toBe(false)
    await expect(
      request(guestWc, 'notifications', {
        requestingUrl: 'https://acme.slack.com/',
        isMainFrame: false
      })
    ).resolves.toBe(false)
    await expect(request(guestWc, 'notifications')).resolves.toBe(true)
    expect(checkHandler(null, 'notifications', 'https://app.slack.com/')).toBe(false)
    expect(checkHandler(null, 'notifications', 'https://example.com/')).toBe(true)
    expect(
      checkHandler(null, 'notifications', '', { requestingUrl: 'https://acme.slack.com/' })
    ).toBe(false)
    expect(checkHandler(slackWc, 'notifications', 'https://widget.example.net')).toBe(true)
    await expect(
      request(slackWc, 'notifications', {
        requestingUrl: 'https://widget.example.net/',
        isMainFrame: false
      })
    ).resolves.toBe(true)
    for (const permission of ['clipboard-read', 'fullscreen']) {
      await expect(request(slackWc, permission)).resolves.toBe(true)
      expect(checkHandler(slackWc, permission, 'https://app.slack.com')).toBe(true)
    }
    expect(mocks.notifyPermissionDenied).not.toHaveBeenCalled()
  })
})
