import { describe, expect, it } from 'vitest'
import { isLocalBuildAppVersion } from './app-lifecycle/identity/app-version'

describe('app version comparison', () => {
  it('recognizes hand-packaged local build versions', () => {
    expect(isLocalBuildAppVersion('1.4.214-local.1791504809000.81fd59dab3e4')).toBe(true)
    expect(isLocalBuildAppVersion('1.4.159-rc.0.local.123.abc')).toBe(true)
    expect(isLocalBuildAppVersion('1.4.214')).toBe(false)
    expect(isLocalBuildAppVersion('1.4.214-rc.1')).toBe(false)
    expect(isLocalBuildAppVersion('1.4.214-local')).toBe(false)
    expect(isLocalBuildAppVersion('not-a-version')).toBe(false)
    expect(isLocalBuildAppVersion('')).toBe(false)
    expect(isLocalBuildAppVersion('local.123')).toBe(false)
    expect(isLocalBuildAppVersion('1.4.214-local.abc.def')).toBe(false)
    expect(isLocalBuildAppVersion('1.4.214-local.12ab.def')).toBe(false)
    expect(isLocalBuildAppVersion('1.4.214-localx.123.abc')).toBe(false)
    expect(isLocalBuildAppVersion('1.4.214-local-build.123')).toBe(false)
    expect(isLocalBuildAppVersion('1.4.214-local.123')).toBe(true)
  })
})
