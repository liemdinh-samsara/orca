// @vitest-environment happy-dom

import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NeedsSetupProjectHostOption } from '@/lib/workspace/creation/project-host-setup-options'

const storeMocks = vi.hoisted(() => ({ setupProjectMappedFolder: vi.fn() }))

vi.mock('@/store', () => ({
  useAppStore: (selector: (state: unknown) => unknown) => selector(storeMocks)
}))

import { useMappedProjectLocation } from './use-mapped-project-location'

const option = {
  kind: 'needs-setup',
  id: 'needs-setup:ssh:devbox',
  projectId: 'project-group:platform',
  hostId: 'ssh:devbox',
  label: 'devbox',
  detail: 'Project location not set',
  isAvailable: true,
  attention: false,
  canSetLocation: true
} satisfies NeedsSetupProjectHostOption

function renderMappedLocation() {
  const onProjectHostSetupChange = vi.fn()
  const onNestedDialogOpenChange = vi.fn()
  const openDialog = vi.fn()
  const hook = renderHook(() =>
    useMappedProjectLocation({ onProjectHostSetupChange, onNestedDialogOpenChange, openDialog })
  )
  const setLocation = async (): Promise<void> => {
    await act(async () => hook.result.current.handleSetLocation(option))
  }
  return { hook, setLocation, onProjectHostSetupChange, onNestedDialogOpenChange, openDialog }
}

// Upstream removed the composer card's set-location harness; these keep the fork's flow at the hook it calls.
describe('composer set location via the mapped project path', () => {
  beforeEach(() => {
    storeMocks.setupProjectMappedFolder.mockReset()
  })

  it('selects a ready mapped setup without opening a nested dialog', async () => {
    storeMocks.setupProjectMappedFolder.mockResolvedValue({
      status: 'ready',
      result: { setup: { id: 'setup-mapped' } }
    })
    const flow = renderMappedLocation()

    await flow.setLocation()

    expect(storeMocks.setupProjectMappedFolder).toHaveBeenCalledExactlyOnceWith({
      projectId: 'project-group:platform',
      hostId: 'ssh:devbox'
    })
    expect(flow.onProjectHostSetupChange).toHaveBeenCalledExactlyOnceWith('setup-mapped')
    expect(flow.onNestedDialogOpenChange).not.toHaveBeenCalled()
    expect(flow.openDialog).not.toHaveBeenCalled()
  })

  it('prefills the fallback dialog with a mapped path that was not found', async () => {
    storeMocks.setupProjectMappedFolder.mockResolvedValue({
      status: 'unavailable',
      reason: 'not-found',
      suggestedPath: '/home/dev/co/platform'
    })
    const flow = renderMappedLocation()

    await flow.setLocation()

    expect(flow.hook.result.current.suggestedPath).toBe('/home/dev/co/platform')
    expect(flow.openDialog).toHaveBeenCalledExactlyOnceWith(option)
    expect(flow.onNestedDialogOpenChange).toHaveBeenCalledExactlyOnceWith(true)
    expect(flow.onProjectHostSetupChange).not.toHaveBeenCalled()
  })

  it('opens the fallback dialog without a suggested path when mapped setup returns null', async () => {
    storeMocks.setupProjectMappedFolder.mockResolvedValue(null)
    const flow = renderMappedLocation()

    await flow.setLocation()

    expect(flow.hook.result.current.suggestedPath).toBeNull()
    expect(flow.openDialog).toHaveBeenCalledExactlyOnceWith(option)
    expect(flow.onNestedDialogOpenChange).toHaveBeenCalledExactlyOnceWith(true)
  })
})
