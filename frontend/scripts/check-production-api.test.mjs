import { test } from 'vitest'
import assert from 'node:assert/strict'
import { checkApi, waitForApi } from './check-production-api.mjs'

const base = 'https://example.org/api/'
const ready = { status: 'ok', database: 'postgresql', database_fallback_active: false }
function mock(data, authorization = 'Authorization') {
  return async (url, options) => {
    if (url === base + 'health') return Response.json({ success: true, data })
    assert.equal(options.method, 'OPTIONS')
    return new Response(null, { headers: {
      'Access-Control-Allow-Origin': 'https://diabetes-expert-system-chi.vercel.app',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': authorization,
    } })
  }
}
test('accepts a ready PostgreSQL API with dashboard CORS', () => checkApi(base, mock(ready)))
test('rejects database fallback and errors', async () => {
  await assert.rejects(checkApi(base, mock({ ...ready, database: 'sqlite' })), /PostgreSQL/)
  await assert.rejects(checkApi(base, async () => new Response(null, { status: 503 })), /503/)
})
test('rejects missing authorization preflight', () =>
  assert.rejects(checkApi(base, mock(ready, 'Content-Type')), /preflight/))

test('waits through a short Render restart and still rejects a persistent outage', async () => {
  let calls = 0
  const delays = []
  const pause = async ms => delays.push(ms)
  await waitForApi(async () => {
    if (++calls < 4) throw new Error('HTTP 503')
  }, pause)
  assert.deepEqual(delays, [5000, 15000, 30000])
  await assert.rejects(waitForApi(async () => { throw new Error('HTTP 503') }, pause), /503/)
})
