// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { createBrowserTabMock, storeState } = vi.hoisted(() => ({
  createBrowserTabMock: vi.fn(),
  storeState: { value: {} as Record<string, unknown> }
}))

vi.mock('@/store/index', () => ({ useAppStore: { getState: () => storeState.value } }))
vi.mock('@/lib/workspace/ownership/worktree-runtime-owner', () => ({
  runtimeEnvironmentIdOrLocalUnlessTwin: () => 'devbox-runtime'
}))
vi.mock('@/lib/browser/palette/open-client-hosted-link-beside-page', () => ({
  isClientHostedBrowserSourcePage: () => false,
  openClientHostedUrlBesideBrowserPage: vi.fn()
}))
vi.mock('@/lib/browser/navigation/visible-browser-link-target', () => ({
  findVisibleBrowserLinkTarget: () => undefined
}))
vi.mock('@/components/browser-pane/host-guest/lifecycle/browser-page-window-close', () => ({
  markBrowserPageOpenedByPage: vi.fn()
}))
vi.mock('./browser-automation-bootstrap-lease', () => ({
  acquireBrowserAutomationBootstrapLease: vi.fn()
}))

import { registerBrowserStateIpcBridge } from './browser-state-ipc-bridge'

type OpenLinkEvent = { browserPageId: string; url: string; activate?: boolean }

const noopUnsubscribe = (): void => {}

// Queries await their result; subscriptions' unsubscribes are never called during registration.
function inertBridgeResult(): Promise<undefined> {
  return Promise.resolve(undefined)
}

function captureOpenLinkHandler(): (event: OpenLinkEvent) => void {
  let handler: ((event: OpenLinkEvent) => void) | null = null
  const subscribe = inertBridgeResult
  const browserApi = new Proxy<Record<string, unknown>>(
    {
      onOpenLinkInOrcaTab: (callback: (event: OpenLinkEvent) => void) => {
        handler = callback
        return noopUnsubscribe
      }
    },
    {
      get: (target, property) =>
        typeof property === 'string' && property in target ? target[property] : subscribe
    }
  )
  const api = new Proxy<Record<string, unknown>>(
    { browser: browserApi },
    {
      get: (target, property) =>
        typeof property === 'string' && property in target
          ? target[property]
          : new Proxy({}, { get: () => subscribe })
    }
  )
  vi.stubGlobal('api', api)

  registerBrowserStateIpcBridge([], () => false)
  if (!handler) {
    throw new Error('Expected the bridge to subscribe to browser:open-link-in-orca-tab')
  }
  return handler
}

describe('links from desktop pages in devbox workspaces', () => {
  beforeEach(() => {
    createBrowserTabMock.mockReset()
    createBrowserTabMock.mockReturnValue({ id: 'new-tab', activePageId: 'new-page' })
  })

  // A devbox-owned workspace still draws its pinned-local pages here, so their links must open here too.
  it('opens a local page link in a server-owned workspace as a local tab', () => {
    storeState.value = {
      browserPagesByWorkspace: {
        'workspace-1': [
          {
            id: 'page-1',
            workspaceId: 'workspace-1',
            worktreeId: 'worktree-1',
            browserRuntimeEnvironmentId: null
          }
        ]
      },
      browserTabsByWorktree: {},
      unifiedTabsByWorktree: {},
      groupsByWorktree: {},
      createBrowserTab: createBrowserTabMock
    }

    captureOpenLinkHandler()({
      browserPageId: 'page-1',
      url: 'https://docs.example.com/guide',
      activate: false
    })

    expect(createBrowserTabMock).toHaveBeenCalledWith(
      'worktree-1',
      'https://docs.example.com/guide',
      expect.objectContaining({ activate: false, browserRuntimeEnvironmentId: null })
    )
  })
})
