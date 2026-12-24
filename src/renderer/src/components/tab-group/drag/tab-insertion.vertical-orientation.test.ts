import { describe, expect, it } from 'vitest'
import { resolveTabInsertion } from './tab-insertion'
import type { TabDragItemData } from './tab-drag-data'

function makeDragData(overrides: Partial<TabDragItemData> = {}): TabDragItemData {
  return {
    kind: 'tab',
    worktreeId: 'wt-1',
    groupId: 'group-1',
    unifiedTabId: 'tab-active',
    visibleTabId: 'tab-active',
    tabType: 'editor',
    label: 'file.ts',
    ...overrides
  }
}

function isTabDragData(value: unknown): value is TabDragItemData {
  return typeof value === 'object' && value !== null && 'kind' in value && value.kind === 'tab'
}

function makeDragEvent({
  activeData,
  overData,
  overRect
}: {
  activeData: TabDragItemData | null
  overData: TabDragItemData | null
  overRect?: { left: number; width: number; top?: number; height?: number }
}) {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: resolveTabInsertion reads only active, over and delta, which this fixture fills.
  return {
    active: { data: { current: activeData } },
    over: overData
      ? {
          data: { current: overData },
          rect: {
            left: overRect?.left ?? 0,
            width: overRect?.width ?? 100,
            top: overRect?.top ?? 0,
            height: overRect?.height ?? 32
          }
        }
      : null,
    delta: { x: 0, y: 0 }
  } as unknown as Parameters<typeof resolveTabInsertion>[0]
}

describe('resolveTabInsertion strip orientation', () => {
  it.each([
    { x: 290, y: 107, side: 'left' },
    { x: 110, y: 125, side: 'right' }
  ] as const)('uses y midpoint for vertical insertion $side, ignoring x', ({ x, y, side }) => {
    const event = makeDragEvent({
      activeData: makeDragData(),
      overData: makeDragData({
        unifiedTabId: 'tab-over',
        visibleTabId: 'tab-over',
        stripOrientation: 'vertical'
      }),
      overRect: { left: 100, width: 200, top: 100, height: 32 }
    })
    expect(resolveTabInsertion(event, isTabDragData, () => ({ x, y }))).toEqual({
      groupId: 'group-1',
      visibleTabId: 'tab-over',
      side
    })
  })

  it.each([
    { x: 190, y: 125, side: 'left' },
    { x: 210, y: 107, side: 'right' }
  ] as const)('uses x midpoint without orientation for insertion $side', ({ x, y, side }) => {
    const event = makeDragEvent({
      activeData: makeDragData(),
      overData: makeDragData({ unifiedTabId: 'tab-over', visibleTabId: 'tab-over' }),
      overRect: { left: 100, width: 200, top: 100, height: 32 }
    })
    expect(resolveTabInsertion(event, isTabDragData, () => ({ x, y }))).toEqual({
      groupId: 'group-1',
      visibleTabId: 'tab-over',
      side
    })
  })
})
