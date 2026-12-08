import { describe, test, expect, afterEach, vi } from 'vitest'
import { ShataleClient } from '../../src/client.js'
import { createPurchaseTools } from '../../src/tools/purchase.js'
import { stubFetch, text, errorCode } from '../harness/stubFetch.js'

const client = new ShataleClient('http://mock', 'sk_live_x')
const { handlers } = createPurchaseTools(client, { isSandbox: false })
const args = { publisher_user_id: 'u', agent_id: 'a', merchant: 'm', amount: 10, currency: 'EUR', description: 'd' }
const buy = (over: Record<string, unknown> = {}) => handlers.request_purchase({ ...args, ...over })

afterEach(() => vi.unstubAllGlobals())

describe('request_purchase validation', () => {
  test.each([
    ['empty publisher_user_id', { publisher_user_id: '' }, 'publisher_user_id is required'],
    ['empty agent_id', { agent_id: '' }, 'agent_id is required'],
    ['empty merchant', { merchant: '' }, 'merchant is required'],
    ['empty description', { description: '' }, 'description is required'],
    ['zero amount', { amount: 0 }, 'amount must be positive'],
    ['negative amount', { amount: -1 }, 'amount must be positive'],
    ['amount above the cap', { amount: 100_000.01 }, 'amount exceeds maximum'],
    ['sub-cent amount', { amount: 0.001 }, 'whole number of cents'],
    ['amount that rounds to zero cents', { amount: 1e-9 }, 'whole number of cents'],
    ['amount just under one cent', { amount: 0.009999999 }, 'whole number of cents'],
    ['amount a hair under one cent', { amount: 0.0099999999 }, 'whole number of cents'],
    ['amount with a fractional cent', { amount: 10.005 }, 'whole number of cents'],
    ['two-letter currency', { currency: 'EU' }, '3-letter ISO code'],
    ['bad user_hint email', { user_hint: { email: 'nope' } }, 'user_hint.email'],
    ['bad user_hint country', { user_hint: { country: 'FRA' } }, 'user_hint.country'],
  ])('%s is rejected before any request', async (_name, over, message) => {
    const calls = stubFetch()
    const r = await buy(over)
    expect(r.isError).toBe(true)
    expect(text(r)).toContain(message)
    expect(calls).toHaveLength(0)
  })

  test('an amount exactly at the cap is sent', async () => {
    const calls = stubFetch()
    await buy({ amount: 100_000 })
    expect(calls.map((c) => c.body.amount_cents)).toEqual([10_000_000])
  })

  test.each([[19.99, 1999], [0.01, 1], [0.1 + 0.2, 30], [99_999.99, 9_999_999]])('amount %s is sent as %i cents', async (amount, cents) => {
    const calls = stubFetch()
    await buy({ amount })
    expect(calls.map((c) => c.body.amount_cents)).toEqual([cents])
  })

  test('currency defaults to EUR when omitted', async () => {
    const calls = stubFetch()
    await buy({ currency: undefined })
    expect(calls[0].body.currency).toBe('EUR')
  })

  test('user_hint and idempotency_key reach the wire', async () => {
    const calls = stubFetch()
    await buy({ user_hint: { email: 'x@example.com' }, idempotency_key: 'k1' })
    expect(calls[0].body).toMatchObject({ user_hint: { email: 'x@example.com' }, idempotency_key: 'k1' })
  })
})

describe('sandbox key guard', () => {
  test('request_purchase is refused and nothing is sent', async () => {
    const calls = stubFetch()
    const sandbox = createPurchaseTools(client, { isSandbox: true })
    const r = await sandbox.handlers.request_purchase(args)
    expect(r.isError).toBe(true)
    expect(errorCode(r)).toBe('sandbox_key_purchase_blocked')
    expect(calls).toHaveLength(0)
  })
})

describe('purchase error mapping', () => {
  const cases = [
    ['request_purchase', args, 'purchase_failed'],
    ['get_purchase_status', { purchase_id: 'p' }, 'purchase_status_failed'],
    ['cancel_purchase', { purchase_id: 'p' }, 'purchase_cancel_failed'],
  ] as const

  test.each(cases)('%s: network failure maps to its own fallback code', async (tool, input, code) => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('socket hang up')
    })
    const r = await handlers[tool]({ ...input })
    expect(r.isError).toBe(true)
    expect(errorCode(r)).toBe(code)
  })

  test.each(cases)('%s: HTTP 429 surfaces as rate_limited', async (tool, input) => {
    stubFetch(429)
    expect(errorCode(await handlers[tool]({ ...input }))).toBe('rate_limited')
  })
})

describe('purchase_id validation', () => {
  test.each(['get_purchase_status', 'cancel_purchase'])('%s rejects a missing or empty purchase_id before any request', async (tool) => {
    for (const a of [{}, { purchase_id: '' }, { purchase_id: undefined }, { purchase_id: 42 }]) {
      const calls = stubFetch()
      const r = await handlers[tool](a)
      expect(r.isError).toBe(true)
      expect(text(r)).toContain('purchase_id')
      expect(calls).toHaveLength(0)
    }
  })
})

describe('cancel_purchase wire request', () => {
  test('forwards the reason on DELETE with an encoded id', async () => {
    const calls = stubFetch()
    await handlers.cancel_purchase({ purchase_id: 'p/1', reason: 'changed mind' })
    expect(calls[0]).toEqual({ method: 'DELETE', url: 'http://mock/v1/purchases/p%2F1', body: { reason: 'changed mind' } })
  })

  test('omits the reason when none is given', async () => {
    const calls = stubFetch()
    await handlers.cancel_purchase({ purchase_id: 'p1' })
    expect(calls[0].body).toEqual({})
  })
})
