import type { ProviderRateLimits } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'

/** The single letter a narrow status bar shows in place of a provider's icon. */
export function getProviderLetter(provider: ProviderRateLimits['provider']): string {
  switch (provider) {
    case 'claude':
      return 'C'
    case 'gemini':
      return 'G'
    case 'opencode-go':
      return 'O'
    case 'kimi':
      return 'K'
    case 'antigravity':
      return 'A'
    case 'minimax':
      return 'M'
    case 'grok':
      return 'R'
    case 'cursor':
      return 'U'
    case 'copilot':
      return 'P'
    case 'zcode':
      return 'Z'
    case 'muse':
      return 'S'
    case 'deepseek':
      return 'D'
    case 'mistral-vibe':
      return 'V'
    case 'codex':
      return 'X'
  }
}
