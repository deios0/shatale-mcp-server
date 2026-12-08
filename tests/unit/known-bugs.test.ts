/**
 * Defects found while writing coverage, NOT fixed here. Each is `test.fails`:
 * it passes while the bug exists and turns red once fixed, at which point
 * change it to a plain `test`.
 */
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, test, expect, afterEach, vi } from 'vitest'
import { ShataleClient } from '../../src/client.js'
import { createCommonTools } from '../../src/tools/common.js'
import { createPurchaseTools, redactPurchaseCard } from '../../src/tools/purchase.js'
import { stubFetch, text } from '../harness/stubFetch.js'

const client = new ShataleClient('http://mock', 'sk_live_x')
const { handlers } = createPurchaseTools(client, { isSandbox: false })
const root = resolve(import.meta.dirname, '../..')

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

describe('known bugs', () => {
  test.fails('BUG-1: a numeric card number is not redacted', () => {
    const out = redactPurchaseCard({ payment: { card: { number: 4111111111114242 } } })
    expect(JSON.stringify(out)).not.toContain('4111111111114242')
  })

  test.fails('BUG-2: live mode without money-GO advertises purchases it did not register', async () => {
    vi.stubEnv('SHATALE_API_KEY', 'sk_live_x')
    vi.stubEnv('SHATALE_MONEY_GO', '')
    const out = text(await createCommonTools(client).handlers.list_capabilities({}))
    expect(out).not.toContain('Real purchases enabled')
  })

  test.fails('BUG-3: a sub-cent amount is sent as a zero-cent purchase', async () => {
    const calls = stubFetch()
    await handlers.request_purchase({
      publisher_user_id: 'u', agent_id: 'a', merchant: 'm', amount: 0.001, currency: 'EUR', description: 'd',
    })
    expect(calls).toHaveLength(0)
  })

  test.fails('BUG-4: a missing purchase_id is requested as the literal "undefined"', async () => {
    const calls = stubFetch()
    await handlers.get_purchase_status({})
    expect(calls).toHaveLength(0)
  })

  test.fails('BUG-5: the 30s timeout stops covering the request once headers arrive', async () => {
    vi.useFakeTimers()
    let signal!: AbortSignal
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      signal = init.signal!
      return { ok: true, json: () => new Promise(() => {}) }
    })
    void client.getPurchaseStatus('p')
    await vi.advanceTimersByTimeAsync(31_000)
    expect(signal.aborted).toBe(true)
  })

  test.fails('BUG-6: plaintext http to a shatale.com host is accepted with a key', () => {
    const r = spawnSync('node', [resolve(root, 'dist/index.js')], {
      env: { ...process.env, SHATALE_API_KEY: 'sk_sandbox_FAKE', SHATALE_MODE: '', SHATALE_API_URL: 'http://api.shatale.com' },
      input: '',
      encoding: 'utf8',
      timeout: 10_000,
    })
    expect(r.status).toBe(1)
  })

  test.fails('BUG-7: the quickstart resource names a package other than this one', () => {
    const name = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).name
    const source = readFileSync(resolve(root, 'src/index.ts'), 'utf8')
    expect(source.match(/^npx (\S+)$/m)![1]).toBe(name)
  })
})
