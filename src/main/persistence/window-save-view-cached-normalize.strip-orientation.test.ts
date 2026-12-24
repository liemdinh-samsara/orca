import { describe, expect, it } from 'vitest'
import { LOCAL_EXECUTION_HOST_ID } from '../../shared/execution-host/execution-host'
import { normalizeGroupsForWorkspace } from './window-save-view-cached-normalize'
import { loadWorkspaceLayout } from '../../shared/workspace-layout/persistence/workspace-layout-load'
import {
  GIT_KEY,
  addWorkspace,
  emptySession,
  leaf
} from '../../shared/workspace-layout/persistence/workspace-layout-session.test-fixture'

function storedSession() {
  return addWorkspace(emptySession(), GIT_KEY, [
    { id: 'group-a', tabs: [{ id: 'tab-a', leaves: [[leaf(1)]] }] },
    { id: 'group-b', tabs: [{ id: 'tab-b', leaves: [[leaf(2)]] }] }
  ])
}

function withOrientation() {
  const session = storedSession()
  const groups = (session.tabGroups?.[GIT_KEY] ?? []).map((group) =>
    group.id === 'group-b' ? { ...group, tabStripOrientation: 'vertical' as const } : group
  )
  return { ...session, tabGroups: { ...session.tabGroups, [GIT_KEY]: groups } }
}

function load(session: ReturnType<typeof storedSession>) {
  let next = 0
  return loadWorkspaceLayout(LOCAL_EXECUTION_HOST_ID, session, {
    mintId: () => `minted-${++next}`,
    mintLeafId: () => `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`
  })
}

// Why: main-owned saves rebuild each group's view from the cached window view; orientation must ride along.
describe('cached window view tab strip orientation', () => {
  it('keeps the orientation when main normalizes a cached window view', () => {
    const loaded = load(withOrientation())
    const workspace = loaded.layout.workspaces[GIT_KEY]
    if (!workspace) {
      throw new Error('Expected the stored workspace')
    }
    const groups = normalizeGroupsForWorkspace(workspace, loaded.desktopView.groups[GIT_KEY])
    expect(groups?.['group-b']?.tabStripOrientation).toBe('vertical')
    expect(groups?.['group-a']).not.toHaveProperty('tabStripOrientation')
  })
})
