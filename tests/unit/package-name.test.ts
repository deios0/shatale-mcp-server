/** The package is published under package.json's name; the scoped name does not install. */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, test, expect } from 'vitest'

const root = resolve(import.meta.dirname, '../..')

function filesUnder(path: string): string[] {
  if (!statSync(join(root, path)).isDirectory()) return [path]
  return readdirSync(join(root, path)).flatMap((entry) => filesUnder(join(path, entry)))
}

describe('package name', () => {
  test('no user-facing file mentions @shatale/mcp-server', () => {
    const readmes = readdirSync(root).filter((f) => f.startsWith('README'))
    expect(readmes.length).toBeGreaterThan(0)
    const hits = ['smithery.yaml', ...readmes, 'demo', 'src'].flatMap(filesUnder).flatMap((file) =>
      readFileSync(join(root, file), 'utf8')
        .split('\n')
        .flatMap((line, i) => (line.includes('@shatale/mcp-server') ? [`${file}:${i + 1}`] : [])),
    )
    expect(hits).toEqual([])
  })
})
