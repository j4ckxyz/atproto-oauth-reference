# AT Protocol OAuth Reference Implementation

This repository serves as a comprehensive reference for implementing OAuth authentication with the AT Protocol (Bluesky/ATProto). It is designed to be clear, concise, and "LLM-friendly" (easy for AI assistants to parse and understand context).

## Purpose

To demonstrate a secure, production-ready (conceptually) OAuth flow using `@atproto/oauth-client-node`, including:
-   **Handle Resolution**: Converting `user.bsky.social` to a DID.
-   **Session Management**: Persisting sessions securely using a database.
-   **Scopes**: Requesting least-privilege permissions (mandatory `atproto` + granular lexicon-scoped access).
-   **Token Management**: Handling access and refresh tokens automatically.
> **For AI coding agents**: see [SKILLS.md](./SKILLS.md) — a step-by-step quick reference for implementing atproto OAuth correctly.

## Installing the Agent Guide (SKILLS.md)

If you are using an AI coding assistant (such as **Claude Code** or **Google Antigravity (AGY)**) to build or integrate AT Protocol OAuth, you can register `SKILLS.md` as a global or project-specific skill. This allows your agent to automatically recognize and follow these specifications when working on atproto code.

### Global Installation (Available to your agent across all local projects)

* **Claude Code**:
  ```bash
  mkdir -p ~/.claude/skills/atproto-oauth && curl -fsSL https://raw.githubusercontent.com/j4ckxyz/atproto-oauth-reference/refs/heads/master/SKILLS.md -o ~/.claude/skills/atproto-oauth/SKILL.md
  ```
* **Google Antigravity (AGY)**:
  ```bash
  mkdir -p ~/.gemini/skills/atproto-oauth && curl -fsSL https://raw.githubusercontent.com/j4ckxyz/atproto-oauth-reference/refs/heads/master/SKILLS.md -o ~/.gemini/skills/atproto-oauth/SKILL.md
  ```

### Project-Local Installation (Available only within this repository)

* **Claude Code**:
  ```bash
  mkdir -p .claude/skills/atproto-oauth && curl -fsSL https://raw.githubusercontent.com/j4ckxyz/atproto-oauth-reference/refs/heads/master/SKILLS.md -o .claude/skills/atproto-oauth/SKILL.md
  ```
* **Google Antigravity (AGY)**:
  ```bash
  mkdir -p .gemini/skills/atproto-oauth && curl -fsSL https://raw.githubusercontent.com/j4ckxyz/atproto-oauth-reference/refs/heads/master/SKILLS.md -o .gemini/skills/atproto-oauth/SKILL.md
  ```

## Quick Start

1.  **Install Dependencies**:
    ```bash
    npm install
    ```
2.  **Run the Server**:
    ```bash
    npm run dev
    ```
3.  **Open**: Visit `http://localhost:3000`

## Public vs. Confidential Client

By default, this app runs as a **Public Client** using the spec's `http://localhost` development exception. Public client sessions are limited (max ~2 weeks) so users re-authenticate more often.

To enable **Confidential Client** mode (long-lived sessions, better security):

1.  **Deploy publicly**: Confidential clients **cannot run on localhost** — the Authorization Server must be able to fetch your client metadata and JWKS from the public web over HTTPS. (The localhost exception in the spec is public-client-only.)

2.  **Generate Keys**:
    ```bash
    npx tsx scripts/generate-keys.ts
    ```
    This creates `jwks.json` (private — never commit or serve it) and `public-jwks.json`.

3.  **Set your public origin and restart**:
    ```bash
    PUBLIC_URL=https://myapp.example.com npm run dev
    ```
    The app detects `jwks.json` + `PUBLIC_URL` and switches to Confidential mode, serving the public keys at `/.well-known/jwks.json`.

## Documentation

-   **[Architecture Overview](./docs/ARCHITECTURE.md)**: How the components (Client, DB, Storage, Express) fit together.
-   **[Understanding Scopes](./docs/SCOPES.md)**: Which permissions to ask for and why.
-   **[Handles vs. DIDs](./docs/HANDLES_AND_DIDS.md)**: How user identity works in ATProto.
-   **[Setup & Configuration](./docs/SETUP.md)**: Configuring the client metadata for localhost vs. production.

## Key Files

-   `src/index.ts`: The web server and route handlers.
-   `src/client.ts`: Configuration of the OAuth client.
-   `src/storage.ts`: Interface between the OAuth client and the database.
-   `src/db.ts`: SQLite database connection.

## "Do's and Don'ts"

-   **DO** use DIDs (`did:plc:...`) as the primary user key in your database, not handles. Handles are mutable.
-   **DO** persist the `state` and `session` data securely, and use a request lock so concurrent refreshes don't burn the single-use refresh token.
-   **DO** always include the `atproto` scope — it is mandatory for every session and only grants identity authentication, not resource access.
-   **DO** use granular scopes restricted to your app's own lexicons when you need write access, e.g. `atproto repo:com.example.post blob:image/*`. See [SCOPES.md](./docs/SCOPES.md).
-   **DON'T** request `transition:generic`. It grants write access to **every** collection in the user's repo, meaning your app can modify **other apps' data** — and a leaked session compromises the whole account. Login-only apps need just `atproto`; writing apps should scope to their own lexicons.
-   **DON'T** hardcode the PDS URL. Always resolve it from the user's DID/Handle.
-   **DON'T** use `http://localhost` as a redirect URI in development — the spec's loopback exception uses `http://127.0.0.1` (or `http://[::1]`) for redirects, while the `client_id` origin is exactly `http://localhost` with no port.

## UX Recommendation: Handle Autocomplete

To improve the user experience during sign-in, consider enhancing the handle input field with [actor-typeahead](https://tangled.org/jakelazaroff.com/actor-typeahead). This web component provides autocomplete suggestions for ATProto handles.

**Example Usage:**

```html
<!-- 1. Include the script (e.g., in your public assets) -->
<script type="module" src="/path/to/actor-typeahead.js"></script>

<!-- 2. Wrap your input -->
<label>Handle:
  <actor-typeahead>
    <input name="handle" type="text" placeholder="alice.bsky.social" required />
  </actor-typeahead>
</label>
```
