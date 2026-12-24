// Fork stub: upstream deleted the managed-SSH Docker harness (#46786) with no replacement.
// It keeps the fork's SSH specs compiling while they are skipped; restore a harness to run them.
import type { ElectronApplication, Page, TestInfo } from '@stablyai/playwright-test'

export const MANAGED_SSH_HARNESS_REMOVED =
  'upstream deleted the managed-SSH docker harness (#46786) with no replacement'

export type ManagedHostFixture = {
  host: {
    /** A git repository that already exists on the host. */
    remoteRepoPath: string
    /** Runs a shell command on the host as the SSH user and returns its stdout. */
    exec?: (command: string) => string
  }
  app: ElectronApplication | null
}

export type ManagedWorkspace = {
  app: ElectronApplication
  page: Page
  seeded: { targetId: string; worktreeId: string }
  environmentId: string
}

export type ManagedProfileOptions = {
  /** Runs on the profile-creating launch, before the SSH profile is seeded. */
  beforeSeed?: (page: Page) => Promise<void>
}

function harnessRemoved(): Promise<never> {
  return Promise.reject(new Error(MANAGED_SSH_HARNESS_REMOVED))
}

export function withManagedHost(
  _testInfo: TestInfo,
  _body: (fixture: ManagedHostFixture) => Promise<void>
): Promise<void> {
  return harnessRemoved()
}

export function launchManagedWorkspace(
  _fixture: ManagedHostFixture,
  _options: ManagedProfileOptions = {}
): Promise<ManagedWorkspace> {
  return harnessRemoved()
}

export function relaunchManagedApp(_fixture: ManagedHostFixture): Promise<Page> {
  return harnessRemoved()
}
