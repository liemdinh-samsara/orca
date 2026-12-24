import { describe, expect, it } from 'vitest'
import { mapCodexRpcRateLimits } from './providers/codex/codex-rpc-rate-limit-mapper'

// Why JSON: the probe maps the parsed app-server reply, so fixtures cross the same untyped boundary.
function fetchWithRateLimits(rateLimits: unknown) {
  return mapCodexRpcRateLimits(JSON.parse(JSON.stringify({ rateLimits })))
}

describe('fetchCodexRateLimits monthly credit limit', () => {
  // Shape captured from codex-cli 0.162.1 on a Business workspace, whose `/status` shows
  // "Monthly credit limit: 98% left (resets 5:00 PM on 31 Oct), 1,583 of 75,000 credits used".
  const businessWorkspaceRateLimits = {
    limitId: 'codex',
    primary: null,
    secondary: null,
    credits: { hasCredits: true, unlimited: false, balance: null },
    individualLimit: {
      limit: '75000',
      used: '1583.476898431778',
      remainingPercent: 98,
      resetsAt: 1793491200
    },
    spendControlReached: false,
    planType: 'business'
  }

  it('maps the individual monthly credit limit into the monthly window', () => {
    const result = fetchWithRateLimits(businessWorkspaceRateLimits)

    expect(result).toMatchObject({ status: 'ok', session: null, weekly: null })
    expect(result.monthly).toMatchObject({
      windowMinutes: 43_200,
      resetsAt: Date.parse('2026-11-01T00:00:00Z')
    })
    expect(result.monthly?.usedPercent).toBeCloseTo(2.11, 2)
  })

  it('falls back to the remaining percent when the credit amounts are unparseable', () => {
    const result = fetchWithRateLimits({
      ...businessWorkspaceRateLimits,
      individualLimit: { limit: 'n/a', used: null, remainingPercent: 98, resetsAt: 1793491200 }
    })

    expect(result.monthly?.usedPercent).toBe(2)
  })

  it('omits the monthly window when the account has no individual limit', () => {
    const result = fetchWithRateLimits({
      primary: { usedPercent: 20, windowDurationMins: 300 },
      individualLimit: null
    })

    expect(result.monthly ?? null).toBeNull()
  })

  it('reports session, weekly and monthly windows together', () => {
    const result = fetchWithRateLimits({
      ...businessWorkspaceRateLimits,
      primary: { usedPercent: 20, windowDurationMins: 300 },
      secondary: { usedPercent: 5, windowDurationMins: 10080 }
    })

    expect(result).toMatchObject({
      status: 'ok',
      session: { usedPercent: 20, windowMinutes: 300 },
      weekly: { usedPercent: 5, windowMinutes: 10080 },
      monthly: { windowMinutes: 43_200, resetsAt: 1793491200000 }
    })
    expect(result.monthly?.usedPercent).toBeCloseTo(2.11, 2)
  })

  it.each([{}, { limit: 'garbage', used: 'garbage', remainingPercent: 'garbage' }])(
    'stays ok without a monthly window for unusable individualLimit %j',
    (individualLimit) => {
      const result = fetchWithRateLimits({ ...businessWorkspaceRateLimits, individualLimit })

      expect(result.status).toBe('ok')
      // Upstream's mapper reports an absent window as null, not undefined.
      expect(result.monthly ?? null).toBeNull()
    }
  )
})
