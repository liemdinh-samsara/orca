import { describe, expect, it } from 'vitest'
import { getDropIndicatorClasses, getTabRootStateClasses } from './drop-indicator'

describe('getDropIndicatorClasses', () => {
  it('returns left pseudo-element classes for "left" indicator', () => {
    const classes = getDropIndicatorClasses('left')
    expect(classes).toContain('before:bg-blue-500')
    expect(classes).toContain('before:w-[2px]')
    expect(classes).toContain('before:absolute')
    expect(classes).toContain('before:inset-y-0')
  })

  it('returns right pseudo-element classes for "right" indicator', () => {
    const classes = getDropIndicatorClasses('right')
    expect(classes).toContain('after:bg-blue-500')
    expect(classes).toContain('after:w-[2px]')
    expect(classes).toContain('after:absolute')
    expect(classes).toContain('after:inset-y-0')
  })

  it('returns an empty string for null indicator', () => {
    expect(getDropIndicatorClasses(null)).toBe('')
  })

  // Why: the vertical strip's CSS redraws ::before/::after as the row's top and bottom insertion bars.
  it('uses before pseudo-element for left and after for right', () => {
    const left = getDropIndicatorClasses('left')
    const right = getDropIndicatorClasses('right')
    expect(left).toMatch(/^before:/)
    expect(right).toMatch(/^after:/)
    expect(left).not.toContain('after:')
    expect(right).not.toContain('before:')
  })
})

describe('getTabRootStateClasses', () => {
  it('returns the shared selected-tab surface treatment', () => {
    const classes = getTabRootStateClasses(true)
    expect(classes).toContain('bg-pill-active-bg')
    expect(classes).toContain('text-tab-active-foreground')
    expect(classes).not.toContain('hover:')
  })

  it('returns the shared inactive-tab surface treatment', () => {
    const classes = getTabRootStateClasses(false)
    expect(classes).toContain('bg-pill-bg')
    expect(classes).toContain('text-tab-inactive-foreground')
    expect(classes).toContain('hover:text-tab-active-foreground')
  })
})
