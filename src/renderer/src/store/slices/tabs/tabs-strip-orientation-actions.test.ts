import { beforeEach, describe, expect, it } from 'vitest'
import { createTestStore } from '../../testing/app-store-test-fixture'
import { makeTabGroup } from './tab-group.test-fixture'

const WT = 'repo1::/tmp/feature'

describe('setTabGroupStripOrientation', () => {
  let store: ReturnType<typeof createTestStore>

  beforeEach(() => {
    store = createTestStore()
    // Why seeded: the action only rewrites groupsByWorktree, so tab creation through main is not needed.
    store.setState({
      groupsByWorktree: {
        [WT]: [
          makeTabGroup({ id: 'group-1', worktreeId: WT, activeTabId: 't1', tabOrder: ['t1'] }),
          makeTabGroup({ id: 'group-2', worktreeId: WT, activeTabId: 't2', tabOrder: ['t2'] })
        ]
      }
    })
  })

  function group(groupId: string) {
    return store.getState().groupsByWorktree[WT].find((entry) => entry.id === groupId)
  }

  it('sets vertical then explicit horizontal on the target group', () => {
    store.getState().setTabGroupStripOrientation(WT, 'group-1', 'vertical')
    expect(group('group-1')?.tabStripOrientation).toBe('vertical')

    store.getState().setTabGroupStripOrientation(WT, 'group-1', 'horizontal')
    expect(group('group-1')?.tabStripOrientation).toBe('horizontal')
  })

  it.each(['horizontal', 'vertical'] as const)(
    'keeps state identity when already %s',
    (orientation) => {
      store.getState().setTabGroupStripOrientation(WT, 'group-1', orientation)
      const before = store.getState()
      store.getState().setTabGroupStripOrientation(WT, 'group-1', orientation)
      expect(store.getState()).toBe(before)
      expect(store.getState().groupsByWorktree).toBe(before.groupsByWorktree)
    }
  )

  it('keeps state identity for an unknown group', () => {
    const before = store.getState()
    store.getState().setTabGroupStripOrientation(WT, 'missing-group', 'vertical')
    expect(store.getState()).toBe(before)
    expect(store.getState().groupsByWorktree).toBe(before.groupsByWorktree)
  })

  it('leaves a sibling split group untouched', () => {
    store.getState().setTabGroupStripOrientation(WT, 'group-2', 'vertical')
    const sibling = group('group-2')

    store.getState().setTabGroupStripOrientation(WT, 'group-1', 'vertical')
    store.getState().setTabGroupStripOrientation(WT, 'group-1', 'horizontal')
    expect(group('group-2')).toBe(sibling)
    expect(sibling?.tabStripOrientation).toBe('vertical')
  })
})
