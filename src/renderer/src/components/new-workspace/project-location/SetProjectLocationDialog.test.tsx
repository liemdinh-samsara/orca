// @vitest-environment happy-dom

import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NeedsSetupProjectHostOption } from '@/lib/workspace/creation/project-host-setup-options'

const storeMocks = vi.hoisted(() => ({
  setupProjectExistingFolder: vi.fn(),
  setupProjectClone: vi.fn()
}))

vi.mock('@/store/actions', () => ({
  appStoreActions: storeMocks
}))

vi.mock('@/components/sidebar/host-path-browser/RemoteFileBrowser', () => ({
  RemoteFileBrowser: ({
    targetId,
    onSelect,
    onCancel
  }: {
    targetId?: string
    onSelect: (path: string) => void
    onCancel: () => void
  }) => (
    <div data-testid="remote-file-browser" data-target={targetId ?? ''}>
      <button type="button" onClick={() => onSelect('/remote/orca')}>
        Select remote folder
      </button>
      <button type="button" onClick={onCancel}>
        Cancel browse
      </button>
    </div>
  )
}))

import { SetProjectLocationDialog } from './SetProjectLocationDialog'

const option: NeedsSetupProjectHostOption = {
  kind: 'needs-setup',
  id: 'needs-setup:ssh:openclaw',
  projectId: 'project-orca',
  hostId: 'ssh:openclaw',
  label: 'openclaw',
  detail: 'Project location not set',
  isAvailable: true,
  attention: false,
  canSetLocation: true
}

function renderDialog(
  overrides: Partial<ComponentProps<typeof SetProjectLocationDialog>> = {}
): ReturnType<typeof userEvent.setup> {
  const user = userEvent.setup()
  render(
    <SetProjectLocationDialog
      option={option}
      projectName="orca"
      projectKind="git"
      defaultCloneUrl="git@github.com:stablyai/orca.git"
      onClose={vi.fn()}
      onReady={vi.fn()}
      {...overrides}
    />
  )
  return user
}

afterEach(() => {
  cleanup()
})

describe('SetProjectLocationDialog suggested path', () => {
  it('opens the existing-folder form at the suggested path with the missing-path notice', () => {
    renderDialog({ suggestedPath: '/home/dev/co/orca' })

    expect(screen.getByPlaceholderText('/path/to/project/on/host').getAttribute('value')).toBe(
      '/home/dev/co/orca'
    )
    expect(screen.getByRole('button', { name: 'Set location' })).toBeTruthy()
    expect(
      screen.getByText(
        'Nothing was found at the matching path on openclaw. Check the path or browse for the project.'
      )
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Clone from URL/ })).toBeNull()
  })

  it('starts with the location choices and no missing-path notice without a suggestion', async () => {
    const user = renderDialog()

    expect(screen.getByRole('button', { name: /Browse folder/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Clone from URL/ })).toBeTruthy()
    expect(screen.queryByPlaceholderText('/path/to/project/on/host')).toBeNull()
    expect(screen.queryByText(/Nothing was found at the matching path/)).toBeNull()

    await user.click(screen.getByRole('button', { name: /Browse folder/ }))

    expect(screen.getByPlaceholderText('/path/to/project/on/host').getAttribute('value')).toBe('')
    expect(screen.queryByText(/Nothing was found at the matching path/)).toBeNull()
  })

  it('resets an edited path when the suggestion changes for the same host option', async () => {
    const props = {
      option,
      projectName: 'orca',
      projectKind: 'git' as const,
      defaultCloneUrl: '',
      onClose: vi.fn(),
      onReady: vi.fn()
    }
    const { rerender } = render(
      <SetProjectLocationDialog {...props} suggestedPath="/home/dev/co/orca" />
    )
    const user = userEvent.setup()
    const input = screen.getByPlaceholderText('/path/to/project/on/host')
    await user.clear(input)
    await user.type(input, '/my/custom/path')
    expect(input.getAttribute('value')).toBe('/my/custom/path')

    rerender(<SetProjectLocationDialog {...props} suggestedPath="/data/co/orca" />)

    expect(screen.getByPlaceholderText('/path/to/project/on/host').getAttribute('value')).toBe(
      '/data/co/orca'
    )
  })
})
