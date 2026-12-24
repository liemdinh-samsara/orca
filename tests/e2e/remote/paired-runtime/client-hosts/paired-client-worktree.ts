import { expect, type Page } from '@stablyai/playwright-test'

/** Waits until the paired client lists a host workspace (or `expectedId`) and returns its id. */
export async function waitForPairedClientWorktree(
  page: Page,
  expectedId?: string
): Promise<string> {
  const read = (): Promise<string | null> =>
    page.evaluate(
      (id) =>
        window.__store
          ?.getState()
          .allWorktrees()
          .find((worktree) => !id || worktree.id === id)?.id ?? null,
      expectedId
    )
  await expect.poll(read, { timeout: 30_000 }).not.toBeNull()
  const worktreeId = await read()
  if (!worktreeId) {
    throw new Error('Paired client did not receive the host workspace')
  }
  return worktreeId
}
