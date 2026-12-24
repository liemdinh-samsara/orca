import { describe, expect, it } from 'vitest'
import { electronViteConfig } from '../../../../electron.vite.config'

describe('Electron Vite output contract', () => {
  it('registers the guest-script bundle plugin in the main build', () => {
    // Why: without it, the `?guest-script` import behind the markdown viewer has no loader.
    const pluginNames = (electronViteConfig.main?.plugins ?? []).flatMap((plugin) =>
      typeof plugin === 'object' && plugin !== null && 'name' in plugin ? [plugin.name] : []
    )

    expect(pluginNames).toContain('orca-guest-script-bundle')
  })
})
