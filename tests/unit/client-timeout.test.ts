import { describe, test, expect, afterEach, vi } from 'vitest'
import { ShataleClient } from '../../src/client.js'

const client = new ShataleClient('http://mock', 'sk_live_x')

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('request timeout', () => {
  test('the 30s timeout still covers the request once headers have arrived', async () => {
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

  test('a body that never arrives rejects once the signal aborts', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => ({
      ok: true,
      json: () =>
        new Promise((_resolve, reject) => {
          init.signal!.addEventListener('abort', () => reject(new Error('aborted')))
        }),
    }))
    const outcome = client.getPurchaseStatus('p').then(
      () => 'resolved',
      (e: Error) => e.message,
    )
    await vi.advanceTimersByTimeAsync(31_000)
    expect(await outcome).toBe('aborted')
  })

  test('a body that arrives in time is returned and the timer is released', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ ok: 1 }) }))
    await expect(client.getPurchaseStatus('p')).resolves.toEqual({ ok: 1 })
    expect(vi.getTimerCount()).toBe(0)
  })
})
