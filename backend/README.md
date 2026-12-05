# SoloSmart API

Cloudflare Workers API foundation for SoloSmart.

## Current scope

- `GET /api/health`: confirms the Worker is responding.
- `GET /api/health/database`: checks connectivity to Turso using the libSQL web client.

## Configuration

1. Install dependencies with `npm install`.
2. Copy `.dev.vars.example` to `.dev.vars` and fill in the Turso credentials.
3. Run locally with `npm run dev`.
4. Configure production secrets with Wrangler:

```sh
npx wrangler secret put TURSO_DATABASE_URL
npx wrangler secret put TURSO_AUTH_TOKEN
```

5. Deploy with `npm run deploy`.

## Authentication and authorization

Better Auth is the selected identity provider, but its handlers are not enabled yet. Before exposing protected business endpoints, configure Better Auth's Drizzle adapter and generate/apply its authentication schema. The SoloSmart `users` table is a business profile linked by `auth_user_id`, not an authentication credential store.

Every business-data query must derive the authenticated user from a verified session and validate an active `company_memberships` row. Never accept a trusted `company_id` directly from an unverified browser request.

## Security

- Keep Turso credentials in Worker secrets or local `.dev.vars`.
- Never expose the Turso auth token in frontend code.
- Do not return SQL errors, tokens, or internal stack traces to clients.
- Add rate limiting, request validation, and audit logging before production use.
