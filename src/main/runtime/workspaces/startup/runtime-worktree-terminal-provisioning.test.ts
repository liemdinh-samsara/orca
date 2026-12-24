import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createSequencedSetupAgentCommands } from '../../../../shared/agent-launch/startup/setup-agent-sequencing'
import {
  buildObservedSetupCommand,
  createSetupCompletionScanner
} from '../../orchestration/workers/launch/setup-completion-signal'
import {
  provisionWorktreeTerminals,
  type WorktreeProvisionTerminalOptions,
  type WorktreeTerminalProvisioningHost
} from './runtime-worktree-terminal-provisioning'

// A terminal worker on a wait-for-setup repo runs setup through the sequenced wrapper; the runtime
// must still see that setup end, or stopping the worker reads it as finished and closes it mid-run.
it.skipIf(process.platform === 'win32')(
  'a wait-for-setup wrapped setup records its completion token and prints it when it ends',
  async () => {
    const directory = mkdtempSync(join(tmpdir(), 'orca-wrapped-setup-'))
    try {
      const runnerScriptPath = join(directory, 'setup.sh')
      writeFileSync(runnerScriptPath, 'echo installing\nexit 3\n')
      const sequenced = createSequencedSetupAgentCommands({
        runnerScriptPath,
        startupCommand: 'claude',
        platform: 'posix',
        completionToken: 'token-wrapped'
      })
      const created: WorktreeProvisionTerminalOptions[] = []
      const recorded = new Map<string, string>()
      await provisionWorktreeTerminals(
        {
          canSpawn: () => true,
          createTerminal: async (_selector, options) => {
            created.push(options)
            // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: provisioning reads only the handle.
            return { handle: 'term_setup' } as never
          },
          setTabTitle: async () => {},
          setTabColor: async () => {},
          getPtyId: (handle) => `pty_${handle}`,
          recordSetupCompletionToken: (ptyId, token) => recorded.set(ptyId, token)
        },
        {
          worktreeSelector: 'id:wt',
          worktreeId: 'wt',
          worktreePath: directory,
          setup: { runnerScriptPath, envVars: sequenced.setupEnv ?? {}, waitForAgentStartup: true },
          hasStartupTerminal: true,
          primaryTerminalHandle: 'term_agent',
          setupCommandPlatform: 'posix',
          observeSetupCompletion: true,
          wrappedSetup: { command: sequenced.setupCommand, completionToken: 'token-wrapped' }
        }
      )
      expect(recorded.get('pty_term_setup')).toBe('token-wrapped')
      const setup = created.find((options) => options.command === sequenced.setupCommand)!
      const output = execFileSync('bash', ['-c', `${setup.command} || true`], {
        env: { ...process.env, ...setup.env },
        encoding: 'utf8'
      })
      let exitCode: number | null = null
      createSetupCompletionScanner('token-wrapped', (code) => {
        exitCode = code
      }).scan(output)
      expect(exitCode).toBe(3)
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  }
)

it.skipIf(process.platform === 'win32')(
  'tracked setup and its gated agent keep the terminal PATH',
  () => {
    const directory = mkdtempSync(join(tmpdir(), 'orca-tracked-setup-path-'))
    try {
      for (const source of ['terminal', 'profile']) {
        mkdirSync(join(directory, source))
        writeFileSync(join(directory, source, 'tool'), `#!/bin/sh\necho ${source}\n`)
        chmodSync(join(directory, source, 'tool'), 0o755)
      }
      writeFileSync(
        join(directory, '.bash_profile'),
        `export PATH="${join(directory, 'profile')}:$PATH"\n`
      )
      const runnerScriptPath = join(directory, 'setup.sh')
      writeFileSync(runnerScriptPath, 'echo "setup:$(tool)"\n')
      const run = (command: string, env?: Record<string, string>): string =>
        execFileSync('bash', ['-c', command], {
          env: {
            ...process.env,
            HOME: directory,
            PATH: `${join(directory, 'terminal')}:${process.env.PATH}`,
            ...env
          },
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore']
        })
      const sequenced = createSequencedSetupAgentCommands({
        runnerScriptPath,
        startupCommand: 'echo "agent:$(tool)"',
        platform: 'posix'
      })

      expect(run(buildObservedSetupCommand(runnerScriptPath, 'posix', 'token').command)).toContain(
        'setup:terminal'
      )
      expect(run(sequenced.setupCommand, sequenced.setupEnv)).toContain('setup:terminal')
      expect(run(sequenced.startupCommand, sequenced.startupEnv)).toContain('agent:terminal')
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  }
)

function fakeHost() {
  let created = 0
  return {
    canSpawn: () => true,
    createTerminal: vi.fn(async (_selector: string, _options: Record<string, unknown>) => {
      created += 1
      return { handle: `term_${created}` }
    }),
    setTabTitle: vi.fn(async (_handle: string, _title: string) => {}),
    setTabColor: vi.fn(async (_handle: string, _color: string) => {}),
    getPtyId: () => undefined,
    recordSetupCompletionToken: vi.fn()
  } satisfies Partial<Record<keyof WorktreeTerminalProvisioningHost, unknown>>
}

describe('setup terminal cwd', () => {
  function provisionSetup(host: ReturnType<typeof fakeHost>) {
    return provisionWorktreeTerminals(host, {
      worktreeSelector: 'id:wt-1',
      worktreeId: 'wt-1',
      worktreePath: '/worktrees/wt-1',
      setup: { runnerScriptPath: '/tmp/setup.sh', envVars: {} },
      hasStartupTerminal: true,
      primaryTerminalHandle: 'term_agent',
      setupCommandPlatform: 'posix'
    })
  }

  it('creates a Setup tab at the workspace root', async () => {
    const host = fakeHost()
    const result = await provisionSetup(host)
    expect(result).toEqual({ setupSpawned: true, setupTerminalHandle: 'term_1' })
    expect(host.createTerminal).toHaveBeenCalledWith(
      'id:wt-1',
      expect.objectContaining({
        title: 'Setup',
        cwd: '/worktrees/wt-1'
      })
    )
  })

  // Split setup placement was retired upstream (#29819); a stale preference still lands at the root.
  it.each(['split-vertical', 'split-horizontal'] as const)(
    'keeps the workspace root for a retired %s setup preference',
    async (setupLaunchMode) => {
      const host = {
        ...fakeHost(),
        getSettings: () => ({ setupScriptLaunchMode: setupLaunchMode })
      }
      const result = await provisionSetup(host)
      expect(result).toEqual({ setupSpawned: true, setupTerminalHandle: 'term_1' })
      expect(host.createTerminal).toHaveBeenCalledOnce()
      expect(host.createTerminal).toHaveBeenCalledWith(
        'id:wt-1',
        expect.objectContaining({ title: 'Setup', cwd: '/worktrees/wt-1' })
      )
    }
  )
})
