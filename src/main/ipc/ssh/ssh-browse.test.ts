import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { resolveRemoteDirectory } from './ssh-browse'

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn(),
    removeHandler: vi.fn()
  }
}))

type BrowseConnection = Parameters<typeof resolveRemoteDirectory>[0]

function createMockChannel(): EventEmitter & { stderr: EventEmitter } {
  return Object.assign(new EventEmitter(), {
    stderr: new EventEmitter()
  })
}

function browseConnection(exec: (command: string) => Promise<unknown>): BrowseConnection {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: directory resolution only calls execWithClosedStdin.
  return { execWithClosedStdin: exec } as unknown as BrowseConnection
}

describe('resolveRemoteDirectory', () => {
  it('returns the resolved spelling of an existing directory', async () => {
    const channel = createMockChannel()
    const exec = vi.fn().mockResolvedValue(channel)
    const result = resolveRemoteDirectory(browseConnection(exec), '~/project')
    await Promise.resolve()
    channel.emit('data', Buffer.from('/home/me/project\nsrc/\n'))
    channel.emit('exit', 0)
    channel.emit('close')

    await expect(result).resolves.toBe('/home/me/project')
    // Why containing: upstream fences the POSIX browse command's stdout with capture markers.
    expect(exec.mock.calls[0][0]).toContain('cd "$HOME"/\'project\' && pwd && ')
  })

  it('returns null when a command ran but the directory check failed', async () => {
    const channel = createMockChannel()
    const exec = vi.fn().mockResolvedValue(channel)
    const result = resolveRemoteDirectory(browseConnection(exec), '/missing')
    await Promise.resolve()
    channel.stderr.emit('data', Buffer.from('cd: /missing: No such file or directory'))
    channel.emit('exit', 1)
    channel.emit('close')

    await expect(result).resolves.toBeNull()
    expect(exec).toHaveBeenCalledTimes(1)
  })

  it('rethrows transport errors instead of treating the directory as missing', async () => {
    const channel = createMockChannel()
    const exec = vi.fn().mockResolvedValue(channel)
    const result = resolveRemoteDirectory(browseConnection(exec), '/project')
    const error = new Error('SSH channel disconnected')
    await Promise.resolve()
    channel.emit('error', error)

    await expect(result).rejects.toBe(error)
    expect(exec).toHaveBeenCalledTimes(1)
  })

  it('returns null on a Windows shell rejection without attempting PowerShell', async () => {
    const channel = createMockChannel()
    const exec = vi.fn().mockResolvedValue(channel)
    const result = resolveRemoteDirectory(browseConnection(exec), 'C:/Users/me/project')
    await Promise.resolve()
    channel.stderr.emit('data', Buffer.from('"exec" is not recognized'))
    channel.emit('exit', 1)
    channel.emit('close')

    await expect(result).resolves.toBeNull()
    expect(exec).toHaveBeenCalledTimes(1)
    expect(exec.mock.calls[0][0]).toContain("cd 'C:/Users/me/project' && pwd && ")
    expect(exec.mock.calls[0][0]).not.toContain('powershell')
  })
})
