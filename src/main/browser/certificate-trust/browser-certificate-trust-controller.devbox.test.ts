import { beforeEach, describe, expect, it, vi } from 'vitest'

import { BrowserCertificateTrustController } from './browser-certificate-trust-controller'

const DEVBOX_URL = 'https://liem.3.us-west-2.devbox.internal.samsara.com:3000/app'
// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: stub with every Certificate member the controller reads.
const SELF_SIGNED_CERTIFICATE = {
  data: `-----BEGIN CERTIFICATE-----\n${Buffer.from('devbox certificate').toString('base64')}\n-----END CERTIFICATE-----`
} as Electron.Certificate
// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: stub with every Session member the controller and request gate read.
const browserSession = {
  resolveProxy: vi.fn(async () => 'DIRECT'),
  setProxy: vi.fn(async () => {}),
  closeAllConnections: vi.fn(async () => {}),
  webRequest: { onBeforeRequest: vi.fn() }
} as unknown as Electron.Session
// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: stub with every WebContents member the controller reads.
const guest = {
  id: 7,
  session: browserSession,
  isDestroyed: vi.fn(() => false),
  loadURL: vi.fn(() => Promise.resolve())
} as unknown as Electron.WebContents

function certificateEvent(controller: BrowserCertificateTrustController, url: string) {
  const callback = vi.fn()
  controller.handleCertificateError({
    event: { preventDefault: vi.fn() },
    webContents: guest,
    url,
    error: 'net::ERR_CERT_AUTHORITY_INVALID',
    certificate: SELF_SIGNED_CERTIFICATE,
    callback,
    isMainFrame: true
  })
  return { callback }
}

describe('BrowserCertificateTrustController on Samsara devboxes', () => {
  let controller: BrowserCertificateTrustController

  beforeEach(() => {
    vi.clearAllMocks()
    let challengeNumber = 0
    controller = new BrowserCertificateTrustController({
      resolveManagedGuestContext: (webContentsId) =>
        webContentsId === guest.id
          ? {
              browserPageId: 'page-1',
              worktreeId: 'worktree-1',
              sessionProfileId: 'profile-1',
              owner: 'desktop-webview'
            }
          : null,
      resolveWebContentsIdForPage: (browserPageId) =>
        browserPageId === 'page-1' ? guest.id : null,
      resolveWebContents: (webContentsId) => (webContentsId === guest.id ? guest : null),
      onFailureChanged: vi.fn(),
      now: () => 1_000,
      createChallengeId: () => `challenge-${++challengeNumber}`
    })
    controller.installSessionRequestGuard(browserSession)
  })

  it('offers approval for a devbox host serving a self-signed certificate', () => {
    controller.onMainFrameNavigationStarted(guest.id)
    const first = certificateEvent(controller, DEVBOX_URL)

    expect(first.callback).toHaveBeenCalledWith(false)
    expect(controller.getFailure('page-1')).toMatchObject({
      origin: 'https://liem.3.us-west-2.devbox.internal.samsara.com:3000',
      errorCode: -202,
      canProceed: true
    })
    expect(controller.proceed('page-1', 'challenge-1')).toEqual({ ok: true })
    expect(guest.loadURL).toHaveBeenCalledWith(DEVBOX_URL)
    expect(certificateEvent(controller, DEVBOX_URL).callback).toHaveBeenCalledWith(true)
  })

  it('still refuses Proceed Anyway on a public host outside the devbox domain', () => {
    controller.onMainFrameNavigationStarted(guest.id)
    certificateEvent(controller, 'https://devbox.internal.samsara.com.example.net/app')

    expect(controller.getFailure('page-1')?.canProceed ?? false).toBe(false)
  })
})
