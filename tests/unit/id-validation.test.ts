/** Every tool that takes an id into the request path must refuse a bad one before any request. */
import { describe, test, expect, afterEach, vi } from 'vitest'
import { ShataleClient } from '../../src/client.js'
import { createCredentialTools } from '../../src/tools/credentials.js'
import { createOnboardingTools } from '../../src/tools/onboarding.js'
import { createCatalogTools } from '../../src/tools/catalog.js'
import { createSandboxTools } from '../../src/tools/sandbox.js'
import { stubFetch, text } from '../harness/stubFetch.js'

const client = new ShataleClient('http://mock', 'sk_sandbox_x')
const handlers = {
  ...createCredentialTools(client).handlers,
  ...createOnboardingTools(client).handlers,
  ...createCatalogTools(client).handlers,
  ...createSandboxTools(client).handlers,
}

afterEach(() => vi.unstubAllGlobals())

describe.each([
  ['get_credential_status', 'credential_request_id'],
  ['get_onboarding_status', 'session_id'],
  ['get_merchant_details', 'merchant_id'],
  ['sandbox_complete_onboarding', 'user_id'],
  ['sandbox_approve_purchase', 'purchase_id'],
])('%s id validation', (tool, field) => {
  test.each([
    ['missing', {}],
    ['empty', { [field]: '' }],
    ['numeric', { [field]: 42 }],
    ['null', { [field]: null }],
    ['object', { [field]: {} }],
  ])(`%s ${field} is rejected before any request`, async (_name, args) => {
    const calls = stubFetch()
    const r = await handlers[tool](args)
    expect(r.isError).toBe(true)
    expect(text(r)).toContain(`Invalid input: ${field}`)
    expect(calls).toHaveLength(0)
  })

  test(`a valid ${field} is sent`, async () => {
    const calls = stubFetch()
    await handlers[tool]({ [field]: 'id-1' })
    expect(calls).toHaveLength(1)
    expect(calls[0].url + JSON.stringify(calls[0].body ?? '')).toContain('id-1')
  })
})

describe('sandbox_approve_purchase request_id alias', () => {
  test('is still accepted', async () => {
    const calls = stubFetch()
    await handlers.sandbox_approve_purchase({ request_id: 'id-2' })
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toContain('id-2')
  })
})
