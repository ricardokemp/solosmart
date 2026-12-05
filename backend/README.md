# SoloSmart API

Cloudflare Workers API foundation for SoloSmart.

## Current scope

- `GET /api/health`: confirms the Worker is responding.
- `GET /api/health/database`: checks connectivity to Turso using the libSQL web client.
- `/api/auth/*`: Better Auth handler for email and password authentication.
- `POST /api/profile/bootstrap`: creates or synchronizes the authenticated user's SoloSmart business profile.
- `GET /api/companies`: lists companies where the signed-in user has an active membership.
- `POST /api/companies`: creates a company and assigns the signed-in user the owner role.
- `GET /api/companies/{companyId}/properties`: lists properties after membership validation.
- `POST /api/companies/{companyId}/properties`: creates a property for owner, admin, or agronomist members.
- `GET/POST /api/companies/{companyId}/properties/{propertyId}/fields`: lists and creates talhões.
- `GET/POST /api/companies/{companyId}/campaigns`: lists and creates sampling campaigns.
- `GET/POST /api/companies/{companyId}/campaigns/{campaignId}/points`: lists and creates GPS sampling points.

## Configuration

1. Install dependencies with `npm install`.
2. Copy `.dev.vars.example` to `.dev.vars` and fill in the Turso credentials and Better Auth settings.
3. Run locally with `npm run dev`.
4. Configure production secrets with Wrangler, including a random Better Auth secret (at least 32 characters), the public auth URL, and the allowed frontend origin:

```sh
npx wrangler secret put TURSO_DATABASE_URL
npx wrangler secret put TURSO_AUTH_TOKEN
npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler secret put BETTER_AUTH_URL
npx wrangler secret put APP_ORIGIN
```

5. Apply both database migrations in order before using the API:
   - `../database/migrations/0001_initial_schema.sql`
   - `database/0002_better_auth.sql`
6. Deploy with `npm run deploy` only after the environment and browser cookie configuration have been validated.

## Authentication and authorization

Better Auth is wired to the Worker at `/api/auth/*` using the Drizzle adapter. Its core tables are defined in `src/db/schema.ts` and the SQL migration is `database/0002_better_auth.sql`.

The SoloSmart `users` table is a business profile linked by `auth_user_id`, not an authentication credential store. After sign-up or sign-in, the frontend must call `POST /api/profile/bootstrap` with browser credentials. This explicit, idempotent endpoint creates or synchronizes the business profile. It does not create a company or membership. Company creation then writes the company and owner membership in one transaction.

Every business-data query must derive the authenticated user from a verified session and validate an active `company_memberships` row. Never accept a trusted `company_id` directly from an unverified browser request. See `../docs/auth-and-companies.md` for API examples and manual test steps.

Email verification is currently disabled until an email delivery provider is configured. This is a development-stage limitation and must be addressed before production.

## Security

- Keep Turso credentials in Worker secrets or local `.dev.vars`.
- Never expose the Turso auth token in frontend code.
- Do not return SQL errors, tokens, or internal stack traces to clients.
- Custom state-changing API routes require the exact configured `APP_ORIGIN`.
- Use `credentials: "include"` in frontend requests that rely on Better Auth cookies.
- CORS permission alone does not guarantee browser cookies will work across different sites. Prefer frontend and API subdomains under the same controlled domain, then test in real browsers.
- Add rate limiting, request validation, audit logging, account recovery, and email verification before production use.

## Continuous integration

GitHub Actions runs dependency installation, local schema tests, TypeScript typecheck, and Worker bundling for backend changes. The opt-in API integration test in `tests/api.integration.test.mjs` validates signup, sign-in, profile bootstrap, company onboarding, property/field/campaign/point creation, and cross-tenant denial against an isolated development Worker and database. Set `SOLOSMART_API_URL` and `SOLOSMART_APP_ORIGIN` before running `npm test` to enable it. Without those variables, the remote API test is skipped. Never point it at production because it creates test users and business records.
