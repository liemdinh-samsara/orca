import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { WorktreeCreationRequest } from './pending-worktree-creation'

type ReadyToast = {
  title: string
  label: ReactNode
  onDismiss: () => void
}

const CREATION_ID = 'creation-1'

const { toasts, store } = await vi.hoisted(async () => {
  const { createStore } = await import('zustand/vanilla')
  const toasts: ReadyToast[] = []
  const store = createStore<{
    repos: Pick<Repo, 'id' | 'kind' | 'inPlaceWorkspaces'>[]
    pendingWorktreeCreations: Record<string, { phase: string }>
    activeView: 'terminal' | 'tasks'
    activeWorktreeId: string | null
    activePendingCreationId: string | null
    activeWorkspaceExecutionHostId: null
    worktreesByRepo: Record<string, never[]>
  }>(() => ({
    repos: [],
    pendingWorktreeCreations: {},
    activeView: 'terminal',
    activeWorktreeId: null,
    activePendingCreationId: null,
    activeWorkspaceExecutionHostId: null,
    worktreesByRepo: {}
  }))
  return { toasts, store }
})

vi.mock('sonner', () => ({
  toast: {
    dismiss: vi.fn(),
    success: (title: string, options: { action: { label: ReactNode }; onDismiss: () => void }) => {
      toasts.push({ title, label: options.action.label, onDismiss: options.onDismiss })
      return toasts.length
    }
  }
}))

vi.mock('@/store/index', () => ({ useAppStore: store }))

vi.mock('@/lib/workspace/activation/worktree-activation', () => ({
  activateAndRevealWorkspace: vi.fn()
}))

import { showWorktreeCreationReadyToast } from './worktree-creation-ready-toast'

const worktree = {
  id: 'repo-1::/workspace/feature',
  repoId: 'repo-1',
  displayName: 'Feature',
  branch: 'refs/heads/feature',
  path: '/workspace/feature',
  hostId: 'local' as const
}
const request: WorktreeCreationRequest = {
  repoId: 'repo-1',
  name: 'feature',
  setupDecision: 'inherit',
  agent: null,
  pendingFirstAgentMessageRename: false,
  note: '',
  startupPlan: null,
  quickPrompt: '',
  quickTelemetry: null
}

function showReadyToast(repo: Pick<Repo, 'id' | 'kind' | 'inPlaceWorkspaces'>): ReadyToast {
  store.setState({
    repos: [repo],
    pendingWorktreeCreations: { [CREATION_ID]: { phase: 'creating' } }
  })
  showWorktreeCreationReadyToast(worktree, undefined, CREATION_ID, request)
  expect(toasts).toHaveLength(1)
  return toasts[0]!
}

beforeEach(() => {
  for (const entry of toasts) {
    entry.onDismiss()
  }
  toasts.length = 0
})

describe('showWorktreeCreationReadyToast for in-place workspaces', () => {
  it('names an in-place git repo workspace a workspace, not a worktree', () => {
    const toast = showReadyToast({ id: 'repo-1', kind: 'git', inPlaceWorkspaces: true })

    expect(toast.title).toBe('Workspace Feature is ready')
    const label = renderToStaticMarkup(<>{toast.label}</>)
    expect(label).toContain('Go to workspace')
    expect(label).not.toContain('Go to worktree')
  })

  it('keeps the worktree wording for a git repo with in-place workspaces switched off', () => {
    const toast = showReadyToast({ id: 'repo-1', kind: 'git', inPlaceWorkspaces: false })

    expect(toast.title).toBe('Worktree Feature is ready')
    expect(renderToStaticMarkup(<>{toast.label}</>)).toContain('Go to worktree')
  })
})
