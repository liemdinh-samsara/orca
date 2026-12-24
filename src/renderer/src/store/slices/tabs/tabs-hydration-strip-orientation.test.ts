import { describe, expect, it } from 'vitest'
import { getDefaultWorkspaceSession } from '../../../../../shared/orca-profiles/constants'
import { buildHydratedTabState } from './tabs-hydration'
import { makeTabGroup, makeUnifiedTab } from './tab-group.test-fixture'

describe('buildHydratedTabState strip orientation', () => {
  it('keeps the persisted vertical strip orientation on a hydrated group', () => {
    const result = buildHydratedTabState(
      {
        ...getDefaultWorkspaceSession(),
        unifiedTabs: { w1: [makeUnifiedTab({ id: 't1', worktreeId: 'w1', groupId: 'g1' })] },
        tabGroups: {
          w1: [
            makeTabGroup({
              id: 'g1',
              worktreeId: 'w1',
              activeTabId: 't1',
              tabOrder: ['t1'],
              tabStripOrientation: 'vertical'
            })
          ]
        }
      },
      new Set(['w1'])
    )
    expect(result.groupsByWorktree.w1[0]).toMatchObject({
      id: 'g1',
      tabStripOrientation: 'vertical'
    })
  })
})
