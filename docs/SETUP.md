# Setup and Configuration

## Prerequisites
-   Node.js v18+
-   NPM

## Local Development

1.  **Clone & Install**:
    ```bash
    git clone <repo>
    cd atproto-oauth-demo
    npm install
    ```

2.  **The Loopback (localhost) Exception**:
    In production, a `client_id` must be a public `https://` URL serving your client metadata JSON. For development, the atproto OAuth spec defines a special exception with strict rules:

    -   The `client_id` origin must be exactly `http://localhost` — **no port number, no path**. Metadata is passed via query parameters instead of a hosted document.
    -   The `redirect_uri` must use a loopback **IP** — `http://127.0.0.1` or `http://[::1]` — **not** `localhost`. Port numbers in the redirect URI are ignored when matching, so any dev port works.
    -   The `scope` query parameter must declare every scope you will request (requests must be a subset of the declaration).
    -   Loopback clients are always **public** clients (`token_endpoint_auth_method: none`, `application_type: native`). Confidential mode is impossible on localhost.

    `src/client.ts` builds this automatically:
    ```typescript
    client_id: 'http://localhost?redirect_uri=http%3A%2F%2F127.0.0.1%3A3000%2Foauth%2Fcallback&scope=atproto'
    ```

    Open the app at `http://127.0.0.1:3000` (matching the redirect host) rather than `http://localhost:3000`, so cookies are set on the same origin the OAuth callback returns to.

3.  **Run**:
    ```bash
    npm run dev
    ```

## Production Deployment

1.  **Domain**: You need a public domain (e.g., `https://myapp.com`). The `client_id` must be `https://` with no port.
2.  **Metadata Endpoint**: The `client_id` **is** the URL where your client metadata JSON is served. It must respond with HTTP 200 (not a redirect) and `Content-Type: application/json`, and the `client_id` field inside the document must exactly match that URL. This demo serves it at `/oauth-client-metadata.json`.
3.  **Configure via environment**:
    ```bash
    PUBLIC_URL=https://myapp.com npm start
    ```
    `src/client.ts` derives `client_id`, `redirect_uris`, and `jwks_uri` from `PUBLIC_URL`.
4.  **Confidential mode (recommended for web services)**: Run `npx tsx scripts/generate-keys.ts` and deploy with `jwks.json` present (kept secret) plus `PUBLIC_URL` set. The app then authenticates to Authorization Servers with `private_key_jwt` (ES256), which allows servers to grant longer session lifetimes. Rotate keys periodically: add a new key, use it for new sessions, remove old keys once no active sessions use them.
5.  **Environment Variables**:
    Move secrets (like the cookie password in `src/index.ts`) to `.env` files — never hardcode them in production.
