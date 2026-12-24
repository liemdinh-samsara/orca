import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Locator, type Page } from '@stablyai/playwright-test'
import { removeWorktreeViaStore } from './terminal/input/dead-terminal'
import { test } from './desktop/electron-fixtures/orca-app'
import { openSidebarWorkspaceComposer } from './workspaces/sidebar/sidebar-project-dialog'
import {
  getActiveWorktreeId,
  waitForActiveWorktree,
  waitForSessionReady
} from './desktop/renderer-probes/store'
import { createTerminalTabFromMenu } from './terminal/layout/terminal-tab-menu'
import { waitForActivePanePtyId } from './terminal/input/terminal'
import {
  execInTerminal,
  waitForActiveTerminalManager,
  waitForTerminalOutput
} from './terminal/layout/terminal-pane-operations'
import { waitForPtyShellEcho } from './terminal/lifecycle/terminal-pty-readiness'

// Why: every test toggles the shared seeded project's in-place setting, so parallel workers collide.
test.describe.configure({ mode: 'serial' })

function listGitWorktreePaths(repoPath: string): string[] {
  return execFileSync('git', ['worktree', 'list', '--porcelain'], {
    cwd: repoPath,
    encoding: 'utf8'
  })
    .split('\n')
    .filter((line) => line.startsWith('worktree '))
}

async function updateActiveRepo(
  page: Page,
  repoId: string,
  updates: { inPlaceWorkspaces?: boolean; workspaceStartPath?: string }
): Promise<void> {
  const updated = await page.evaluate(
    async ({ id, patch }) => (await window.__store?.getState().updateRepo(id, patch)) ?? false,
    { id: repoId, patch: updates }
  )
  expect(updated).toBe(true)
}

test('creates a workspace on the project checkout and starts terminals in the start folder', async ({
  orcaPage,
  testRepoPath
}) => {
  test.setTimeout(180_000)
  await waitForSessionReady(orcaPage)
  const rootWorktreeId = await waitForActiveWorktree(orcaPage)
  const repoId = rootWorktreeId.split('::')[0]
  const startFolder = `in-place-start-${Date.now()}`
  mkdirSync(join(testRepoPath, startFolder), { recursive: true })
  const worktreesBefore = listGitWorktreePaths(testRepoPath)
  let inPlaceWorktreeId: string | null = null

  try {
    await updateActiveRepo(orcaPage, repoId, {
      inPlaceWorkspaces: true,
      workspaceStartPath: startFolder
    })

    const name = `in-place-${Date.now()}`
    await openSidebarWorkspaceComposer(orcaPage)
    const dialog = orcaPage.getByRole('dialog', { name: /Create Workspace/i })
    await expect(dialog).toBeVisible()
    await dialog.getByPlaceholder(/Workspace name|Type a name/i).fill(name)
    await dialog.getByRole('button', { name: /Create Workspace/i }).click()
    await expect(dialog).toBeHidden({ timeout: 20_000 })

    await expect
      .poll(() => getActiveWorktreeId(orcaPage), { timeout: 30_000 })
      .toContain('::workspace:')
    const createdId = await getActiveWorktreeId(orcaPage)
    if (!createdId) {
      throw new Error('in-place workspace did not become active')
    }
    inPlaceWorktreeId = createdId
    await expect(
      orcaPage.locator(`[role="option"][data-worktree-id="${createdId}"]`)
    ).toContainText(name)
    // The root checkout stays listed next to the new entry, and git gained no worktree.
    await expect(
      orcaPage.locator(`[role="option"][data-worktree-id="${rootWorktreeId}"]`)
    ).toBeVisible()
    expect(listGitWorktreePaths(testRepoPath)).toEqual(worktreesBefore)

    await createTerminalTabFromMenu(orcaPage)
    await waitForActiveTerminalManager(orcaPage, 30_000)
    const ptyId = await waitForActivePanePtyId(orcaPage)
    await waitForPtyShellEcho(orcaPage, ptyId, 15_000)
    await execInTerminal(orcaPage, ptyId, 'echo "START-$(basename "$PWD")"')
    await waitForTerminalOutput(orcaPage, `START-${startFolder}`)

    await removeWorktreeViaStore(orcaPage, createdId)
    inPlaceWorktreeId = null
    await expect(
      orcaPage.locator(`[role="option"][data-worktree-id="${rootWorktreeId}"]`)
    ).toBeVisible()
    // Forgetting the entry must leave the shared checkout and git's worktree list untouched.
    expect(existsSync(join(testRepoPath, startFolder))).toBe(true)
    expect(listGitWorktreePaths(testRepoPath)).toEqual(worktreesBefore)
  } finally {
    if (inPlaceWorktreeId) {
      await removeWorktreeViaStore(orcaPage, inPlaceWorktreeId).catch(() => undefined)
    }
    await updateActiveRepo(orcaPage, repoId, {
      inPlaceWorkspaces: false,
      workspaceStartPath: undefined
    }).catch(() => undefined)
    rmSync(join(testRepoPath, startFolder), { recursive: true, force: true })
  }
})

