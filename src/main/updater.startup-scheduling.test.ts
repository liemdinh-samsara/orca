import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as NudgeCampaign from './updater/nudges/nudge-campaign'
import type * as PrereleaseFeed from './updater/releases/updater-prerelease-feed'
import type { UpdaterSetup } from './updater/lifecycle/updater-setup'

const LOCAL_BUILD_VERSION = '1.4.214-local.1791504809000.81fd59dab3e4'

const fromPartition = vi.fn()
const {
  appMock,
  autoUpdaterMock,
  nativeUpdaterMock,
  powerMonitorMock,
  fetchNudgeMock,
  shouldApplyNudgeMock,
  fetchNewerReleaseTagsWithReadinessMock
} = await vi.hoisted(async () => {
  const { EventEmitter } = await import('node:events')
  return {
    appMock: Object.assign(new EventEmitter(), {
      isPackaged: true,
      getVersion: vi.fn(() => '1.4.214')
    }),
    autoUpdaterMock: Object.assign(new EventEmitter(), {
      setFeedURL: vi.fn(),
      checkForUpdates: vi.fn<() => Promise<unknown>>(async () => undefined),
      downloadUpdate: vi.fn(async () => []),
      quitAndInstall: vi.fn()
    }),
    nativeUpdaterMock: new EventEmitter(),
    powerMonitorMock: new EventEmitter(),
    fetchNudgeMock: vi.fn<() => Promise<{ id: string; minVersion?: string } | null>>(
      async () => null
    ),
    shouldApplyNudgeMock: vi.fn(() => false),
    fetchNewerReleaseTagsWithReadinessMock: vi.fn(async () => ({
      state: 'ready' as const,
      tags: ['v1.5.0']
    }))
  }
})

vi.mock('electron', () => ({
  app: appMock,
  session: { fromPartition },
  autoUpdater: nativeUpdaterMock,
  powerMonitor: powerMonitorMock
}))
vi.mock('./updater/electron-updater-loader', () => ({
  loadElectronAutoUpdater: () => autoUpdaterMock
}))
vi.mock('./updater/mac-install/macos-shipit-scheduling', () => ({
  configureMacShipItScheduling: vi.fn()
}))
vi.mock('./updater/linux-package/linux-update-package-type', () => ({
  getLinuxPackageType: () => 'non-root',
  getLinuxRootPackageType: () => null,
  isExternallyManagedLinuxInstall: () => false
}))
vi.mock('./updater/nudges/nudge-campaign', async (original) => ({
  ...(await original<typeof NudgeCampaign>()),
  fetchNudge: fetchNudgeMock,
  shouldApplyNudge: shouldApplyNudgeMock
}))
vi.mock('./updater/releases/updater-prerelease-feed', async (original) => ({
  ...(await original<typeof PrereleaseFeed>()),
  fetchNewerReleaseTagsWithReadiness: fetchNewerReleaseTagsWithReadinessMock
}))
vi.mock('./updater/releases/updater-changelog', () => ({ fetchChangelog: async () => null }))
vi.mock('./updater/updater-lifecycle-diagnostics', () => ({ recordUpdaterLifecycle: vi.fn() }))

describe('updater startup scheduling on local builds', () => {
  let updater: UpdaterSetup

  beforeEach(async () => {
    vi.resetModules()
    vi.useFakeTimers()
    appMock.removeAllListeners()
    autoUpdaterMock.removeAllListeners()
    nativeUpdaterMock.removeAllListeners()
    powerMonitorMock.removeAllListeners()
    appMock.getVersion.mockReset().mockReturnValue('1.4.214')
    autoUpdaterMock.checkForUpdates.mockClear()
    fetchNudgeMock.mockReset().mockResolvedValue(null)
    shouldApplyNudgeMock.mockReset().mockReturnValue(false)
    fetchNewerReleaseTagsWithReadinessMock.mockClear()
    fromPartition.mockReset().mockReturnValue({
      webRequest: { onBeforeRequest: vi.fn() },
      setProxy: async () => {}
    })
    vi.spyOn(appMock, 'on')
    vi.spyOn(autoUpdaterMock, 'on')
    vi.spyOn(powerMonitorMock, 'on')

    const { applyProxyToElectronUpdaterSession } =
      await import('./updater/lifecycle/electron-updater-proxy-session')
    await applyProxyToElectronUpdaterSession({ httpProxyUrl: 'http://proxy.test:8080' })
    const setup = await import('./updater/lifecycle/updater-setup')
    updater = new setup.UpdaterSetup()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('registers resume and focus wake listeners on an official build', () => {
    updater.setupAutoUpdater(null, { getLastUpdateCheckAt: () => Date.now() })

    // Control for the local-build case below: only the version differs.
    expect(powerMonitorMock.on).toHaveBeenCalledWith('resume', expect.any(Function))
    expect(appMock.on).toHaveBeenCalledWith('browser-window-focus', expect.any(Function))
  })

  it('keeps the campaign poll but skips background update checks on a hand-packaged local build', async () => {
    appMock.getVersion.mockReturnValue(LOCAL_BUILD_VERSION)
    fetchNudgeMock.mockResolvedValue({ id: 'campaign-1', minVersion: '1.0.0' })
    shouldApplyNudgeMock.mockReturnValue(true)

    updater.setupAutoUpdater(null, {
      getLastUpdateCheckAt: () => Date.now() - 25 * 60 * 60 * 1000
    })
    await vi.advanceTimersByTimeAsync(48 * 60 * 60 * 1000)

    expect(autoUpdaterMock.on).toHaveBeenCalled()
    // The campaign feed also carries rollout flags and kill switches, so it keeps polling.
    expect(fetchNudgeMock).toHaveBeenCalled()
    // Even an applicable nudge must not check, download or offer the release build.
    expect(autoUpdaterMock.checkForUpdates).not.toHaveBeenCalled()
  })

  it('still runs an explicit menu check on a hand-packaged local build', async () => {
    appMock.getVersion.mockReturnValue(LOCAL_BUILD_VERSION)

    updater.setupAutoUpdater(null, { getLastUpdateCheckAt: () => Date.now() })
    expect(autoUpdaterMock.checkForUpdates).not.toHaveBeenCalled()

    updater.checkForUpdatesFromMenu()

    await vi.waitFor(() => {
      expect(autoUpdaterMock.checkForUpdates).toHaveBeenCalledTimes(1)
    })
  })
})
