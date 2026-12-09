import assert from 'node:assert/strict'
import test from 'node:test'
import { getAllowedOrigins } from '../config/origins.js'

test('production requires an explicit HTTPS origin allowlist', () => {
  assert.throws(
    () => getAllowedOrigins({ NODE_ENV: 'production' }),
    /at least one HTTPS frontend origin/,
  )
  assert.deepEqual(
    getAllowedOrigins({
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://pulseworks.example,https://www.pulseworks.example',
    }),
    ['https://pulseworks.example', 'https://www.pulseworks.example'],
  )
})

test('production rejects insecure or non-origin CORS entries', () => {
  for (const CORS_ORIGINS of [
    'http://pulseworks.example',
    'https://pulseworks.example/path',
    'not-a-url',
  ]) {
    assert.throws(
      () => getAllowedOrigins({ NODE_ENV: 'production', CORS_ORIGINS }),
      /only valid HTTPS frontend origins/,
    )
  }
})

test('development keeps a localhost origin when none is configured', () => {
  assert.deepEqual(
    getAllowedOrigins({ NODE_ENV: 'development' }),
    ['http://localhost:5173'],
  )
})
