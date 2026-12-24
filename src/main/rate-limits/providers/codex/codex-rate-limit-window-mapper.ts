import { formatUsageLimitResetClock } from '../../../../shared/agent-session/failures/agent-session-usage-limit'
import type { RateLimitWindow } from '../../../../shared/agent-usage/rate-limits/rate-limit-types'
import {
  CODEX_MONTHLY_WINDOW_MINUTES,
  type CodexRateLimitWindowsSnapshot,
  type CodexRateWindowSnapshot
} from './codex-rate-limit-window-classification'

export function mapCodexRateLimitWindow(
  raw: CodexRateWindowSnapshot | null | undefined,
  expectedWindowMinutes: number
): RateLimitWindow | null {
  if (!raw || typeof raw.usedPercent !== 'number' || !Number.isFinite(raw.usedPercent)) {
    return null
  }
  let resetDescription: string | null = null
  let resetsAt: number | null = null

  if (typeof raw.resetsAt === 'number' && Number.isFinite(raw.resetsAt) && raw.resetsAt > 0) {
    // Codex reset epochs use seconds.
    const date = new Date(raw.resetsAt * 1000)
    if (!Number.isNaN(date.getTime())) {
      resetsAt = date.getTime()
      resetDescription = formatUsageLimitResetClock(resetsAt, Date.now(), undefined, {
        short: true
      })
    }
  }

  return {
    usedPercent: Math.min(100, Math.max(0, raw.usedPercent)),
    // Normalize the one-minute duration drift in older app-server builds.
    windowMinutes: expectedWindowMinutes,
    resetsAt,
    resetDescription
  }
}

export type CodexIndividualLimitSnapshot = NonNullable<
  CodexRateLimitWindowsSnapshot['individualLimit']
> & {
  /** Credit amounts as decimal strings (codex-cli 0.162+), e.g. limit '75000', used '1583.47'. */
  limit?: unknown
  used?: unknown
}

function parseCreditAmount(value: unknown): number | null {
  const parsed = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : null
}

export function mapCodexIndividualLimitWindow(
  raw: CodexIndividualLimitSnapshot | null | undefined
): RateLimitWindow | null {
  if (!raw) {
    return null
  }
  const limit = parseCreditAmount(raw.limit)
  const used = parseCreditAmount(raw.used)
  const remainingPercent = parseCreditAmount(raw.remainingPercent)
  // Why amounts first: remainingPercent is rounded to whole percents.
  const usedPercent =
    limit !== null && limit > 0 && used !== null
      ? (used / limit) * 100
      : remainingPercent !== null
        ? 100 - remainingPercent
        : null
  if (usedPercent === null) {
    return null
  }
  return mapCodexRateLimitWindow(
    { usedPercent, resetsAt: raw.resetsAt },
    CODEX_MONTHLY_WINDOW_MINUTES
  )
}
