import { describe, test, expect, afterEach, vi } from 'vitest'
import { ShataleClient } from '../../src/client.js'
import { createCommonTools } from '../../src/tools/common.js'
import { buildToolRegistry } from '../../src/registry.js'
import { isMoneyGo } from '../../src/money-go.js'
import { stubFetch, text } from '../harness/stubFetch.js'

const client = new ShataleClient('http://mock', '')

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

async function capabilities(key: string): Promise<string> {
  vi.stubEnv('SHATALE_API_KEY', key)
  const isGuest = !key
  const isLive = key.startsWith('sk_live_')
  const flags = { isGuest, isLive, isSandbox: !isGuest && !isLive, moneyGo: isMoneyGo() }
  return text(await buildToolRegistry(client, flags).handlers.list_capabilities({}))
}

describe('list_capabilities by key mode', () => {
  test('guest lists no money or sandbox tools', async () => {
    const out = await capabilities('')
    expect(out).toContain('guest mode')
    expect(out).not.toContain('request_purchase --')
    expect(out).not.toContain('sandbox_simulate_authorization --')
  })

  test.each(['sk_sandbox_x', 'sk_test_x', 'sh_test_x'])('%s is reported as sandbox', async (key) => {
    const out = await capabilities(key)
    expect(out).toContain('# Shatale MCP Server -- sandbox mode')
    expect(out).toContain('sandbox_simulate_authorization --')
  })

  test('a live key is reported as production without sandbox tools', async () => {
    vi.stubEnv('SHATALE_MONEY_GO', 'go-token')
    const out = await capabilities('sk_live_x')
    expect(out).toContain('# Shatale MCP Server -- production mode')
    expect(out).not.toContain('sandbox_approve_purchase --')
  })

  test('live with money-GO says purchases are enabled and lists the money tools', async () => {
    vi.stubEnv('SHATALE_MONEY_GO', 'go-token')
    const out = await capabilities('sk_live_x')
    expect(out).toContain('Real purchases enabled')
    expect(out).toContain('request_purchase --')
    expect(out).toContain('request_temporary_credentials --')
  })

  test.each(['', 'false', '0', 'off'])('live without money-GO (%j) does not advertise purchases', async (flag) => {
    vi.stubEnv('SHATALE_MONEY_GO', flag)
    const out = await capabilities('sk_live_x')
    expect(out).not.toContain('Real purchases enabled')
    expect(out).toContain('NOT enabled')
    expect(out).not.toContain('request_purchase --')
    expect(out).not.toContain('request_temporary_credentials --')
  })
})

const commonTools = () => createCommonTools(client, () => [])

describe('list_mcc_codes built-in fallback', () => {
  const codes = async (query?: string) => {
    stubFetch(503)
    const out = JSON.parse(text(await commonTools().handlers.list_mcc_codes({ query })))
    expect(out.source).toBe('built-in')
    return out.codes.map((c: { code: number }) => c.code)
  }

  test('matches the description case-insensitively', async () => {
    expect(await codes('AIRLINES')).toEqual([4511])
  })

  test('matches the category', async () => {
    expect(await codes('restricted')).toEqual([5921, 5993, 7273, 7995])
  })

  test('matches the numeric code', async () => {
    expect(await codes('7995')).toEqual([7995])
  })

  test('returns the whole list without a query', async () => {
    expect(await codes()).toHaveLength(27)
  })

  test('the query is URL-encoded on the upstream request', async () => {
    const calls = stubFetch()
    await commonTools().handlers.list_mcc_codes({ query: 'a&b' })
    expect(calls[0].url).toBe('http://mock/v1/mcc-codes?q=a%26b')
  })
})
