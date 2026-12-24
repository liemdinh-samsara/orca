// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { DndContext } from '@dnd-kit/core'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '../ui/tooltip'
import { ConfirmationDialogProvider } from '../dismiss/confirmation/confirmation-dialog'
import { useAppStore } from '@/store/index'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../shared/worktree/types'
import TabBar from './TabBar'

const { openLocalTerminal } = vi.hoisted(() => ({
  openLocalTerminal: vi.fn(async (_worktreeId: string) => {})
}))
vi.mock('@/lib/local-terminal-for-remote-workspace', () => ({
  openLocalTerminalForRemoteWorkspace: openLocalTerminal
}))

const GROUP_ID = 'group-1'

// The bar's bridge reads never answer, and its listeners never hear anything.
function bridge(): unknown {
  const pending = new Promise<never>(() => {})
  const namespace = (): unknown =>
    new Proxy(
      {},
      {
        get: (_target, key) =>
          typeof key !== 'string'
            ? undefined
            : /^on[A-Z]/.test(key)
              ? () => () => {}
              : () => pending
      }
    )
  return new Proxy(
    {},
    { get: (_target, key) => (typeof key === 'string' ? namespace() : undefined) }
  )
}

function repo(id: string, connectionId: string | null): Repo {
  return {
    id,
    path: `/${id}`,
    displayName: id,
    badgeColor: '#000',
    addedAt: 1,
    kind: 'git',
    connectionId
  }
}

function worktree(id: string, repoId: string): Worktree {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: host resolution reads only id, repoId and hostId.
  return { id, repoId } as Worktree
}

// The + menu's body is a lazy chunk; load it once so a cold transform is not charged to the first open.
beforeAll(async () => {
  await import('./create-menu/TabBarNewTabMenuContent')
})

beforeEach(() => {
  openLocalTerminal.mockClear()
  vi.stubGlobal('api', bridge())
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
  )
  useAppStore.setState({
    repos: [repo('repo-ssh', 'ssh-1'), repo('repo-local', null)],
    worktreesByRepo: {
      'repo-ssh': [worktree('repo-ssh::/remote', 'repo-ssh')],
      'repo-local': [worktree('repo-local::/local', 'repo-local')]
    }
  })
})

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(window, '__ORCA_WEB_CLIENT__')
  vi.unstubAllGlobals()
})

async function openMenu(worktreeId: string) {
  useAppStore.setState({
    activeWorktreeId: worktreeId,
    activeGroupIdByWorktree: { [worktreeId]: GROUP_ID }
  })
  const noop = (): void => {}
  const view = render(
    <TooltipProvider>
      <ConfirmationDialogProvider>
        <DndContext>
          <TabBar
            tabs={[]}
            activeTabId={null}
            activeTabType="terminal"
            worktreeId={worktreeId}
            groupId={GROUP_ID}
            groupActiveTabId={null}
            expandedPaneByTabId={{}}
            onActivate={noop}
            onClose={noop}
            onCloseOthers={noop}
            onCloseToRight={noop}
            onCloseToLeft={noop}
            onNewTerminalTab={noop}
            onNewBrowserTab={noop}
            onSetCustomTitle={noop}
            onSetTabColor={noop}
            onTogglePaneExpand={noop}
          />
        </DndContext>
      </ConfirmationDialogProvider>
    </TooltipProvider>
  )
  const trigger = view.baseElement.querySelector('[data-contextual-tour-target="tab-create-menu"]')!
  await act(async () => {
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false })
    fireEvent.click(trigger)
  })
  await vi.waitFor(() =>
    expect(view.baseElement.querySelector('[data-create-row-item]')).not.toBeNull()
  )
  const rowIds = [...view.baseElement.querySelectorAll('[data-create-row-item]')].map((node) =>
    node.getAttribute('data-create-row-item')
  )
  return { view, rowIds }
}

describe('TabBar local terminal entry', () => {
  it('offers a terminal on this computer from an SSH workspace', async () => {
    const { view, rowIds } = await openMenu('repo-ssh::/remote')
    expect(rowIds).toContain('local-terminal')
    expect(rowIds.indexOf('local-terminal')).toBe(rowIds.indexOf('terminal') + 1)

    fireEvent.click(view.baseElement.querySelector('[data-create-row-item="local-terminal"]')!)
    expect(openLocalTerminal).toHaveBeenCalledWith('repo-ssh::/remote')
  })

  it('omits the local entry for an SSH workspace in the web client', async () => {
    Reflect.set(window, '__ORCA_WEB_CLIENT__', true)
    const { rowIds } = await openMenu('repo-ssh::/remote')
    expect(rowIds).not.toContain('local-terminal')
    expect(rowIds).toContain('terminal')
    expect(openLocalTerminal).not.toHaveBeenCalled()
  })

  it('leaves the entry out where terminals already run locally', async () => {
    const { rowIds } = await openMenu('repo-local::/local')
    expect(rowIds).not.toContain('local-terminal')
    expect(rowIds).toContain('terminal')
  })
})
