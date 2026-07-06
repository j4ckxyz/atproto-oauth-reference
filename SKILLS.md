---
name: atproto-oauth
description: Implement "Sign in with the Atmosphere" (AT Protocol / Bluesky OAuth) in an app. Covers client metadata, loopback dev setup, public vs confidential clients, scopes, identity verification, session storage, and login UX. Use when adding atproto/Bluesky login or authenticated PDS access to any application.
---

# SKILLS.md — AT Protocol OAuth Agent Quick Reference

You are adding **atproto OAuth** ("Sign in with the Atmosphere") to an application. Follow this file top to bottom. The working reference implementation lives in this repo (`src/`), and the authoritative spec is <https://atproto.com/specs/oauth>.

## Terminology (get this right in UI copy)

- The network is the **Atmosphere** (the AT Protocol network). **Bluesky is one app on it, not the network itself.** Prefer button text like **"Sign in with the Atmosphere"** or "Sign in with your AT Protocol account"; "Sign in with Bluesky" is acceptable for Bluesky-centric apps but is technically narrower.
- **Handle**: human-readable, domain-shaped, *mutable* identifier (`alice.bsky.social`, `alice.com`).
- **DID**: permanent account identifier (`did:plc:...` or `did:web:...`). **Always key your database on the DID, never the handle.**
- **PDS**: the user's Personal Data Server — the "Resource Server" you make API calls to. Every user can be on a *different* PDS. **Never hardcode `bsky.social`.**
- **Authorization Server**: the PDS itself or an "entryway" in front of it. Discovered, never assumed.

## Rule zero: use an official client library

Do **not** hand-roll the protocol. The atproto profile mandates PKCE, PAR, DPoP with server nonces, client-metadata discovery, identity resolution, and issuer/`sub` verification — the official SDKs do all of it:

| Environment | Package |
|---|---|
| Node backend (recommended for web apps) | `@atproto/oauth-client-node` |
| Browser-only SPA | `@atproto/oauth-client-browser` |
| API calls after login | `@atproto/api` (`Agent`) |
| Other languages | Python/Go/etc. community SDKs; see https://atproto.com/sdks |

Everything below uses the Node client, mirroring `src/` in this repo.

## Decision 1 — Public or confidential client?

- **Public client**: no signing key. Sessions capped (~2 weeks max per spec guidance). Only option for localhost dev and for pure browser apps.
- **Confidential client**: backend holds an ES256 private key, publishes the public JWK, authenticates with `private_key_jwt`. Gets long-lived sessions. **Requires a public `https://` origin** — the Authorization Server must fetch your metadata and JWKS from the open web, so confidential mode is impossible on localhost.

Recommendation: any app with a backend should ship as a **confidential** client in production, and use the public loopback client during development (this repo does exactly that switch — see `src/client.ts`).

## Decision 2 — Scopes (least privilege, always)

Build your scope string as: `atproto` (mandatory) **+** granular scopes for exactly what your app does.

| Scope | Grants | Example |
|---|---|---|
| `atproto` | Identity authentication only (account DID in `sub`). No resource access. **Always required.** | `atproto` |
| `repo:<nsid>` | Create/update/delete records in ONE collection | `repo:com.example.post`, `repo:com.example.like?action=create&action=delete` |
| `blob:<mime>` | Upload media to the PDS | `blob:image/*` (prefer over `blob:*/*`) |
| `rpc:<lxm>?aud=<did>` | Call a specific authenticated endpoint on a specific service (`#` in the DID must be `%23`) | `rpc:app.example.getStuff?aud=did:web:api.example.com%23svc_appview` |
| `account:email` | Read the account email | `account:email` |
| `identity:handle` | Change the user's handle | rarely needed |
| `include:<nsid>` | A published "permission set" bundling the above under one consent line | `include:com.example.authFullApp` |

Typical scope strings:
- Login only ("Sign in with the Atmosphere"): `atproto`
- App with its own lexicons that posts images: `atproto repo:com.example.post repo:com.example.like blob:image/*`

### ⚠️ Do NOT use `transition:generic`

