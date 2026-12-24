import { useMemo } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { extractIpcErrorMessage } from '@/runtime/errors/ipc-error'
import { openLocalTerminalForRemoteWorkspace } from '@/lib/local-terminal-for-remote-workspace'
import { workspaceRunsOnAnotherMachine } from '@/lib/remote-workspace-host'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { useAppStore } from '../../store'
import {
  buildLocalTerminalMenuOption,
  type TabCreateMenuOption
} from './create-menu/tab-create-menu-options'
import type { TabBarCreateMenuController } from './create-menu/tab-bar-create-menu-contract'

export type TabBarCreateMenu = TabBarCreateMenuController & {
  /** Set only in workspaces whose terminals run on another machine (SSH or a devbox server). */
  openLocalTerminal?: () => void
}

function insertAfterTerminalOptions(
  options: readonly TabCreateMenuOption[],
  option: TabCreateMenuOption
): TabCreateMenuOption[] {
  const lastTerminalIndex = options.findLastIndex(
    (entry) => entry.kind === 'new-terminal' || entry.kind === 'new-terminal-shell'
  )
  return options.toSpliced(lastTerminalIndex + 1, 0, option)
}

/** Adds "New Local Terminal" to the "+" menu of a workspace on another machine. */
export function useTabBarLocalTerminalMenu(
  createMenu: TabBarCreateMenuController,
  {
    worktreeId,
    terminalOnly,
    teammateWorkspace = false
  }: { worktreeId: string; terminalOnly: boolean; teammateWorkspace?: boolean }
): TabBarCreateMenu {
  const isRemoteWorkspace = useAppStore((s) => workspaceRunsOnAnotherMachine(s, worktreeId))
  // Why desktop only: a web client's floating terminal runs on the host it is paired with.
  // A teammate's shared workspace offers only what its owner's host starts.
  const available = isRemoteWorkspace && !isWebClientLocation() && !teammateWorkspace
  const openLocalTerminal = useMemo(
    () =>
      available
        ? () => {
            openLocalTerminalForRemoteWorkspace(worktreeId).catch((error: unknown) => {
              toast.error(
                translate(
                  'auto.components.tab.bar.useTabBarLocalTerminalMenu.openFailed',
                  'Could not open a local terminal'
                ),
                { description: extractIpcErrorMessage(error, '') || undefined }
              )
            })
          }
        : undefined,
    [available, worktreeId]
  )
  const baseOptions = createMenu.createMenuOptions
  const createMenuOptions = useMemo(
    () =>
      available && !terminalOnly
        ? insertAfterTerminalOptions(baseOptions, buildLocalTerminalMenuOption())
        : baseOptions,
    [available, baseOptions, terminalOnly]
  )
  if (!openLocalTerminal) {
    return createMenu
  }
  return {
    ...createMenu,
    createMenuOptions,
    handleSelectCreateMenuOption: (option) =>
      option.kind === 'new-local-terminal'
        ? openLocalTerminal()
        : createMenu.handleSelectCreateMenuOption(option),
    openLocalTerminal
  }
}
