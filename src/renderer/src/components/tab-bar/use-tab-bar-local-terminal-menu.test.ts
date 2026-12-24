// @vitest-environment happy-dom
import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildTabCreateMenuOptions } from './create-menu/tab-create-menu-options'
import type { TabBarCreateMenuController } from './create-menu/tab-bar-create-menu-contract'
import { useTabBarLocalTerminalMenu } from './use-tab-bar-local-terminal-menu'

const mocks = vi.hoisted(() => ({
  openLocalTerminal: vi.fn(),
  toastError: vi.fn(),
  state: { repos: [] as { id: string; connectionId: string | null }[] }
}))
vi.mock('../../store', () => ({
  useAppStore: <T>(selector: (state: object) => T): T =>
    selector({
      ...mocks.state,
      worktreesByRepo: { repo: [{ id: 'repo::remote', repoId: 'repo' }] },
      folderWorkspaces: [],
      projectGroups: [],
      runtimeEnvironments: []
    })
}))
vi.mock('sonner', () => ({ toast: { error: mocks.toastError } }))
vi.mock('@/lib/local-terminal-for-remote-workspace', () => ({
  openLocalTerminalForRemoteWorkspace: mocks.openLocalTerminal
}))

function controller(
  options = buildTabCreateMenuOptions({
    terminalOnly: false,
    hasNewBrowser: true,
    hasNewMarkdown: true,
    hasOpenMarkdown: true,
    hasSimulator: true,
    simulatorIsGoTo: false
  })
): TabBarCreateMenuController {
  return {
    agentMenu: { state: 'loading', placeholderCount: 0 },
    agentPickerInventory: { getSnapshot: () => [], subscribe: () => () => {} },
    selectPickerAgent: vi.fn(),
    launchAgentRow: vi.fn(),
    createMenuOptions: options,
    setCreateMenuQuery: vi.fn(),
    windowsShellEntries: undefined,
    shellLaunchTarget: (shell) => shell,
    handleSelectCreateMenuOption: vi.fn(),
    launchAgentFromNewTabEntry: vi.fn(),
    showStaticCreateMenuItems: true
  }
}

function renderMenu(base: TabBarCreateMenuController, terminalOnly = false) {
  return renderHook(() =>
    useTabBarLocalTerminalMenu(base, { worktreeId: 'repo::remote', terminalOnly })
  ).result.current
}

describe('useTabBarLocalTerminalMenu', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.openLocalTerminal.mockResolvedValue(undefined)
    mocks.state.repos = [{ id: 'repo', connectionId: 'ssh-1' }]
  })

  afterEach(() => {
    cleanup()
    Reflect.deleteProperty(window, '__ORCA_WEB_CLIENT__')
  })

  it('returns the base controller by identity for a local workspace', () => {
    mocks.state.repos = [{ id: 'repo', connectionId: null }]
    const base = controller()
    expect(renderMenu(base)).toBe(base)
  })

  it.each([false, true])('inserts after the last terminal option (shell menu: %s)', (shellMenu) => {
    const options = buildTabCreateMenuOptions({
      terminalOnly: false,
      hasNewBrowser: true,
      hasNewMarkdown: true,
      hasOpenMarkdown: true,
      hasSimulator: true,
      simulatorIsGoTo: false,
      windowsShellEntries: shellMenu
        ? [
            { label: 'PowerShell', shell: 'powershell.exe' },
            { label: 'Command Prompt', shell: 'cmd.exe' }
          ]
        : undefined
    })
    const base = controller(options)
    const result = renderMenu(base)
    const lastTerminalIndex = options.findLastIndex(
      (option) => option.kind === 'new-terminal' || option.kind === 'new-terminal-shell'
    )
    expect(result.createMenuOptions.map((option) => option.id)).toEqual([
      ...options.slice(0, lastTerminalIndex + 1).map((option) => option.id),
      'new-local-terminal',
      ...options.slice(lastTerminalIndex + 1).map((option) => option.id)
    ])
    expect(base.createMenuOptions).toBe(options)
    expect(options.some((option) => option.kind === 'new-local-terminal')).toBe(false)
    expect(result.openLocalTerminal).toEqual(expect.any(Function))
    result.openLocalTerminal?.()
    expect(mocks.openLocalTerminal).toHaveBeenCalledExactlyOnceWith('repo::remote')
  })

  it('keeps terminal-only options while exposing the local terminal callback', () => {
    const options = buildTabCreateMenuOptions({
      terminalOnly: true,
      hasNewBrowser: false,
      hasNewMarkdown: false,
      hasOpenMarkdown: false,
      hasSimulator: false,
      simulatorIsGoTo: false
    })
    const result = renderMenu(controller(options), true)
    expect(result.createMenuOptions).toBe(options)
    expect(options).toEqual([])
    result.openLocalTerminal?.()
    expect(mocks.openLocalTerminal).toHaveBeenCalledExactlyOnceWith('repo::remote')
  })

  it('routes local terminal selection separately and forwards every other menu option', () => {
    const base = controller()
    const result = renderMenu(base)
    const local = result.createMenuOptions.find((option) => option.kind === 'new-local-terminal')
    expect(local).toBeDefined()
    if (!local) {
      throw new Error('Missing local terminal option')
    }
    result.handleSelectCreateMenuOption(local)
    expect(mocks.openLocalTerminal).toHaveBeenCalledExactlyOnceWith('repo::remote')
    expect(base.handleSelectCreateMenuOption).not.toHaveBeenCalled()
    const shellAndSimulatorOptions = buildTabCreateMenuOptions({
      terminalOnly: false,
      hasNewBrowser: false,
      hasNewMarkdown: false,
      hasOpenMarkdown: false,
      hasSimulator: true,
      simulatorIsGoTo: true,
      windowsShellEntries: [{ label: 'Command Prompt', shell: 'cmd.exe' }]
    })
    const otherOptions = [...base.createMenuOptions, ...shellAndSimulatorOptions]
    for (const option of otherOptions) {
      result.handleSelectCreateMenuOption(option)
    }
    expect(vi.mocked(base.handleSelectCreateMenuOption).mock.calls).toEqual(
      otherOptions.map((option) => [option])
    )
    expect(mocks.openLocalTerminal).toHaveBeenCalledTimes(1)
  })

  it("returns the base unchanged in a teammate's shared workspace", () => {
    const base = controller()
    expect(
      renderHook(() =>
        useTabBarLocalTerminalMenu(base, {
          worktreeId: 'repo::remote',
          terminalOnly: false,
          teammateWorkspace: true
        })
      ).result.current
    ).toBe(base)
  })

  it('returns the base unchanged for an SSH workspace in the web client', () => {
    Reflect.set(window, '__ORCA_WEB_CLIENT__', true)
    const base = controller()
    expect(renderMenu(base)).toBe(base)
    expect(mocks.openLocalTerminal).not.toHaveBeenCalled()
  })

  it.each([
    new Error('Checkout is unavailable'),
    new Error(
      "Error invoking remote method 'app:getFloatingTerminalCwd': Error: Checkout is unavailable"
    )
  ])('shows the IPC error detail when opening fails: %s', async (error) => {
    mocks.openLocalTerminal.mockRejectedValueOnce(error)
    renderMenu(controller()).openLocalTerminal?.()
    await vi.waitFor(() => {
      expect(mocks.toastError).toHaveBeenCalledExactlyOnceWith('Could not open a local terminal', {
        description: 'Checkout is unavailable'
      })
    })
  })
})