async function openComposerDialog(page: Page): Promise<Locator> {
  await openSidebarWorkspaceComposer(page)
  const dialog = page.getByRole('dialog', { name: /Create (Workspace|Worktree)/i })
  await expect(dialog).toBeVisible()
  return dialog
}

// Upstream mounts the branch, nest-under and checkout rows only once Advanced (and More options) is open.
async function expandComposerOptions(dialog: Locator): Promise<void> {
  const advanced = dialog.getByRole('button', { name: 'Advanced', exact: true })
  if ((await advanced.getAttribute('aria-expanded')) !== 'true') {
    await advanced.click()
  }
  await expect(advanced).toHaveAttribute('aria-expanded', 'true')
  const moreOptions = dialog.getByRole('button', { name: 'More options', exact: true })
  if (await moreOptions.isVisible()) {
    await moreOptions.click()
  }
  await expect(dialog.getByText('Note', { exact: true })).toBeVisible()
}

async function closeComposerDialog(page: Page, dialog: Locator): Promise<void> {
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden({ timeout: 10_000 })
}

test('composer hides the git-only fields for an in-place project', async ({ orcaPage }) => {
  test.setTimeout(120_000)
  await waitForSessionReady(orcaPage)
  const rootWorktreeId = await waitForActiveWorktree(orcaPage)
  const repoId = rootWorktreeId.split('::')[0]

  try {
    // Control: the fixture project is a plain git project, so the git-only fields exist.
    await updateActiveRepo(orcaPage, repoId, { inPlaceWorkspaces: false })
    const gitDialog = await openComposerDialog(orcaPage)
    await expandComposerOptions(gitDialog)
    await expect(gitDialog.getByText(/Create From/i).first()).toBeAttached()
    await expect(gitDialog.getByLabel('Branch from', { exact: true })).toBeAttached()
    await expect(gitDialog.getByRole('textbox', { name: 'Branch', exact: true })).toBeAttached()
    await expect(gitDialog.getByText('Nest under', { exact: true })).toBeAttached()
    await expect(gitDialog.getByText('Checkout', { exact: true })).toBeAttached()
    await closeComposerDialog(orcaPage, gitDialog)

    await updateActiveRepo(orcaPage, repoId, { inPlaceWorkspaces: true })
    const inPlaceDialog = await openComposerDialog(orcaPage)
    await expandComposerOptions(inPlaceDialog)
    await expect(inPlaceDialog.getByText(/Workspace name/i).first()).toBeAttached()
    await expect(inPlaceDialog.getByText(/Create From/i)).toHaveCount(0)
    await expect(inPlaceDialog.getByLabel('Branch from', { exact: true })).toHaveCount(0)
    await expect(inPlaceDialog.getByRole('textbox', { name: 'Branch', exact: true })).toHaveCount(0)
    await expect(inPlaceDialog.getByText('Nest under', { exact: true })).toHaveCount(0)
    // Sparse checkout is hidden, as upstream now does for folder projects.
    await expect(inPlaceDialog.getByText('Checkout', { exact: true })).toHaveCount(0)
    await closeComposerDialog(orcaPage, inPlaceDialog)
  } finally {
    await updateActiveRepo(orcaPage, repoId, { inPlaceWorkspaces: false }).catch(() => undefined)
  }
})

test('project settings show the in-place switch and start folder', async ({ orcaPage }) => {
  test.setTimeout(120_000)
  await waitForSessionReady(orcaPage)
  const rootWorktreeId = await waitForActiveWorktree(orcaPage)
  const repoId = rootWorktreeId.split('::')[0]
  const startFolder = 'services/api'

  try {
    await updateActiveRepo(orcaPage, repoId, {
      inPlaceWorkspaces: true,
      workspaceStartPath: startFolder
    })
    await orcaPage.evaluate((targetRepoId) => {
      const state = window.__store?.getState()
      state?.setSettingsSearchQuery('')
      state?.openSettingsTarget({ pane: 'repo', repoId: targetRepoId })
      state?.openSettingsPage()
    }, repoId)

    const repoSettings = orcaPage.locator(`[data-settings-section="repo-${repoId}"]`)
    await expect(repoSettings).toBeVisible({ timeout: 10_000 })
    // Upstream's project settings hub moved worktree options onto their own subpage.
    await repoSettings.getByRole('button', { name: /^Worktrees & files/ }).click()
    const inPlaceSwitch = repoSettings.getByRole('switch', {
      name: 'Create workspaces without git worktrees'
    })
    await expect(inPlaceSwitch).toBeChecked()
    await expect(repoSettings.getByPlaceholder('Project root')).toHaveValue(startFolder)

    await inPlaceSwitch.click()
    await expect(inPlaceSwitch).not.toBeChecked()
    await expect
      .poll(() =>
        orcaPage.evaluate(
          (targetRepoId) =>
            window.__store?.getState().repos.find((repo) => repo.id === targetRepoId)
              ?.inPlaceWorkspaces,
          repoId
        )
      )
      .toBe(false)
  } finally {
    await updateActiveRepo(orcaPage, repoId, {
      inPlaceWorkspaces: false,
      workspaceStartPath: undefined
    }).catch(() => undefined)
    await orcaPage
      .evaluate(() => window.__store?.getState().setActiveView('terminal'))
      .catch(() => undefined)
  }
})
