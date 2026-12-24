import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const mobileDir = join(import.meta.dirname, '..', '..', 'mobile')
const patchName = 'expo-dev-launcher@58.1.1.patch'

describe('expo-dev-launcher Xcode 27.0 build patch', () => {
  it('is applied by pnpm for the pinned dev-launcher version', () => {
    const workspace = readFileSync(join(mobileDir, 'pnpm-workspace.yaml'), 'utf8')
    expect(workspace).toContain(`expo-dev-launcher@58.1.1: patches/${patchName}`)
  })

  it('keeps the iOS 27.1-only axisBehavior call out of Swift 6.4 builds', () => {
    const patch = readFileSync(join(mobileDir, 'patches', patchName), 'utf8')
    expect(patch).toContain('-#if os(iOS) && compiler(>=6.4)')
    expect(patch).toContain('+#if os(iOS) && compiler(>=6.5)')
  })
})
