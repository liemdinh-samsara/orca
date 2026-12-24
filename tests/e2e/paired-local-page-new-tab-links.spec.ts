import { expect, type Page } from '@stablyai/playwright-test'
import { test } from './desktop/electron-fixtures/orca-app'
import { startBrowserLinkServer } from './browser/input-navigation/browser-link-server'
import { launchHeadlessPairedRuntimeHost } from '../layout-owner-e2e/helpers/headless-paired-runtime-host'
import {
  launchPairedElectronClient,
  type PairedElectronClient
} from './remote/paired-runtime/client-hosts/paired-electron-client'
import { waitForPairedClientWorktree } from './remote/paired-runtime/client-hosts/paired-client-worktree'

// A devbox-served workspace keeps its browser pages on this desktop (browserRuntimeEnvironmentId: null).
// Links from those pages must open as desktop tabs, not as streamed pages the server can't serve.

type LinkTab = { url: string; pinnedLocal: boolean }

function readBrowserTabs(page: Page, worktreeId: string): Promise<LinkTab[]> {
  return page.evaluate((worktreeId) => {
    const state = window.__store!.getState()
    return (state.browserTabsByWorktree[worktreeId] ?? []).flatMap((workspace) =>
      (state.browserPagesByWorkspace[workspace.id] ?? []).map((browserPage) => ({
        url: browserPage.url,
        pinnedLocal: browserPage.browserRuntimeEnvironmentId === null
      }))
    )
  }, worktreeId)
}

function readStreamNotices(page: Page): Promise<string[]> {
  return page
    .getByText('does not support remote browser streaming')
    .allTextContents()
    .catch(() => [])
}

async function clickLinkInGuest(
  client: PairedElectronClient,
  sourceUrl: string,
  selector: string,
  options: { button?: 'left' | 'right'; modifiers?: ('meta' | 'control')[] } = {}
): Promise<void> {
  await expect
    .poll(
      () =>
        client.app.evaluate(
          ({ webContents }, url) =>
            webContents
              .getAllWebContents()
              .find((contents) => contents.getType() === 'webview' && contents.getURL() === url)
              ?.executeJavaScript('document.readyState') ?? null,
          sourceUrl
        ),
      { timeout: 60_000 }
    )
    .toBe('complete')
  await client.app.evaluate(
    async ({ webContents }, { url, selector, button, modifiers }) => {
      const guest = webContents
        .getAllWebContents()
        .find((contents) => contents.getType() === 'webview' && contents.getURL() === url)!
      const { x, y }: { x: number; y: number } = await guest.executeJavaScript(
        `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })()`
      )
      guest.sendInputEvent({ type: 'mouseMove', x, y, modifiers })
      guest.sendInputEvent({ type: 'mouseDown', x, y, button, clickCount: 1, modifiers })
      guest.sendInputEvent({ type: 'mouseUp', x, y, button, clickCount: 1, modifiers })
    },
    {
      url: sourceUrl,
      selector,
      button: options.button ?? 'left',
      modifiers: options.modifiers ?? []
    }
  )
}

test('links from a desktop page in a devbox workspace open as desktop tabs', async ({
  testRepoPath
}, testInfo) => {
  test.setTimeout(300_000)
  const links = await startBrowserLinkServer()
  // No browser of its own, like a devbox server whose pages render on this desktop.
  const host = await launchHeadlessPairedRuntimeHost({ withoutBrowser: true })
  let client: PairedElectronClient | null = null
  try {
    await host.client.call('repo.add', { path: testRepoPath, kind: 'git' })
    client = await launchPairedElectronClient(host.offer, testInfo, 'Desktop page links')
    const page = client.page
    const worktreeId = await waitForPairedClientWorktree(page)
    await page.evaluate(
      ({ environmentId, worktreeId }) =>
        window.__store!.getState().setActiveWorktree(worktreeId, `runtime:${environmentId}`),
      { environmentId: client.environmentId, worktreeId }
    )
    await page.evaluate(
      ({ worktreeId, url }) =>
        window.__store!.getState().createBrowserTab(worktreeId, url, {
          activate: true,
          browserRuntimeEnvironmentId: null
        }),
      { worktreeId, url: links.sourceUrl }
    )

    const modifier = process.platform === 'darwin' ? 'meta' : 'control'
    await clickLinkInGuest(client, links.sourceUrl, '#modifier-link', { modifiers: [modifier] })
    await expect
      .poll(() => readBrowserTabs(page, worktreeId), {
        timeout: 30_000,
        message: 'the modifier-click link did not open a desktop tab'
      })
      .toContainEqual(
        expect.objectContaining({ url: expect.stringContaining('/modifier-destination') })
      )

    await clickLinkInGuest(client, links.sourceUrl, '#external-link', { button: 'right' })
    await page.getByRole('menuitem', { name: 'Open Link In Orca Browser', exact: true }).click()
    await expect
      .poll(() => readBrowserTabs(page, worktreeId), {
        timeout: 30_000,
        message: 'Open Link In Orca Browser did not open a tab'
      })
      .toContainEqual(expect.objectContaining({ url: expect.stringContaining('/destination') }))

    const tabs = await readBrowserTabs(page, worktreeId)
    expect(tabs.every((tab) => tab.pinnedLocal)).toBe(true)
    await page.evaluate(
      ({ worktreeId, url }) => {
        const state = window.__store!.getState()
        for (const workspace of state.browserTabsByWorktree[worktreeId] ?? []) {
          for (const browserPage of state.browserPagesByWorkspace[workspace.id] ?? []) {
            if (browserPage.url === url) {
              state.focusBrowserTabInWorktree(worktreeId, browserPage.id, { surfacePane: true })
            }
          }
        }
      },
      { worktreeId, url: tabs.find((tab) => tab.url.endsWith('/destination'))!.url }
    )
    await expect(page.getByTestId('remote-browser-pane')).toHaveCount(0)
    expect(await readStreamNotices(page)).toEqual([])
  } finally {
    await client?.dispose()
    await host.dispose()
    await links.close()
  }
})
