import type { ShataleClient } from './client.js'
import { createGuestTools } from './tools/guest.js'
import { createPurchaseTools } from './tools/purchase.js'
import { createCredentialTools } from './tools/credentials.js'
import { createSandboxTools } from './tools/sandbox.js'
import { createOnboardingTools } from './tools/onboarding.js'
import { createCatalogTools } from './tools/catalog.js'
import { createCommonTools } from './tools/common.js'
import type { ToolDefinition, ToolHandler, ToolModule } from './types.js'

export interface ModeFlags {
  isGuest: boolean
  isSandbox: boolean
  isLive: boolean
  moneyGo: boolean
}

/** Which tools a mode unlocks. The single source for tools/list and list_capabilities. */
export function buildToolRegistry(client: ShataleClient, flags: ModeFlags): ToolModule {
  const { isGuest, isSandbox, isLive, moneyGo } = flags
  const tools: ToolDefinition[] = []
  const handlers: Record<string, ToolHandler> = {}

  function registerModule(mod: ToolModule) {
    tools.push(...mod.tools)
    Object.assign(handlers, mod.handlers)
  }

  // Always register guest + common + catalog tools.
  // explain_shatale and list_capabilities report the live tool list, so their
  // getters are lazy: they read `tools` at call time, after every module below
  // has registered.
  registerModule(
    createGuestTools({
      isGuest,
      isSandbox,
      isLive,
      moneyEnabled: moneyGo,
      getToolNames: () => tools.map((t) => t.name),
    }),
  )
  registerModule(createCommonTools(client, () => tools))
  registerModule(createCatalogTools(client))

  // Register authenticated tools once a key is present.
  if (!isGuest) {
    // Onboarding moves no money and touches no PAN — available in demo and live.
    registerModule(createOnboardingTools(client))

    if (isSandbox) {
      // Demo: request_purchase is registered but client-blocked (steers to the
      // side-effect-free simulator); sandbox lifecycle helpers are live.
      registerModule(createPurchaseTools(client, { isSandbox: true }))
      registerModule(createCredentialTools(client))
      registerModule(createSandboxTools(client))
    } else if (isLive && moneyGo) {
      // Live + explicit money-GO: real purchase/credentials. Without money-GO,
      // live mode is onboarding-only (can drive registration, cannot move money).
      registerModule(createPurchaseTools(client, { isSandbox: false }))
      registerModule(createCredentialTools(client))
    }
  }

  return { tools, handlers }
}
