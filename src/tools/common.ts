import type { ShataleClient } from '../client.js'
import type { ToolDefinition, ToolModule } from '../types.js'
import { jsonResult, textResult } from '../types.js'
import { isMoneyGo } from '../money-go.js'

export function createCommonTools(client: ShataleClient, getTools: () => ToolDefinition[]): ToolModule {
  const apiKey = process.env.SHATALE_API_KEY ?? ''
  const isGuest = !apiKey
  const isSandbox = apiKey.startsWith('sh_test_') || apiKey.startsWith('sk_test_') || apiKey.startsWith('sk_sandbox_')
  const mode = isGuest ? 'guest' : isSandbox ? 'sandbox' : 'production'

  return {
    tools: [
      {
        name: 'list_capabilities',
        description:
          'Lists all capabilities currently available on this MCP server, based on the configured API key mode.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'list_mcc_codes',
        description:
          'Search or list MCC (Merchant Category Codes) used for spending policy configuration.',
        inputSchema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'Search query to filter MCC codes (e.g. "airline", "software", "restaurant")',
            },
          },
        },
      },
    ],
    handlers: {
      list_capabilities: async () => handleListCapabilities(mode, isMoneyGo(), getTools()),

      list_mcc_codes: async (args) => {
        try {
          const result = await client.listMCCCodes(
            args.query ? String(args.query) : undefined,
          )
          return jsonResult(result)
        } catch (err) {
          return textResult(`API error: ${err instanceof Error ? err.message : String(err)}`, true)
        }
      },
    },
  }
}

function handleListCapabilities(mode: string, moneyGo: boolean, tools: ToolDefinition[]) {
  let description = ''

  switch (mode) {
    case 'guest':
      description = 'Guest mode -- no API key configured. Set SHATALE_API_KEY to unlock more tools.'
      break
    case 'sandbox':
      description =
        'Sandbox mode -- using a sandbox API key. request_purchase is disabled here ' +
        '(it is not sandbox-gated on the backend); use sandbox_simulate_authorization instead.'
      break
    case 'production':
      description = moneyGo
        ? 'Production mode -- using live API key. Real purchases enabled.'
        : 'Production mode -- using live API key. Real purchases are NOT enabled: ' +
          'SHATALE_MONEY_GO is not set, so purchase and credential tools are not registered.'
      break
  }

  // One line per registered tool: its name and the first sentence of its description.
  const lines = tools.map((t) => `- ${t.name} -- ${t.description.replace(/^Entry point\. /, '').split(/(?<=\.)\s+(?=[A-Z])/)[0]}`)

  return textResult(`# Shatale MCP Server -- ${mode} mode

${description}

## Available tools

${lines.join('\n')}`)
}
