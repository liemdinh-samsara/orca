// @vitest-environment happy-dom
import type { ReactNode } from 'react'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store/index'
import { ConfirmationDialogProvider } from '../dismiss/confirmation/confirmation-dialog'
import type { TabBarProps } from '../tab-bar/tab-bar-props'
import TabGroupPanel from './TabGroupPanel'

vi.mock('../tab-bar/TabBar', () => ({
  default: ({ orientation }: TabBarProps) => (
    <div data-testid="tab-bar" data-orientation={orientation} />
  )
}))
vi.mock('../tab-bar/quick-commands/TabBarQuickCommandsButton', () => ({
  TabBarQuickCommandsButton: () => null
}))
vi.mock('../native-chat/pane/actions/use-native-chat-quick-commands-menu', () => ({
  useNativeChatQuickCommandsMenu: () => ({ menu: null, dialog: null })
}))
vi.mock('../tab-bar/pane-actions/tab-window-menu-model', () => ({
  useTabWindowMenuModel: () => null
}))
vi.mock('@/components/ui/tooltip', () => ({
  Tooltip: ({ children }: { children: ReactNode }) => children,
  TooltipTrigger: ({ children }: { children: ReactNode }) => children,
  TooltipContent: () => null
}))

const WORKTREE_ID = 'wt-1'
const GROUP_ID = 'group-1'

function seedGroup(tabStripOrientation?: 'horizontal' | 'vertical'): void {
  useAppStore.setState({
    groupsByWorktree: {
      [WORKTREE_ID]: [
        {
          id: GROUP_ID,
          worktreeId: WORKTREE_ID,
          activeTabId: null,
          tabOrder: [],
          ...(tabStripOrientation ? { tabStripOrientation } : {})
        }
      ]
    }
  })
}

function panel({
  isFocused = true,
  hasSplitGroups = true
}: { isFocused?: boolean; hasSplitGroups?: boolean } = {}) {
  return (
    <ConfirmationDialogProvider>
      <TabGroupPanel
        groupId={GROUP_ID}
        worktreeId={WORKTREE_ID}
        isVisible
        isFocused={isFocused}
        hasSplitGroups={hasSplitGroups}
        reserveClosedExplorerToggleSpace={false}
        reserveCollapsedSidebarHeaderSpace={false}
      />
    </ConfirmationDialogProvider>
  )
}

function body(view: ReturnType<typeof render>): Element | null {
  return view.container.querySelector('[data-tab-group-body-id]')
}

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('TabGroupPanel strip orientation', () => {
  it('renders the orientation toggle only for the focused group', () => {
    seedGroup('vertical')
    const view = render(panel())
    expect(view.getByRole('button', { name: 'Show tabs on top' })).toBeTruthy()
    view.rerender(panel({ isFocused: false }))
    expect(view.queryByRole('button', { name: /Show tabs/ })).toBeNull()
  })

  it('moves the tabs into a side column and offsets the body when vertical', () => {
    seedGroup('vertical')
    const view = render(panel())
    const column = view.container.querySelector('[data-tab-side-column]')
    const tabBar = view.getByTestId('tab-bar')
    expect(tabBar.getAttribute('data-orientation')).toBe('vertical')
    expect(column?.contains(tabBar)).toBe(true)
    expect(body(view)?.classList.contains('ml-52')).toBe(true)
    // Why: split geometry reads the body's parent as the panel.
    expect(body(view)?.parentElement).toBe(column?.parentElement)
  })

  it('keeps the tabs in the strip when horizontal and toggles to the side', () => {
    seedGroup()
    const view = render(panel())
    expect(view.getByTestId('tab-bar').getAttribute('data-orientation')).toBe('horizontal')
    expect(view.container.querySelector('[data-tab-side-column]')).toBeNull()
    expect(body(view)?.classList.contains('ml-52')).toBe(false)

    act(() => {
      fireEvent.click(view.getByRole('button', { name: 'Show tabs on the side' }))
    })
    expect(useAppStore.getState().groupsByWorktree[WORKTREE_ID][0].tabStripOrientation).toBe(
      'vertical'
    )
    expect(view.getByTestId('tab-bar').getAttribute('data-orientation')).toBe('vertical')
    expect(body(view)?.classList.contains('ml-52')).toBe(true)
  })

  it('keeps Pane Actions on unfocused splits and wires closing the pane', async () => {
    seedGroup('vertical')
    const closeEmptyGroup = vi.fn(() => true)
    useAppStore.setState({ closeEmptyGroup })
    const view = render(panel({ hasSplitGroups: false }))
    expect(view.queryByRole('button', { name: 'Pane Actions' })).toBeNull()
    // Why: unfocused splits keep their (dimmed) pane actions; only the orientation toggle is focus-only.
    view.rerender(panel({ isFocused: false }))
    expect(view.getByRole('button', { name: 'Pane Actions' })).toBeTruthy()
    expect(view.queryByRole('button', { name: /Show tabs/ })).toBeNull()
    view.rerender(panel())
    const trigger = view.getByRole('button', { name: 'Pane Actions' })
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: 'mouse' })
    fireEvent.click(trigger)
    fireEvent.click(await view.findByRole('menuitem', { name: 'Close split pane' }))
    expect(closeEmptyGroup).toHaveBeenCalledWith(WORKTREE_ID, GROUP_ID)
  })
})
