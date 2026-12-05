# SoloSmart API

Cloudflare Workers API foundation for SoloSmart.

## Current scope

- `GET /api/health`: confirms the Worker is responding.
- `GET /api/health/database`: checks connectivity to Turso using the libSQL web client.
- `/api/auth/*`: Better Auth handler for email and password authentication.
- `GET /api/companies`: lists companies where the signed-in user has an active membership.
- `POST /api/companies`: creates a company and assigns the signed-in user the owner role.
- `GET /api/companies/{companyId}/properties`: lists properties after membership validation.
- `POST /api/companies/{companyId}/properties`: creates a property for owner, admin, or agronomist members.
- `GET/POST /api/companies/{companyId}/properties/{propertyId}/fields`: lists and creates talhões.
- `GET/POST /api/companies/{companyId}/campaigns`: lists and creates sampling campaigns.
- `GET/POST /api/companies/{companyId}/campaigns/{campaignId}/points`: lists and creates GPS sampling points.

## Configuration

1. Install dependencies with `npm install`.
2. Copy `.dev.vars.example` to `.dev.vars` and fill in the Turso credentials.
3. Run locally with `npm run dev`.
4. Configure production secrets with Wrangler, including a random Better Auth secret (at least 32 characters), the public auth URL, and the allowed frontend origin:

```sh
npx wrangler secret put TURSO_DATABASE_URL
npx wrangler secret put TURSO_AUTH_TOKEN
npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler secret put BETTER_AUTH_URL
npx wrangler secret put APP_ORIGIN
```

5. Deploy with `npm run deploy`.

## Authentication and authorization

Better Auth is wired to the Worker at `/api/auth/*` using the Drizzle adapter. Its core tables are defined in `src/db/schema.ts` and the SQL migration is `database/0002_better_auth.sql`. Email verification is currently optional until an email delivery provider is configured. The SoloSmart `users` table is a business profile linked by `auth_user_id`, not an authentication credential store. Apply both SQL migrations to the Turso database before using authentication.

Company onboarding is implemented in `src/index.ts`. After registration, a Better Auth database hook creates the corresponding SoloSmart profile. Company creation writes the company and owner membership in one transaction. Every future business-data query must derive the authenticated user from a verified session and validate an active `company_memberships` row. Never accept a trusted `company_id` directly from an unverified browser request. See `../docs/auth-and-companies.md` for API examples and manual test steps.

## Security

- Keep Turso credentials in Worker secrets or local `.dev.vars`.
- Never expose the Turso auth token in frontend code.
- Do not return SQL errors, tokens, or internal stack traces to clients.
- Add rate limiting, request validation, and audit logging before production use.

## Continuous integration

GitHub Actions runs `npm install` and `npm run typecheck` for backend changes. Check the **Backend CI** workflow before deploying.
