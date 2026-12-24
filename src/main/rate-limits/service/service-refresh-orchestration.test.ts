import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ProviderRateLimits } from '../../../shared/agent-usage/rate-limits/rate-limit-types'
import { RateLimitService } from './rate-limit-service'
import { STALE_THRESHOLD_MS } from './service-types'

// Every refresh result passes through applyStalePolicy, so a probe exercises what fetchAll publishes.
class StalePolicyProbe extends RateLimitService {
  settle(fresh: ProviderRateLimits, previous: ProviderRateLimits | null): ProviderRateLimits {
    return this.applyStalePolicy(fresh, previous)
  }
}

function creditOnlyClaude(): ProviderRateLimits {
  return {
    provider: 'claude',
    session: null,
    weekly: null,
    extraUsage: {
      unit: 'currency',
      balance: 980.4,
      currencyCode: 'USD',
      enabled: true,
      disabledReason: null,
      spent: 19.6,
      spendLimit: 1000,
      spentPercent: 1.96,
      resetsAt: null
    },
    updatedAt: Date.now(),
    error: null,
    status: 'ok'
  }
}

function claudeError(message: string): ProviderRateLimits {
  return {
    provider: 'claude',
    session: null,
    weekly: null,
    updatedAt: Date.now(),
    error: message,
    status: 'error'
  }
}

describe('RateLimitService', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps a recent credit-only snapshot through a transient failure', () => {
    const service = new StalePolicyProbe()
    const kept = service.settle(creditOnlyClaude(), null)

    const state = service.settle(claudeError('temporary failure'), kept)

    expect(state.status).toBe('error')
    expect(state.extraUsage).toMatchObject({ spent: 19.6, spendLimit: 1000 })
  })

  it('drops a credit-only snapshot older than the stale threshold when refresh fails', () => {
    vi.useFakeTimers()
    const service = new StalePolicyProbe()
    const kept = service.settle(creditOnlyClaude(), null)
    expect(kept.extraUsage).toMatchObject({ spent: 19.6, spendLimit: 1000 })

    vi.setSystemTime(Date.now() + STALE_THRESHOLD_MS + 1)
    const state = service.settle(claudeError('temporary failure'), kept)

    expect(state).toMatchObject({
      status: 'error',
      error: 'temporary failure',
      session: null,
      weekly: null
    })
    expect(state.extraUsage).toBeUndefined()
  })
})
