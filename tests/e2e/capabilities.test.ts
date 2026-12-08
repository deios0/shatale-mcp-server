/** list_capabilities must name exactly the tools the server registered, in every mode. */
import { describe, test, expect } from 'vitest'
import { McpTestClient } from '../harness/mcpClient'

const live = { SHATALE_API_KEY: 'sk_live_FAKE', SHATALE_MODE: 'live' }

describe('list_capabilities matches tools/list', () => {
  test.each([
    ['guest', {}],
    ['sandbox', { SHATALE_API_KEY: 'sk_sandbox_FAKE' }],
    ['production with money-GO', { ...live, SHATALE_MONEY_GO: 'go-code' }],
    ['production without money-GO', live],
  ])('%s', async (_mode, env: Record<string, string>) => {
    const client = new McpTestClient(
      { SHATALE_API_KEY: '', SHATALE_MODE: '', SHATALE_MONEY_GO: '', SHATALE_API_URL: 'http://127.0.0.1:9', ...env },
      'capabilities',
    )
    try {
      await client.initialize()
      const registered = await client.listTools()
      const out = (await client.callTool('list_capabilities')).content[0].text as string
      const listed = [...out.matchAll(/^- (\S+) -- \S/gm)].map((m) => m[1])
      expect(registered.length).toBeGreaterThan(0)
      expect([...listed].sort()).toEqual([...registered].sort())
    } finally {
      client.close()
    }
  })
})
