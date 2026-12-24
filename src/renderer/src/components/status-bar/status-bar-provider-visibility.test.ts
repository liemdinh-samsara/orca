import { describe, expect, it } from 'vitest'
import type {
  ProviderRateLimits,
  ProviderRateLimitStatus
} from '../../../../shared/agent-usage/rate-limits/rate-limit-types'
import {
  hasStatusBarUsageData,
  isProviderConfigured
} from './composition/status-bar-provider-visibility'

function provider(
  status: ProviderRateLimitStatus,
  overrides: Partial<ProviderRateLimits> = {}
): ProviderRateLimits {
  return {
    provider: 'gemini',
    session: null,
    weekly: null,
    updatedAt: 0,
    error: null,
    status,
    ...overrides
  }
}

describe('isProviderConfigured', () => {
  it('keeps a fetching credit-only provider configured while an empty provider stays hidden', () => {
    const creditOnly = provider('fetching', {
      provider: 'codex',
      extraUsage: {
        unit: 'credits',
        balance: 1234,
        unlimited: false,
        enabled: true,
        disabledReason: null,
        resetsAt: null
      }
    })

    expect(isProviderConfigured(creditOnly)).toBe(true)
    expect(isProviderConfigured(provider('fetching', { provider: 'codex' }))).toBe(false)
  })
})

describe('hasStatusBarUsageData', () => {
  const currency = {
    unit: 'currency' as const,
    currencyCode: 'USD',
    enabled: true,
    disabledReason: null,
    spent: null,
    spendLimit: null,
    spentPercent: null,
    resetsAt: null
  }

  it('counts a windowless currency balance the chip can show', () => {
    expect(
      hasStatusBarUsageData(provider('error', { extraUsage: { ...currency, balance: 980.4 } }))
    ).toBe(true)
  })

  it('ignores a disabled or empty balance', () => {
    expect(
      hasStatusBarUsageData(
        provider('ok', { extraUsage: { ...currency, balance: 980.4, enabled: false } })
      )
    ).toBe(false)
    expect(
      hasStatusBarUsageData(provider('ok', { extraUsage: { ...currency, balance: null } }))
    ).toBe(false)
  })
})
