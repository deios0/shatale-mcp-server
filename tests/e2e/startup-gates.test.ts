/**
 * Which tools a given environment unlocks, and which environments refuse to
 * start. Every spawn points SHATALE_API_URL at localhost or exits before any
 * request, and uses fake keys.
 */
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, test, expect } from 'vitest'
import { McpTestClient } from '../harness/mcpClient'

const LOCAL = 'http://127.0.0.1:9'

async function withServer<T>(env: Record<string, string>, fn: (c: McpTestClient) => Promise<T>): Promise<T> {
  const client = new McpTestClient(
    { SHATALE_API_KEY: '', SHATALE_MODE: '', SHATALE_MONEY_GO: '', SHATALE_API_URL: LOCAL, ...env },
    'startup-gates',
  )
  try {
    await client.initialize()
    return await fn(client)
  } finally {
    client.close()
  }
}

function boot(env: Record<string, string>) {
  return spawnSync('node', [resolve(import.meta.dirname, '../../dist/index.js')], {
    env: { ...process.env, SHATALE_API_KEY: '', SHATALE_MODE: '', SHATALE_MONEY_GO: '', SHATALE_API_URL: LOCAL, ...env },
    input: '',
    encoding: 'utf8',
    timeout: 10_000,
  })
}

const live = { SHATALE_API_KEY: 'sk_live_FAKE', SHATALE_MODE: 'live' }
const MONEY_TOOLS = ['request_purchase', 'request_temporary_credentials']

describe('live mode money gate', () => {
  test.each(['', '   ', 'false', 'FALSE', '0', 'no', 'off', 'null', 'undefined', ' Off '])(
    'SHATALE_MONEY_GO=%j registers onboarding but no money tools',
    async (value) => {
      const tools = await withServer({ ...live, SHATALE_MONEY_GO: value }, (c) => c.listTools())
      expect(tools).toContain('register_user_profile')
      for (const t of MONEY_TOOLS) expect(tools).not.toContain(t)
    },
  )

  test('a real money-GO token registers money tools and no sandbox tools', async () => {
    const tools = await withServer({ ...live, SHATALE_MONEY_GO: 'go-code' }, (c) => c.listTools())
    for (const t of MONEY_TOOLS) expect(tools).toContain(t)
    expect(tools.filter((t) => t.startsWith('sandbox_'))).toEqual([])
  })
})

describe('startup refusals', () => {
  test.each([
    ['an unrecognised key prefix', { SHATALE_API_KEY: 'pk_whatever' }, 'unrecognized API key'],
    ['a look-alike API host', { SHATALE_API_URL: 'https://evilshatale.com' }, 'Untrusted API URL'],
    ['a shatale.com-prefixed foreign host', { SHATALE_API_URL: 'https://api.shatale.com.evil.test' }, 'Untrusted API URL'],
    ['plaintext http to a shatale.com host with a key', { SHATALE_API_KEY: 'sk_sandbox_FAKE', SHATALE_API_URL: 'http://api.shatale.com' }, 'is not TLS'],
    ['live intent with a sandbox key', { SHATALE_API_KEY: 'sk_sandbox_x', SHATALE_MODE: 'live' }, 'requires a live key'],
  ])('refuses %s', (_name, env, message) => {
    const r = boot(env as Record<string, string>)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain(message)
    expect(r.stderr).not.toContain('server started')
  })
})

describe('API URL transport', () => {
  test.each(['http://127.0.0.1:9', 'http://localhost:9', 'https://api.shatale.com'])(
    'a key with %s is accepted',
    (url) => {
      const r = boot({ SHATALE_API_KEY: 'sk_sandbox_FAKE', SHATALE_API_URL: url })
      expect(r.status).toBe(0)
      expect(r.stderr).not.toContain('is not TLS')
    },
  )

  test('plaintext http to a shatale.com host is fine without a key (guest sends none)', () => {
    const r = boot({ SHATALE_API_URL: 'http://api.shatale.com' })
    expect(r.status).toBe(0)
    expect(r.stderr).not.toContain('is not TLS')
  })
})

describe('resources and prompts', () => {
  const prompt = async (name: string, args: Record<string, string> = {}) =>
    withServer({}, async (c) => (await c.send('prompts/get', { name, arguments: args })).result.messages[0].content.text as string)

  test('the quickstart names the package exactly as package.json does', async () => {
    const name = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../package.json'), 'utf8')).name
    const res = await withServer({}, (c) => c.send('resources/read', { uri: 'shatale://guides/quickstart' }))
    const body = res.result.contents[0].text as string
    expect(body.match(/^npx (\S+)$/m)![1]).toBe(name)
    expect(body).not.toContain('@shatale/mcp-server')
  })

  test('an unknown resource is an error, not empty content', async () => {
    const res = await withServer({}, (c) => c.send('resources/read', { uri: 'shatale://guides/nope' }))
    expect(res).toMatchObject({ error: { message: expect.stringContaining('Resource not found') } })
  })

  test('an unknown prompt is an error', async () => {
    const res = await withServer({}, (c) => c.send('prompts/get', { name: 'nope' }))
    expect(res).toMatchObject({ error: { message: expect.stringContaining('Prompt not found') } })
  })

  test('shopping-agent uses the caller budget', async () => {
    expect(await prompt('shopping-agent', { budget: '42' })).toContain('budget of 42 EUR')
  })

  test.each([
    ['shopping-agent', 'budget of 1000 EUR'],
    ['travel-agent', 'budget 5000 EUR'],
    ['policy-designer', 'will be used for: general'],
  ])('%s has a default when no argument is given', async (name, expected) => {
    expect(await prompt(name)).toContain(expected)
  })

  test('test-my-setup names the agent only when one is given', async () => {
    expect(await prompt('test-my-setup', { agent_id: 'ag_7' })).toContain('for agent ag_7.')
    expect(await prompt('test-my-setup')).toContain('my Shatale setup.')
  })
})
