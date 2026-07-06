import fs from 'node:fs'
import path from 'node:path'
import { JWK } from 'jose'

// We look for a jwks.json file in the root directory.
// This file contains PRIVATE keys — never commit it or serve it over HTTP.
// The public JWKS served at /.well-known/jwks.json is derived automatically
// by the OAuth client (see `client.jwks` in index.ts).
const KEY_PATH = path.join(process.cwd(), 'jwks.json')

export const getJwks = () => {
  if (!fs.existsSync(KEY_PATH)) {
    return null
  }
  try {
    const content = fs.readFileSync(KEY_PATH, 'utf-8')
    return JSON.parse(content) as { keys: JWK[] }
  } catch (e) {
    console.error('Failed to parse jwks.json', e)
    return null
  }
}