You will see `transition:generic` in older tutorials. It is an App-Password-era migration scope that grants write access to **every collection in the user's repo** — an app holding it can read, modify, or delete **other apps' data** (the repo is shared by all the user's apps), and one leaked session compromises everything. It also shows users a scary "access to nearly everything" consent screen. Restrict yourself to `repo:` scopes for **your own app's lexicon NSIDs**. The only semi-legitimate use is a full general-purpose client (like a complete Bluesky app), and even then prefer granular scopes/permission sets where the server supports them. Related: `transition:chat.bsky` (DMs, requires `transition:generic`) and `transition:email` (prefer `account:email`).

Rules the server enforces (get these right or the flow 400s):
- The client metadata `scope` field must declare **every** scope you might ever request; each authorization request must be a **subset** of it.
- Reading **public** data (profiles, public posts) needs no extra scope — those endpoints are public; `atproto` alone is enough for a read-only app.
- Clients must reject token responses whose returned `scope` is missing or lacks `atproto` (the SDK does this).
- There is **no** `offline_access` scope — refresh tokens come from declaring `refresh_token` in `grant_types`.
- Scope syntax details: [permissions spec](https://atproto.com/specs/permission), [permission sets guide](https://atproto.com/guides/permission-sets). Servers list what they support in `scopes_supported`.

## Step 1 — Client metadata

Your `client_id` **is a URL**. There is no client secret and no manual app registration anywhere.

### Production (`https://myapp.com`)

Serve this JSON at `https://myapp.com/oauth-client-metadata.json` with HTTP 200 (no redirect) and `Content-Type: application/json`:

```json
{
  "client_id": "https://myapp.com/oauth-client-metadata.json",
  "client_name": "My App",
  "client_uri": "https://myapp.com",
  "redirect_uris": ["https://myapp.com/oauth/callback"],
  "scope": "atproto transition:generic",
  "grant_types": ["authorization_code", "refresh_token"],
  "response_types": ["code"],
  "application_type": "web",
  "token_endpoint_auth_method": "none",
  "dpop_bound_access_tokens": true
}
```

- `client_id` must **exactly** equal the URL the file is served at (https, no port).
- `dpop_bound_access_tokens: true` is mandatory.
- For a **confidential** client, change/add:
  ```json
  "token_endpoint_auth_method": "private_key_jwt",
  "token_endpoint_auth_signing_alg": "ES256",
  "jwks_uri": "https://myapp.com/.well-known/jwks.json"
  ```
  (`jwks` inline is an alternative to `jwks_uri` — one or the other, never both.)
- `client_uri` must share the hostname of `client_id`. `logo_uri`/`tos_uri`/`policy_uri` must be `https:`. Note: most Authorization Servers only *display* name/logo for allowlisted "trusted" clients; don't be surprised when users see your raw `client_id` URL instead.

### Local development (the loopback exception) — memorize these rules

- `client_id` origin is **exactly `http://localhost` — no port, no path**. Metadata goes in query params:
  ```
  http://localhost?redirect_uri=http%3A%2F%2F127.0.0.1%3A3000%2Foauth%2Fcallback&scope=atproto+transition%3Ageneric
  ```
- The `redirect_uri` host must be a loopback **IP**: `http://127.0.0.1` (or `http://[::1]`), **never `localhost`**. Redirect port numbers are ignored during matching, so any dev port works.
- Loopback clients are always **public** (`token_endpoint_auth_method: none`, `application_type: native`).
- Serve and browse your dev app at **`http://127.0.0.1:3000`, not `http://localhost:3000`**, so your session cookie lives on the same origin the OAuth callback redirects back to. (Cookies do not cross the `localhost`/`127.0.0.1` origin boundary — logging in then "not being logged in" after callback is almost always this.)

### Native apps (mobile/desktop)

`redirect_uri` may be a custom scheme that is the `client_id` hostname in **reverse-domain** form with a single colon+slash: `client_id` host `app.example.com` → `com.example.app:/callback`. HTTPS universal links on the same origin as `client_id` also work. `application_type: "native"`.

## Step 2 — Storage + client construction (Node)

The SDK needs three things you provide: a **state store** (short-lived, per login attempt), a **session store** (long-lived tokens per DID), and a **request lock** (refresh tokens are **single-use** — two concurrent refreshes revoke the session).

See working code: `src/db.ts` (SQLite tables), `src/storage.ts` (both stores), `src/client.ts` (lock + construction). Key excerpt:

```ts
import { NodeOAuthClient, JoseKey } from '@atproto/oauth-client-node'

const client = new NodeOAuthClient({
  clientMetadata,            // object matching Step 1 exactly
  stateStore,                // NodeSavedStateStore impl (DB-backed)
  sessionStore,              // NodeSavedSessionStore impl (DB-backed)
  requestLock,               // serialize refreshes per session key
  // Confidential only — Key instances, NOT a raw {keys:[...]} JWKS object:
  keyset: await Promise.all(privateJwks.keys.map((k) => JoseKey.fromJWK(JSON.stringify(k)))),
})
```

Confidential key generation gotcha (jose v6+): keys are non-extractable by default and `exportJWK` will throw — pass `{ extractable: true }`:

```ts
const { privateKey, publicKey } = await generateKeyPair('ES256', { extractable: true })
```

(Full script: `scripts/generate-keys.ts`.) Keep `jwks.json` secret and out of git; serve only `client.jwks` (public halves) at your `jwks_uri`.

## Step 3 — Routes

Four routes (full versions in `src/index.ts`):

```ts
// Metadata (production): the client_id URL must return this JSON
app.get('/oauth-client-metadata.json', (req, res) => res.json(client.clientMetadata))
app.get('/.well-known/jwks.json', (req, res) => res.json(client.jwks)) // confidential only

// Start login: input may be a handle, a DID, or a PDS/entryway URL
app.post('/login', async (req, res) => {
  const url = await client.authorize(req.body.handle, { scope: 'atproto transition:generic' })
  res.redirect(url.toString())
})

// Callback: client.callback() verifies state, iss, PKCE, and that the
// account (`sub` DID) really belongs to this Authorization Server.
app.get('/oauth/callback', async (req, res) => {
  const { session } = await client.callback(new URLSearchParams(req.url.split('?')[1]))
  // session.did is the VERIFIED account DID — bind it to your app session (cookie).
  // Store ONLY the DID in the cookie; tokens stay server-side in the session store.
})
```

After login, restore + call APIs:

```ts
import { Agent } from '@atproto/api'
const oauthSession = await client.restore(did)   // auto-refreshes if needed
const agent = new Agent(oauthSession)
await agent.com.atproto.repo.getRecord({ repo: did, collection: 'app.bsky.actor.profile', rkey: 'self' })
```

`agent` targets the user's **own PDS** automatically — this is why you never hardcode a PDS URL.

## Security invariants (the SDK enforces these — never bypass them)

1. Handle → DID resolution is **bidirectionally verified** (DID document must claim the handle back).
2. The Authorization Server is discovered from the user's PDS (`/.well-known/oauth-protected-resource` → `/.well-known/oauth-authorization-server`), never guessed.
3. After token exchange, the `sub` DID **must** match the identity resolved at the start (or, for server-first flows, resolve the DID and confirm its PDS maps back to the issuer). Without this check, a malicious server can impersonate *any* account.
4. Every request uses **DPoP** with server nonces; the SDK retries on `use_dpop_nonce` 400s automatically.
5. `state` is random and single-use; session data is never stuffed into the `state` param.

If you ever find yourself manually exchanging codes or skipping the `sub` check, stop — that is a spec violation and an account-takeover vector.

## Login UX recommendations

- **Handle typeahead with profile previews**: as the user types, show matching accounts with avatar + display name + handle — like a mention picker. Easiest path: the [`actor-typeahead`](https://tangled.org/jakelazaroff.com/actor-typeahead) web component:
  ```html
  <script type="module" src="/vendor/actor-typeahead.js"></script>
  <actor-typeahead>
    <input name="handle" type="text" placeholder="alice.bsky.social" required autocapitalize="none" autocorrect="off" spellcheck="false" />
  </actor-typeahead>
  ```
  Or roll your own against the public endpoint (no auth needed):
  `GET https://public.api.bsky.app/xrpc/app.bsky.actor.searchActorsTypeahead?q=<query>&limit=8` → render `avatar`, `displayName`, `handle` for each result; on select, fill the input with `handle`. Debounce ~200 ms.
- **Placeholder & normalization**: placeholder `alice.bsky.social`; strip a leading `@`, trim whitespace, lowercase before submitting. Don't force `.bsky.social` — custom-domain handles (`alice.com`) are first-class.
- **Accept all three inputs**: handle, DID, or PDS URL (`client.authorize()` takes any). Offer a small "Sign in with your PDS instead" link for users whose handle is broken or who only remember their host.
- **Remember the last handle** (localStorage) and pre-fill it for return visits. The SDK passes your input as `login_hint` so the PDS login form is pre-filled too.
- **Explain the redirect**: a line like "You'll be sent to your hosting provider to approve access" reduces drop-off, since users land on their PDS's page (often `bsky.social`, but not always).
- **Handle callback errors**: the user can hit "Deny" — the callback then carries `error`/`error_description` query params. Show a friendly message and offer to retry, don't 500.
- **Display identity properly**: show avatar + display name + current handle, but store and compare DIDs. Refresh cached handles periodically.
- **Logout**: call `client.revoke(did)` to invalidate the tokens server-side *and* destroy your app cookie. Tell users they can also review/revoke sessions from their PDS's account settings.

## Common failures → fixes

| Symptom | Cause → Fix |
|---|---|
| `invalid_client_metadata` at login | Metadata URL not 200/JSON, or `client_id` field ≠ the URL it's served at. Fetch your own metadata URL with curl and compare. |
| `invalid_scope` | Requested scope isn't a subset of the metadata `scope` declaration, or `atproto` missing. |
| Localhost login rejected | Port/path in `client_id` (must be bare `http://localhost`), or redirect uses `localhost` instead of `127.0.0.1`. |
| Logged in, then "not logged in" after callback | Cookie set on `localhost` but callback landed on `127.0.0.1` (or vice versa). Use `127.0.0.1` everywhere in dev. |
| Confidential mode crashes at startup | Passed raw `{keys:[...]}` as `keyset` — must be `JoseKey` instances. |
| `exportJWK` throws "not extractable" | jose v6 default — `generateKeyPair('ES256', { extractable: true })`. |
| Sessions randomly die after ~refresh | Concurrent refresh burned the single-use refresh token → implement `requestLock` (distributed if multi-instance). |
| Works for `bsky.social` users, fails for self-hosters | Hardcoded PDS/AS URL somewhere. Resolve everything from the DID. |
| Session invalid after ~2 weeks | Expected for public clients. Go confidential (public HTTPS origin + `private_key_jwt`) for long-lived sessions. |

## Production checklist

- [ ] `client_id` is a public `https://` URL serving the exact metadata JSON (200, `application/json`)
- [ ] `dpop_bound_access_tokens: true`; `grant_types` includes `refresh_token`; `scope` declares everything you request
- [ ] Confidential: ES256 key generated, private JWKS secret & gitignored, public JWKS at `jwks_uri`, `token_endpoint_auth_method: private_key_jwt`, key rotation plan
- [ ] State + session stores backed by a real database; request lock in place (distributed lock if multiple instances)
- [ ] DB keyed on DID; handles treated as display-only and re-verified
- [ ] Cookie secret from env, `secure: true`; only the DID in the cookie, tokens server-side
- [ ] Callback handles `error` params gracefully; logout revokes tokens
- [ ] Login UI: typeahead with avatars, accepts handle/DID/PDS URL, "Sign in with the Atmosphere" wording

## References

- Spec (authoritative): https://atproto.com/specs/oauth
- Client implementation guide: https://docs.bsky.app/docs/advanced-guides/oauth-client
- Permissions/scopes spec: https://atproto.com/specs/permission
- This repo: `src/client.ts` (metadata + keyset + lock), `src/index.ts` (routes), `src/storage.ts` + `src/db.ts` (stores), `scripts/generate-keys.ts` (keys), `docs/` (concept guides)
