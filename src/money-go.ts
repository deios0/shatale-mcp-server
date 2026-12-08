/**
 * Money-GO gate for live mode. Affirmative-only: a bare non-empty check is a
 * footgun (SHATALE_MONEY_GO=false would ENABLE money). Common negatives are
 * OFF; money is enabled only by a real, non-negative token.
 * Shared by index.ts (tool registration) and list_capabilities (what it reports)
 * so the two can never disagree.
 */
export function isMoneyGo(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = (env.SHATALE_MONEY_GO ?? '').trim()
  return raw !== '' && !['false', '0', 'no', 'off', 'null', 'undefined'].includes(raw.toLowerCase())
}
