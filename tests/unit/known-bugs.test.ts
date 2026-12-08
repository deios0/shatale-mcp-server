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
  test.fails('BUG-7: the quickstart resource names a package other than this one', () => {
    const name = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).name
    const source = readFileSync(resolve(root, 'src/index.ts'), 'utf8')
    expect(source.match(/^npx (\S+)$/m)![1]).toBe(name)
  })
})
