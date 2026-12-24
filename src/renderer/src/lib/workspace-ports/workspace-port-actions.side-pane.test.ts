// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { openWorkspacePortInBrowser } from './workspace-port-actions'
import { browserUrlForPort } from './workspace-port-urls'
import type { WorkspacePort } from '../../../../shared/workspace/ports/workspace-ports'

vi.mock(import('@/lib/workspace/ownership/window-ownership-client'), async (importOriginal) => ({
  ...(await importOriginal()),
  isWorkspaceOwnedByThisWindow: () => true,
  isCurrentTabWindowWorkspace: () => true
}))
vi.mock(import('@/lib/workspace/activation/worktree-activation'), async (importOriginal) => ({
  ...(await importOriginal()),
  activateAndRevealWorkspace: () => ({ primaryTabId: null })
}))

const workspacePort: WorkspacePort = {
  kind: 'workspace',
  id: 'tcp:63468',
  bindHost: '127.0.0.1',
  connectHost: '127.0.0.1',
  port: 63468,
  protocol: 'http',
  owner: {
    worktreeId: 'repo::/workspace/app',
    repoId: 'repo',
    displayName: 'App',
    path: '/workspace/app',
    confidence: 'cwd'
  }
}

it('opens local workspace ports in an active browser side pane by default', async () => {
  const createBrowserTab = vi.fn(() => ({ id: 'browser-tab-1' }))

  await expect(
    openWorkspacePortInBrowser({
      port: workspacePort,
      runtimeTarget: { kind: 'local' },
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the local path reads only the returned tab id.
      createBrowserTab: createBrowserTab as never,
      setRemoteBrowserPageHandle: vi.fn()
    })
  ).resolves.toEqual({ ok: true })

  expect(createBrowserTab).toHaveBeenCalledExactlyOnceWith(
    'repo::/workspace/app',
    browserUrlForPort(workspacePort),
    expect.objectContaining({ activate: true, placement: 'side-pane' })
  )
})
