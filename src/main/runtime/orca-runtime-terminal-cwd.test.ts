import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { Repo } from '../../shared/repository/repo-types'
import { OrcaRuntimeService } from './orca-runtime'

vi.mock('electron', () => ({
  BrowserWindow: { fromId: vi.fn(() => null) },
  webContents: { fromId: vi.fn(() => null) },
  ipcMain: {
    on: vi.fn(),
    removeListener: vi.fn()
  },
  app: { getPath: vi.fn(() => '/tmp') }
}))

function stubLaunchScope(
  runtime: OrcaRuntimeService,
  path: string,
  repo: Repo | null,
  id = 'wt-1'
): void {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: this stub exposes the runtime protected launch-scope method with its actual return shape.
  const internals = runtime as unknown as {
    resolveTerminalWorkspaceLaunchScope: (selector: string) => Promise<{
      id: string
      path: string
      connectionId: string | null
      repo: Repo | null
      folderWorkspace: null
    }>
  }
  vi.spyOn(internals, 'resolveTerminalWorkspaceLaunchScope').mockResolvedValue({
    id,
    path,
    connectionId: null,
    repo,
    folderWorkspace: null
  })
}

describe('project start folder terminal startup', () => {
  const directories: string[] = []
  afterEach(() => {
    for (const path of directories.splice(0)) {
      rmSync(path, { recursive: true, force: true })
    }
  })

  it.each([
    { exists: true, requested: undefined, expected: 'start' },
    { exists: false, requested: undefined, expected: 'root' },
    { exists: true, requested: 'explicit', expected: 'explicit' }
  ])(
    'uses $expected cwd (start folder exists=$exists)',
    async ({ exists, requested, expected }) => {
      const path = mkdtempSync(join(tmpdir(), 'orca-start-cwd-'))
      directories.push(path)
      const startPath = join(path, 'packages', 'web')
      if (exists) {
        mkdirSync(startPath, { recursive: true })
      }
      const repo: Repo = {
        id: 'repo-1',
        path,
        displayName: 'app',
        badgeColor: 'blue',
        addedAt: 0,
        kind: 'git',
        workspaceStartPath: 'packages/web'
      }
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: this spawn uses only optional project resolution and settings on the store.
      const runtime = new OrcaRuntimeService({
        getProjects: () => [],
        getSettings: () => ({})
      } as never)
      stubLaunchScope(runtime, path, repo)
      const spawn = vi.fn().mockResolvedValue({ id: 'pty-1' })
      runtime.setPtyController({
        spawn,
        write: () => true,
        kill: () => true,
        getForegroundProcess: async () => null
      })
      const requestedCwd = requested ? join(path, requested) : undefined

      await runtime.createTerminal('id:wt-1', requestedCwd ? { cwd: requestedCwd } : {})

      expect(spawn).toHaveBeenCalledWith(
        expect.objectContaining({
          cwd: expected === 'start' ? startPath : expected === 'root' ? path : requestedCwd,
          worktreeId: 'wt-1'
        })
      )
    }
  )
})

// Upstream moved background agent launches (automations) from the renderer into this runtime path.
describe('launched agent terminals start in the project start folder', () => {
  const directories: string[] = []
  afterEach(() => {
    for (const path of directories.splice(0)) {
      rmSync(path, { recursive: true, force: true })
    }
  })

  it.each([
    ['a git worktree', ''],
    ['an in-place workspace instance', '::workspace:123e4567-e89b-12d3-a456-426614174000']
  ])("spawns the agent PTY in the project's start folder for %s", async (_label, suffix) => {
    const root = mkdtempSync(join(tmpdir(), 'orca-agent-start-cwd-'))
    directories.push(root)
    const path = join(root, 'worktree')
    const startPath = join(path, 'services', 'api')
    mkdirSync(startPath, { recursive: true })
    const repo: Repo = {
      id: 'repo-1',
      path: root,
      displayName: 'app',
      badgeColor: 'blue',
      addedAt: 0,
      kind: 'git',
      workspaceStartPath: 'services/api'
    }
    const worktreeId = `repo-1::${path}${suffix}`
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: this launch uses only repo lookup, project resolution and settings on the store.
    const runtime = new OrcaRuntimeService({
      getRepos: () => [repo],
      getRepo: () => repo,
      getProjects: () => [],
      getSettings: () => ({})
    } as never)
    stubLaunchScope(runtime, path, repo, worktreeId)
    const spawn = vi.fn().mockResolvedValue({ id: 'pty-1' })
    runtime.setPtyController({
      spawn,
      write: () => true,
      kill: () => true,
      getForegroundProcess: async () => null
    })

    await runtime.launchAgentTerminal(
      `id:${worktreeId}`,
      { agent: 'claude', prompt: '' },
      {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the launch reads only the identity and path of the resolved worktree.
        worktree: { id: worktreeId, repoId: 'repo-1', path, hostId: 'local' } as never,
        repo
      }
    )

    expect(spawn).toHaveBeenCalledWith(
      expect.objectContaining({ cwd: startPath, worktreeId })
    )
  })
})
