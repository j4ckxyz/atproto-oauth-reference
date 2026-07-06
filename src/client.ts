import { NodeOAuthClient, JoseKey } from '@atproto/oauth-client-node'
import { SessionStore, StateStore } from './storage'
import { getJwks } from './keys'

const PORT = Number(process.env.PORT ?? 3000)

// Public HTTPS origin of the deployed app, e.g. "https://myapp.example.com".
// Required for confidential mode: the Authorization Server must be able to
// fetch the client metadata document and JWKS from the public web.
const PUBLIC_URL = process.env.PUBLIC_URL?.replace(/\/$/, '')

// All scopes this client might request. `atproto` is mandatory for every
// atproto OAuth session and grants identity authentication only — which is
// all this demo needs (it only reads the user's public profile record).
//
// If your app WRITES data, add granular scopes restricted to your app's own
// lexicons (see docs/SCOPES.md), e.g.:
//   'atproto repo:com.example.post repo:com.example.like blob:*/*'
//
// AVOID `transition:generic`: it grants write access to EVERY collection in
// the user's repo, so your app could modify other apps' data (and a leak of
// your session compromises all of it).
export const SCOPE = 'atproto'

/**
 * Simple in-process lock, required because refresh tokens are single-use in
 * the atproto OAuth profile: two concurrent refreshes with the same token
 * would revoke the session. Use a distributed lock (e.g. Redis) if you run
 * multiple server instances.
 */
const locks = new Map<string, Promise<void>>()
const requestLock = async <T>(name: string, fn: () => T | PromiseLike<T>): Promise<T> => {
  const prev = locks.get(name) ?? Promise.resolve()
  const run = prev.then(() => fn())
  locks.set(name, run.then(() => undefined, () => undefined))
  return run
}

export const createClient = async () => {
  const jwks = getJwks()

  // Per the atproto OAuth spec, the `http://localhost` development exception
  // only supports PUBLIC clients (`token_endpoint_auth_method: none`).
  // A confidential client needs an `https://` client_id whose metadata and
  // JWKS the Authorization Server can fetch from the public web, so we only
  // enable confidential mode when a public HTTPS origin is configured.
  const isConfidential = !!jwks && !!PUBLIC_URL?.startsWith('https://')
  if (jwks && !isConfidential) {
    console.warn(
      'jwks.json found, but PUBLIC_URL is not set to an https:// origin. ' +
        'Confidential clients cannot run on localhost (the loopback exception is public-only). ' +
        'Falling back to PUBLIC loopback mode.',
    )
  }

  console.log(`Initializing OAuth Client in ${isConfidential ? 'CONFIDENTIAL' : 'PUBLIC (loopback)'} mode.`)

  if (isConfidential) {
    return new NodeOAuthClient({
      clientMetadata: {
        // CONFIDENTIAL CLIENT METADATA
        // The client_id is the public URL where this exact JSON document is
        // served (see the /oauth-client-metadata.json route in index.ts).
        client_name: 'ATProto OAuth Reference (Confidential)',
        client_id: `${PUBLIC_URL}/oauth-client-metadata.json`,
        client_uri: PUBLIC_URL!,
        redirect_uris: [`${PUBLIC_URL}/oauth/callback`],
        scope: SCOPE,
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        application_type: 'web',
        token_endpoint_auth_method: 'private_key_jwt',
        token_endpoint_auth_signing_alg: 'ES256',
        // Either `jwks` (inline) or `jwks_uri` is allowed, but not both.
        // We serve the public keys at this URL (see index.ts).
        jwks_uri: `${PUBLIC_URL}/.well-known/jwks.json`,
        dpop_bound_access_tokens: true,
      },
      // The keyset must be Key instances (private keys), not a raw JWKS object.
      keyset: await Promise.all(jwks!.keys.map((k) => JoseKey.fromJWK(JSON.stringify(k)))),
      stateStore: new StateStore(),
      sessionStore: new SessionStore(),
      requestLock,
    })
  }

  // PUBLIC (loopback) CLIENT
  // Special spec exception for development: client_id origin must be exactly
  // `http://localhost` with NO port and NO path. Metadata is declared via
  // query parameters instead of a hosted document. The redirect_uri must use
  // a loopback IP (`http://127.0.0.1` or `http://[::1]`) — not `localhost` —
  // and port numbers are ignored when matching.
  const redirectUri = `http://127.0.0.1:${PORT}/oauth/callback`
  const loopbackClientId = `http://localhost?${new URLSearchParams({
    redirect_uri: redirectUri,
    scope: SCOPE,
  })}`

  return new NodeOAuthClient({
    clientMetadata: {
      client_id: loopbackClientId,
      client_name: 'ATProto OAuth Reference (Public/Loopback)',
      redirect_uris: [redirectUri],
      scope: SCOPE,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      // The spec defines loopback clients as `native` with no client auth.
      application_type: 'native',
      token_endpoint_auth_method: 'none',
      dpop_bound_access_tokens: true,
    },
    stateStore: new StateStore(),
    sessionStore: new SessionStore(),
    requestLock,
  })
}
