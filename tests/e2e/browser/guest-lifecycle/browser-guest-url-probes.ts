import { expect, type Page } from '@stablyai/playwright-test'

function guestSelector(browserTabId: string): string {
  return `[data-browser-overlay-tab-id="${browserTabId}"] webview`
}

export async function guestUrl(page: Page, browserTabId: string): Promise<string | null> {
  return page.evaluate((selector) => {
    const webview = document.querySelector<Electron.WebviewTag>(selector)
    try {
      return webview?.getURL() ?? null
    } catch {
      return null
    }
  }, guestSelector(browserTabId))
}

export async function waitForGuestUrl(
  page: Page,
  browserTabId: string,
  expectedUrl: string
): Promise<void> {
  await expect.poll(() => guestUrl(page, browserTabId), { timeout: 20_000 }).toBe(expectedUrl)
}
