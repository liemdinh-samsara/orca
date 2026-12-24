import { describe, expect, it, vi } from 'vitest'
import { getDefaultSettings } from '../../shared/orca-profiles/constants'
import type { AwakeBlockerType } from './electron-awake-blocker'
import { AgentAwakeService } from './agent-awake-service'
import type { AgentAwakeStatus } from './agent-awake-status-lease'

// Fork guard (PR #3): with default settings, keep-awake holds the computer, never the display.
// Linux is left out on purpose: upstream holds the display there only when logind cannot hold sleep.

const working: AgentAwakeStatus = {
  paneKey: 'pane-1',
  state: 'working',
  receivedAt: 1_000,
  observedInCurrentRuntime: true
}

function createService(platform: 'darwin' | 'win32', caffeinateFlags: string[][]) {
  const blockerTypes: AwakeBlockerType[] = []
  const failing = { start: vi.fn(() => false), stop: vi.fn(), dispose: vi.fn() }
  const service = new AgentAwakeService({
    blocker: {
      start: (type) => {
        blockerTypes.push(type)
        return blockerTypes.length
      },
      stop: vi.fn(),
      isStarted: () => true
    },
    linuxAssertion: failing,
    windowsAssertion: failing,
    // Caffeinate always fails here so the Electron fallback runs too.
    macosAssertion: {
      start: (_reason: string, keepScreenOn: boolean) => {
        caffeinateFlags.push(keepScreenOn ? ['-d', '-i', '-s'] : ['-i', '-s'])
        return false
      },
      stop: vi.fn(),
      dispose: vi.fn()
    },
    logger: { debug: vi.fn(), warn: vi.fn() },
    now: () => 1_000,
    platform,
    powerMonitor: null
  })
  return { service, blockerTypes }
}

describe('keep-awake never holds the display by default', () => {
  it('ships Keep screen on turned off', () => {
    expect(getDefaultSettings('/home/me').keepScreenOn).toBe(false)
  })

  it.each(['darwin', 'win32'] as const)(
    'asks only for system sleep in every mode (%s)',
    (platform) => {
      const caffeinateFlags: string[][] = []
      const { service, blockerTypes } = createService(platform, caffeinateFlags)

      service.setMode('on')
      service.setMode('auto')
      service.setStatuses([working])
      service.applySettings({ mode: 'on', keepScreenOn: false })

      expect(blockerTypes.length).toBeGreaterThan(0)
      expect(blockerTypes).not.toContain('prevent-display-sleep')
      expect(caffeinateFlags.length).toBeGreaterThan(0)
      expect(caffeinateFlags.flat()).not.toContain('-d')
      service.dispose()
    }
  )
})
