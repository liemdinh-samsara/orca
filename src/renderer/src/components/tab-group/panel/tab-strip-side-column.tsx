import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useAppStoreKey } from '@/store/use-app-store-keys'

export type TabSideColumnState = {
  onSide: boolean
  node: HTMLDivElement | null
  setNode: (node: HTMLDivElement | null) => void
}

/** Whether this group's tabs render as a column beside its body, and the column's mounted node. */
export function useTabSideColumn(worktreeId: string, groupId: string): TabSideColumnState {
  const onSide = useAppStoreKey(
    'groupsByWorktree',
    (groupsByWorktree) =>
      groupsByWorktree[worktreeId]?.find((group) => group.id === groupId)?.tabStripOrientation ===
      'vertical'
  )
  const [node, setNode] = useState<HTMLDivElement | null>(null)
  return { onSide, node: onSide ? node : null, setNode }
}

/**
 * The column below the strip at the panel's left edge; TabGroupPanel offsets the body by the same w-52.
 * Why absolute: the body stays the panel's direct child, which split geometry reads.
 */
export function TabSideColumn({
  isTopEdge,
  setNode
}: {
  isTopEdge: boolean
  setNode: (node: HTMLDivElement | null) => void
}): React.JSX.Element {
  return (
    <div
      ref={setNode}
      data-tab-side-column=""
      className={`absolute bottom-0 left-0 w-52 border-r border-sidebar-border ${isTopEdge ? 'top-(--app-header-height)' : 'top-(--split-tab-strip-height)'}`}
    />
  )
}

/**
 * The strip's tab-bar slot; with a side column the tab bar renders there instead.
 * Why a portal: the strip row is a size container, which would clip an absolute column inside it.
 */
export function TabBarSlot({
  className,
  sideColumn,
  children
}: {
  className: string
  sideColumn: HTMLDivElement | null
  children: React.ReactNode
}): React.JSX.Element {
  if (!sideColumn) {
    return <div className={className}>{children}</div>
  }
  return (
    <>
      {createPortal(children, sideColumn)}
      {/* Why: keeps the strip actions at the row's end once the tabs leave it. */}
      <div className="min-w-0 flex-1" />
    </>
  )
}
