import { describe, test, expect, afterEach, vi } from 'vitest'
import { ShataleClient } from '../../src/client.js'
import { createOnboardingTools } from '../../src/tools/onboarding.js'
import { stubFetch, text, errorCode } from '../harness/stubFetch.js'

const { handlers } = createOnboardingTools(new ShataleClient('http://mock', 'sk_sandbox_x'))
const args = { publisher_user_id: 'u', user_claims: { email: 'x@example.com' } }
const register = (over: Record<string, unknown> = {}) => handlers.register_user_profile({ ...args, ...over })

afterEach(() => vi.unstubAllGlobals())

describe('register_user_profile', () => {
  test.each([
    ['empty publisher_user_id', { publisher_user_id: '' }, 'publisher_user_id is required'],
    ['bad email', { user_claims: { email: 'nope' } }, 'valid email is required'],
    ['three-letter country', { user_claims: { email: 'x@example.com', country: 'FRA' } }, '2-letter ISO code'],
    ['unknown intended_use', { intended_use: 'marketing' }, 'intended_use'],
  ])('%s is rejected before any request', async (_name, over, message) => {
    const calls = stubFetch()
    const r = await register(over)
    expect(r.isError).toBe(true)
    expect(text(r)).toContain(message)
    expect(calls).toHaveLength(0)
  })

  test('intended_use defaults to general', async () => {
    const calls = stubFetch()
    await register()
    expect(calls[0].body.intended_use).toBe('general')
  })

  test('fields outside the schema are not forwarded upstream', async () => {
    const calls = stubFetch()
    await register({ user_claims: { email: 'x@example.com', ssn: '123' }, is_verified: true })
    expect(calls[0].body).toEqual({ ...args, intended_use: 'general' })
  })

  test('a network failure maps to registration_failed', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('boom')
    })
    const r = await register()
    expect(r.isError).toBe(true)
    expect(errorCode(r)).toBe('registration_failed')
  })
})

describe('get_onboarding_status', () => {
  test('URL-encodes the session id', async () => {
    const calls = stubFetch()
    await handlers.get_onboarding_status({ session_id: 's/1' })
    expect(calls[0].url).toBe('http://mock/v1/onboarding/sessions/s%2F1')
  })

  test('a network failure maps to onboarding_status_failed', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new Error('boom')
    })
    const r = await handlers.get_onboarding_status({ session_id: 's' })
    expect(r.isError).toBe(true)
    expect(errorCode(r)).toBe('onboarding_status_failed')
  })
})
