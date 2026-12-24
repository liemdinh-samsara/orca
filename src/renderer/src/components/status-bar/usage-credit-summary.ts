import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import type { ProviderRateLimits } from '../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { clampUsedPercent } from '../../../../shared/agent-usage/display/usage-percentage-display'
import { formatCurrencyAmount } from '../../../../shared/agent-usage/display/currency-format'
import { formatCompactExtraUsage } from './usage/format-compact-extra-usage'
import { getTightestUsageSection } from './usage/usage-headline-sections'
import { USAGE_WARNING_PERCENT } from './usage/usage-health-tone'

export type UsageCreditSummary = {
  text: string
  /** Share of the spend limit used, when the plan reports a cap. */
  spentPercent: number | null
}

export type UsageTone = 'urgent' | 'warning' | 'normal'

const MONTHLY_WINDOW_MINUTES = 43_200
const USAGE_CAUTION_PERCENT = 60

// Why: main mirrors a Claude seat's spend cap into `monthly` when it has no plan window; that is the spend, not a plan limit.
function isSpendCapMirror(p: ProviderRateLimits): boolean {
  const extra = p.extraUsage
  return (
    p.provider === 'claude' &&
    p.monthly != null &&
    p.monthly.windowMinutes === MONTHLY_WINDOW_MINUTES &&
    extra?.unit === 'currency' &&
    extra.spendLimit !== null &&
    p.monthly.usedPercent === extra.spentPercent
  )
}

export function hasUsageWindowData(p: ProviderRateLimits): boolean {
  const monthly = p.monthly != null && !isSpendCapMirror(p)
  return Boolean(
    p.session || p.weekly || p.fableWeekly || monthly || p.buckets?.length || p.prepaidBalance
  )
}

/**
 * Why: spend-billed plans (Claude Enterprise usage credits) report no 5h/weekly
 * windows, so their spend is the only meter the footer can show.
 */
export function getCreditOnlyUsageSummary(
  p: ProviderRateLimits,
  t: Translate = translate
): UsageCreditSummary | null {
  const balance = p.extraUsage
  if (!balance || hasUsageWindowData(p)) {
    return null
  }
  if (
    balance.unit === 'currency' &&
    balance.spent !== null &&
    balance.spendLimit !== null &&
    balance.spendLimit > 0
  ) {
    const options = { dropWholeCents: true }
    return {
      text: t('components.status.bar.usageCreditSummary.spentOfLimit', '{{spent}} / {{limit}}', {
        spent: formatCurrencyAmount(balance.spent, balance.currencyCode, options),
        limit: formatCurrencyAmount(balance.spendLimit, balance.currencyCode, options)
      }),
      spentPercent: balance.spentPercent
    }
  }
  const text = formatCompactExtraUsage(balance, t)
  return text ? { text, spentPercent: null } : null
}

/** Urgency by consumption, counting a credit-only provider's spend like a window. */
export function getUsageTone(p: ProviderRateLimits): UsageTone {
  const tightest = getTightestUsageSection(p, undefined, 'all')
  const used = clampUsedPercent(
    tightest?.window.usedPercent ?? getCreditOnlyUsageSummary(p)?.spentPercent ?? 0
  )
  // Why USAGE_WARNING_PERCENT for urgent: it is the status bar's collapse threshold.
  return used >= USAGE_WARNING_PERCENT
    ? 'urgent'
    : used >= USAGE_CAUTION_PERCENT
      ? 'warning'
      : 'normal'
}
