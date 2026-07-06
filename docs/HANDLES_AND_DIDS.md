# Handles vs. DIDs

In the AT Protocol, users have two identifiers: a **Handle** and a **DID** (Decentralized Identifier).

## Handle (`alice.bsky.social`)
-   **Human-readable**: Looks like a domain name.
-   **Mutable**: Users can change their handle at any time (e.g., `alice.bsky.social` -> `alice.com`).
-   **Usage**: Used for login input, display names, and mentions.
-   **NOT for Storage**: Never use the handle as the primary key in your database user table.

## DID (`did:plc:z72...`)
-   **Machine-readable**: A unique string starting with `did:`.
-   **Immutable**: This creates a permanent identity for the user, regardless of handle changes.
-   **Usage**: Database primary keys, internal logic, and resolving data from the PDS (Personal Data Server).

## The Resolution Flow

1.  **User Input**: User types `alice.bsky.social` (handles are resolved via DNS TXT record or an HTTPS `/.well-known/atproto-did` file — the library supports both).
2.  **Resolution**: The OAuth client resolves the handle to a DID, then resolves the DID document. The spec requires **bidirectional verification**: the DID document must claim the handle back, otherwise the handle is rejected.
3.  **Discovery**: The DID document declares the account's PDS; the client fetches the PDS's `/.well-known/oauth-protected-resource` to find its Authorization Server.
4.  **Authentication**: The OAuth flow proceeds. At the end, the client verifies that the `sub` DID in the token response matches the identity resolved at the start (a mandatory atproto-specific check — the library does this).
5.  **Storage**: Your app stores the DID.
6.  **Display**: When showing the user, you resolve the DID back to their *current* handle (or cache it and update periodically). Re-verify before trusting a cached handle.

> **Alternative start**: users can also start login from their **PDS hostname** (e.g. when their handle is broken or they only remember their host). `client.authorize()` accepts a handle, a DID, or a PDS/entryway URL.

## Code Example

When a user logs in:

```typescript
// src/index.ts logic
const handle = req.body.handle; // "alice.bsky.social"

// The client.authorize() method handles the resolution internally!
const url = await client.authorize(handle, { ... });

// On callback, we get the session which contains the DID
const { session } = await client.callback(params);
const userDid = session.did; // "did:plc:123..."
```
