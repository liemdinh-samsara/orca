import React from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  clampUsedPercent,
  type UsagePercentageDisplay
} from '../../../../../shared/agent-usage/display/usage-percentage-display'
import type { UsageCreditSummary } from '../usage-credit-summary'
import { UsageBar } from './usage-meter'
import { DetailMetric } from './usage-roster-metrics'

/** A credit-only provider's chip reading: its spend bar (wide verbose chips only) and its spend text. */
export function CreditUsage({
  credit,
  showBar,
  compactBar,
  display
}: {
  credit: UsageCreditSummary
  showBar: boolean
  compactBar: boolean
  display: UsagePercentageDisplay
}): React.JSX.Element {
  return (
    <>
      {showBar && credit.spentPercent !== null ? (
        <UsageBar
          usedPercent={clampUsedPercent(credit.spentPercent)}
          display={display}
          className="h-[6px] w-[48px] shrink-0"
        />
      ) : null}
      <span className={compactBar ? 'tabular-nums text-foreground' : 'tabular-nums'}>
        {credit.text}
      </span>
    </>
  )
}

/** The usage popover's detail line for a capped spend; nothing when the plan reports no cap. */
export function CreditSpendMetric({
  credit,
  display,
  pulseClass
}: {
  credit: UsageCreditSummary
  display: UsagePercentageDisplay
  pulseClass?: string
}): React.JSX.Element | null {
  const t = useTranslate()
  if (credit.spentPercent === null) {
    return null
  }
  const label = t('auto.components.status.bar.tooltip.7404abbece', 'Usage credits')
  const window = {
    usedPercent: credit.spentPercent,
    windowMinutes: 0,
    resetsAt: null,
    resetDescription: null
  }
  return (
    <div className={cn('flex pl-[30px]', pulseClass)}>
      <DetailMetric
        section={{ label, window }}
        label={t('components.status.bar.UsageRosterPanel.creditsLabel', 'credits')}
        display={display}
      />
    </div>
  )
}
