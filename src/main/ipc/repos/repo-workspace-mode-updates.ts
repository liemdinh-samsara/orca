import { normalizeWorkspaceStartPath } from '../../../shared/workspace-start-path'

type WorkspaceModeFields = { inPlaceWorkspaces?: unknown; workspaceStartPath?: unknown }

/** Drops malformed in-place workspace fields from the caller's fresh repos:update copy and returns it. */
export function sanitizeWorkspaceModeUpdates<T extends WorkspaceModeFields>(updates: T): T {
  const fields: WorkspaceModeFields = updates
  if ('inPlaceWorkspaces' in fields && typeof fields.inPlaceWorkspaces !== 'boolean') {
    delete fields.inPlaceWorkspaces
  }
  if ('workspaceStartPath' in fields && fields.workspaceStartPath !== undefined) {
    const value = fields.workspaceStartPath
    const normalized = typeof value === 'string' ? normalizeWorkspaceStartPath(value) : null
    if (normalized === null) {
      delete fields.workspaceStartPath
    } else {
      // '' clears the start folder.
      fields.workspaceStartPath = normalized || undefined
    }
  }
  return updates
}
