// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { DndContext } from '@dnd-kit/core'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '../ui/tooltip'
import { ConfirmationDialogProvider } from '../dismiss/confirmation/confirmation-dialog'
import { useAppStore } from '@/store/index'
import type { ClientHostedBrowserRow } from '../../../../shared/browser/client-hosting/client-hosted-browser-rows'
import type { TerminalTab } from '../../../../shared/workspace-layout/terminal-tab-types'
import type { TabBarProps } from './tab-bar-props'
import TabBar from './TabBar'

const WORKTREE_ID = 'wt-local'
const GROUP_ID = 'group-1'

const terminal: TerminalTab = {
  id: 'terminal-1',
  ptyId: null,
  worktreeId: WORKTREE_ID,
  title: 'Terminal',
  customTitle: null,
  color: null,
  sortOrder: 0,
  createdAt: 0
}
const browserRow: ClientHostedBrowserRow = {
  browserPageId: 'page-1',
  worktreeId: WORKTREE_ID,
  url: 'https://example.com',
  title: 'Client page',
  loading: false,
  browserHostClientId: 'client-1',
  hostDeviceName: 'Laptop',
  hostAbsent: false
}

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

// The + menu's body is a lazy chunk; load it once so a cold transform is not charged to the first open.
beforeAll(async () => {
  await import('./create-menu/TabBarNewTabMenuContent')
})

beforeEach(() => {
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
    activeWorktreeId: WORKTREE_ID,
    activeGroupIdByWorktree: { [WORKTREE_ID]: GROUP_ID }
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function renderTabBar(overrides: Partial<TabBarProps> = {}) {
  const noop = (): void => {}
  return render(
    <TooltipProvider>
      <ConfirmationDialogProvider>
        <DndContext>
          <TabBar
            tabs={[terminal]}
            activeTabId={terminal.id}
            activeTabType="terminal"
            worktreeId={WORKTREE_ID}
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
            {...overrides}
          />
        </DndContext>
      </ConfirmationDialogProvider>
    </TooltipProvider>
  )
}

describe('TabBar strip orientation', () => {
  it.each(['vertical', 'horizontal'] as const)(
    'uses the shared create menu in %s orientation',
    async (orientation) => {
      const onNewTerminalTab = vi.fn()
      const view = renderTabBar({ orientation, onNewTerminalTab })
      const triggers = view.baseElement.querySelectorAll(
        '[data-contextual-tour-target="tab-create-menu"]'
      )
      expect(triggers).toHaveLength(1)
      const trigger = triggers[0]
      if (orientation === 'vertical') {
        expect(trigger.classList.contains('w-full')).toBe(true)
        expect(trigger.textContent).toContain('New tab')
      }
      await act(async () => {
        fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false })
        fireEvent.click(trigger)
      })
      await vi.waitFor(() =>
        expect(view.baseElement.querySelector('[data-create-row-item="terminal"]')).not.toBeNull()
      )
      fireEvent.click(view.baseElement.querySelector('[data-create-row-item="terminal"]')!)
      expect(onNewTerminalTab).toHaveBeenCalledOnce()
    }
  )

  it('wraps rows in a vertical list without horizontal scroll controls', () => {
    const view = renderTabBar({ orientation: 'vertical' })
    const strips = view.container.querySelectorAll('.vertical-tab-strip')
    expect(strips).toHaveLength(1)
    expect(strips[0].querySelectorAll(`[data-tab-strip-slot="${terminal.id}"]`)).toHaveLength(1)
    expect(view.queryByRole('button', { name: 'Scroll tabs left' })).toBeNull()
    expect(view.queryByRole('button', { name: 'Scroll tabs right' })).toBeNull()
  })

  it.each([undefined, 'horizontal'] as const)(
    'keeps the horizontal strip for %s',
    (orientation) => {
      const view = renderTabBar({ orientation })
      expect(view.container.querySelector('.vertical-tab-strip')).toBeNull()
      expect(
        view.container.querySelectorAll(`[data-tab-strip-slot="${terminal.id}"]`)
      ).toHaveLength(1)
    }
  )

  it('appends client-hosted browser rows inside the vertical list after real tabs', () => {
    const view = renderTabBar({ orientation: 'vertical', clientHostedBrowserRows: [browserRow] })
    const strip = view.container.querySelector('.vertical-tab-strip')
    const slots = [...(strip?.querySelectorAll('[data-tab-strip-slot]') ?? [])]
    const isClientHosted = (slot: Element): boolean =>
      slot.matches('[data-client-hosted-browser-row-id]') ||
      slot.querySelector('[data-client-hosted-browser-row-id]') !== null
    expect(slots.map((slot) => (isClientHosted(slot) ? 'client-hosted' : 'tab'))).toEqual([
      'tab',
      'client-hosted'
    ])
  })
})
