import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { checkServer, serverIP } from '../mobile/personal-api.ts'

test('accepts a pasted HTTPS address or an IPv4 literal only', () => {
  for (const address of ['203.0.113.7', ' https://203.0.113.7/ ']) {
    assert.equal(serverIP(address), '203.0.113.7')
  }
  for (const address of [
    'http://203.0.113.7',
    '203.0.113.7:8080',
    '203.0.113.7/account',
    '203.0.113.7@another.test',
    '203.0.113.7?query',
    '203.0.113.07',
    '203.0.113.256',
    '203.0.113',
    '::1',
    'localhost',
    '127.0.0.1',
    '0.0.0.0',
    '10.0.0.1',
    '192.168.0.1',
    '172.16.0.1',
    '169.254.169.254',
  ])
    assert.equal(serverIP(address), undefined, address)
})

test('probes the public demo route without a session and rejects redirects or an invalid server', async (t) => {
  const ip = '203.0.113.7'
  const url = 'https://203.0.113.7/mobile/api/v1/demo/statement'
  const ok = { ok: true, url, json: async () => ({ demo: true, balance: '0.00', operations: [] }) }
  const request = t.mock.method(globalThis, 'fetch', async () => ok)
  await assert.rejects(checkServer('127.0.0.1'))
  assert.equal(request.mock.callCount(), 0)
  await checkServer(ip)
  const [route, options] = request.mock.calls[0].arguments
  assert.equal(route, url)
  assert.equal(options.credentials, 'omit')
  assert.equal(options.headers, undefined)
  for (const change of [{ ok: false }, { url: 'https://example.org/' }, { json: async () => ({}) }]) {
    request.mock.mockImplementation(async () => ({ ...ok, ...change }))
    await assert.rejects(checkServer(ip))
  }
  request.mock.mockImplementation(async () => {
    throw new Error('TLS')
  })
  await assert.rejects(checkServer(ip), /TLS/)
})
