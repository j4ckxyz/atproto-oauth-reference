import { generateKeyPair, exportJWK } from 'jose'
import fs from 'node:fs'
import path from 'node:path'

async function generate() {
  console.log('Generating ES256 keypair...')
  // `extractable: true` is required: jose v6 (WebCrypto) generates
  // non-extractable keys by default, which cannot be exported as JWK.
  const { privateKey, publicKey } = await generateKeyPair('ES256', { extractable: true })

  const privateJwk = await exportJWK(privateKey)
  const publicJwk = await exportJWK(publicKey)

  // Add Key ID (kid) - required for matching keys in a set.
  // Use a unique kid per key so old keys can be rotated out later.
  const kid = `key-${Date.now()}`
  privateJwk.kid = kid
  privateJwk.alg = 'ES256'

  publicJwk.kid = kid
  publicJwk.alg = 'ES256'
  publicJwk.use = 'sig'

  const jwks = {
    keys: [privateJwk], // The private set contains all info — keep it secret
  }

  const publicJwks = {
    keys: [publicJwk], // The public set only contains safe info
  }

  const filePath = path.join(process.cwd(), 'jwks.json')
  const publicFilePath = path.join(process.cwd(), 'public-jwks.json')

  console.log(`Writing private keys to ${filePath}...`)
  fs.writeFileSync(filePath, JSON.stringify(jwks, null, 2))

  console.log(`Writing public keys to ${publicFilePath}...`)
  fs.writeFileSync(publicFilePath, JSON.stringify(publicJwks, null, 2))

  console.log('Done! You now have a confidential client keypair.')
  console.log('NOTE: confidential mode also requires PUBLIC_URL to be set to your')
  console.log('public https:// origin — confidential clients cannot run on localhost.')
}

generate().catch(console.error)
