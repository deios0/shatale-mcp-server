import { vi } from 'vitest'

export interface Call {
  method: string
  url: string
  body: any
}

/** Replace global fetch so tool handlers run through the real client with no network. */
export function stubFetch(status = 200, payload: unknown = { ok: true }): Call[] {
  const calls: Call[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ method: init.method!, url, body: init.body ? JSON.parse(init.body as string) : undefined })
    return new Response(JSON.stringify(payload), { status })
  })
  return calls
}

export const text = (r: { content: Array<{ text: string }> }): string => r.content[0].text
export const errorCode = (r: { content: Array<{ text: string }> }): string => JSON.parse(text(r)).error.code
