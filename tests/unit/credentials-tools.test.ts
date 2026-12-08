import { describe, test, expect, afterEach, vi } from 'vitest'
import { ShataleClient } from '../../src/client.js'
import { createCredentialTools } from '../../src/tools/credentials.js'
import { stubFetch, text, errorCode } from '../harness/stubFetch.js'

const { handlers } = createCredentialTools(new ShataleClient('http://mock', 'sk_sandbox_x'))
const args = { publisher_user_id: 'u', agent_id: 'a', merchant_domain: 'shop.test', purpose: 'p' }
const issue = (over: Record<string, unknown> = {}) => handlers.request_temporary_credentials({ ...args, ...over })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('request_temporary_credentials', () => {
  test.each(['publisher_user_id', 'agent_id', 'merchant_domain', 'purpose'])(
    'empty %s is rejected before any request',
    async (field) => {
      const calls = stubFetch()
      const r = await issue({ [field]: '' })
      expect(r.isError).toBe(true)
      expect(text(r)).toContain(`${field} is required`)
      expect(calls).toHaveLength(0)
    },
  )

  test('masks a relay password to its first and last two characters', async () => {
    stubFetch(200, { generated_password: 'abSECRETyz' })
    const out = JSON.parse(text(await issue()))
    expect(out.generated_password).toBe('ab******yz')
    expect(out._password_note).toMatch(/relay-only/)
  })

  test('a five-character password hides the middle character', async () => {
    stubFetch(200, { generated_password: 'abXyz' })
    expect(JSON.parse(text(await issue())).generated_password).toBe('ab*yz')
  })

  test('a password of four characters or fewer is fully masked', async () => {
    stubFetch(200, { generated_password: 'wxyz' })
    expect(JSON.parse(text(await issue())).generated_password).toBe('****')
  })

  test('adds no password fields when the backend sends none', async () => {
    stubFetch(200, { credential_id: 'c1' })
    expect(JSON.parse(text(await issue()))).toEqual({ credential_id: 'c1' })
  })

  test('an explicit idempotency_key is sent unchanged', async () => {
    const calls = stubFetch()
    await issue({ idempotency_key: 'mine-1' })
    expect(calls[0].body.idempotency_key).toBe('mine-1')
  })

  test('derived key is stable within an hour and changes in the next one', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const calls = stubFetch()
    for (const at of ['2026-01-01T10:00:00Z', '2026-01-01T10:59:59Z', '2026-01-01T11:00:00Z']) {
      vi.setSystemTime(new Date(at))
      await issue()
    }
    const [a, b, c] = calls.map((x) => x.body.idempotency_key)
    expect(a).toMatch(/^mcp-cred-[0-9a-f]{32}$/)
    expect(b).toBe(a)
    expect(c).not.toBe(a)
  })

  test.each(['publisher_user_id', 'agent_id', 'merchant_domain', 'purpose'])(
    'derived key depends on %s',
    async (field) => {
      vi.useFakeTimers({ toFake: ['Date'] })
      const calls = stubFetch()
      await issue()
      await issue({ [field]: 'other' })
      expect(calls[1].body.idempotency_key).not.toBe(calls[0].body.idempotency_key)
    },
  )

  test('HTTP 401 surfaces as auth_failed', async () => {
    stubFetch(401)
    const r = await issue()
    expect(r.isError).toBe(true)
    expect(errorCode(r)).toBe('auth_failed')
  })

  test('a network failure maps to credentials_failed without leaking the cause', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('ECONNREFUSED 10.0.0.7')
    })
    const r = await issue()
    expect(errorCode(r)).toBe('credentials_failed')
    expect(text(r)).not.toContain('10.0.0.7')
  })
})

describe('get_credential_status', () => {
  test('URL-encodes the id so it cannot change the route', async () => {
    const calls = stubFetch()
    await handlers.get_credential_status({ credential_request_id: 'a/b?c' })
    expect(calls[0]).toMatchObject({ method: 'GET', url: 'http://mock/v1/credentials/a%2Fb%3Fc' })
  })

  test('HTTP 404 surfaces as not_found', async () => {
    stubFetch(404)
    const r = await handlers.get_credential_status({ credential_request_id: 'nope' })
    expect(r.isError).toBe(true)
    expect(errorCode(r)).toBe('not_found')
  })

  test('an unreadable response maps to credential_status_failed', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('boom')
    })
    expect(errorCode(await handlers.get_credential_status({ credential_request_id: 'c' }))).toBe('credential_status_failed')
  })
})
