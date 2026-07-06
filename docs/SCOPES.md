# AT Protocol Scopes

OAuth scopes define the permissions your application requests from the user. In the AT Protocol, scopes are critical for security and user trust.

**TL;DR: request `atproto` plus granular scopes restricted to your app's own lexicons. Avoid `transition:generic`.**

## The `atproto` Scope (Mandatory)

- **Description**: Required for **every** atproto OAuth session. It works like OpenID's `openid` scope: it signals that the client is using the atproto profile of OAuth and asks the server to return the account DID in the `sub` field of the token response.
- **What it grants**: Identity authentication only. On its own it grants **no** access to PDS resources (no writing records, no private data).
- **Use Case**: A pure "Sign in with the Atmosphere" flow — verifying who the user is — needs only `atproto`. Reading *public* data (profiles, posts) doesn't need any extra scope either, since those endpoints are public.
- **Requirements**: Must be declared in your client metadata `scope`, must be included in every authorization request, and clients must **reject** token responses whose returned `scope` field is missing or does not contain `atproto`. (The `@atproto/oauth-client-*` libraries handle this check for you.)

## Granular Permission Scopes (Recommended)

Defined by the [Permissions specification](https://atproto.com/specs/permission) (see also the [permission sets guide](https://atproto.com/guides/permission-sets)). Request access to **only the collections and endpoints your app needs**:

| Scope | Grants | Examples |
|---|---|---|
| `repo:<nsid>` | Create/update/delete records in a specific collection | `repo:com.example.post`, `repo:com.example.like?action=create&action=delete` |
| `rpc:<lxm>?aud=<did>` | Authenticated/proxied API calls to a specific endpoint on a specific service | `rpc:app.example.moderation.createReport?aud=did:web:api.example.com%23svc_appview` |
| `blob:<mime>` | Upload media files to the PDS | `blob:image/*`, `blob:*/*` |
| `account:<attr>` | Read/manage account details | `account:email` (read email), `account:email?action=manage` |
| `identity:<attr>` | Manage handle / DID document | `identity:handle`, `identity:*` |
| `include:<nsid>` | A named "permission set" bundling granular permissions under one human-readable label | `include:com.example.authBasicFeatures` |

A typical scope string for an app with its own lexicons:

```
atproto repo:com.example.post repo:com.example.like blob:image/*
```

Syntax notes (easy to get wrong):
- Space-separated list; `atproto` always included.
- `repo:` wildcard `repo:*` exists but defeats the purpose — don't use it.
- `?action=` may repeat: `?action=create&action=update`. Omitted = all actions.
- In `rpc:` scopes, `aud` is a service DID with fragment; the `#` must be percent-encoded as `%23`. `aud` and `lxm` cannot both be `*`.
- Reserved characters in query params must be percent-encoded.
- Permission sets (`include:`) cannot contain `blob:*/*` — request blob scopes separately.

## Transitional Scopes (Avoid)

These exist only to ease migration from the legacy App Password system and are being deprecated.

### `transition:generic` — ⚠️ avoid
- **Grants**: App-Password-equivalent access — write **any** record type in **any** collection, upload blobs, read/write preferences, proxy most endpoints. (Not included: account management, DMs.)
- **Why it's a security problem**: the user's repo holds data from *every* app they use. An app with `transition:generic` can read and modify **other apps' data** — delete another client's records, rewrite the user's whole social graph, etc. A token leak compromises everything at once. Users also see a scary "access to nearly everything" consent screen, which hurts conversion.
- **If you must** (e.g. a full general-purpose Bluesky client): understand you're asking for the keys to the whole account, and say so honestly in your UI.

### `transition:chat.bsky`
- Bluesky DMs (`chat.bsky.*`). **Depends on `transition:generic`** — does not function without it.

### `transition:email`
- Account email via `com.atproto.server.getSession`. Prefer granular `account:email` where supported.

## Best Practices

1.  **Least Privilege**: Login-only apps request just `atproto`. Apps that write data request `repo:` scopes for **their own lexicons only**, plus `blob:` if they upload media.
2.  **Declare, then subset**: Every scope you might ever request must be declared in the client metadata `scope` field; each authorization request must use a subset of that.
3.  **Transparency**: Granular scopes produce readable consent screens ("can create posts in com.example.post") — that's a feature. Use permission sets for an even cleaner prompt.
4.  **Refresh tokens**: There is no `offline_access` scope in the atproto profile. To get refresh tokens, declare `refresh_token` in your client metadata `grant_types`.
5.  **Check server support**: Authorization Servers advertise supported scopes in `scopes_supported` in their metadata (`/.well-known/oauth-authorization-server`).

## In This Demo

We use:
```typescript
scope: 'atproto'
```
because the demo only authenticates the user and reads their **public** profile record — no write access needed at all. If you extend it to write records, add granular scopes for your collections, e.g. `atproto repo:com.example.status blob:image/*`.
