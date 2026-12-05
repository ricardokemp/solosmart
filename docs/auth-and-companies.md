# Authentication and company onboarding

## Important status

This is the first implementation of the onboarding flow. It has been committed, but it has not yet been installed, type-checked, deployed, or tested against a live Turso database.

## Database prerequisites

Apply these migrations to the same Turso database, in order:

1. `database/migrations/0001_initial_schema.sql`
2. `backend/database/0002_better_auth.sql`

The first migration creates the SoloSmart business tables. The second creates Better Auth identity, session, account, and verification tables.

## Environment variables

Set these as Cloudflare Worker secrets or local values in `.dev.vars`:

- `TURSO_DATABASE_URL`
- `TURSO_AUTH_TOKEN`
- `BETTER_AUTH_SECRET`, use a cryptographically random secret with at least 32 characters.
- `BETTER_AUTH_URL`, the public URL of the Worker API.
- `APP_ORIGIN`, the exact origin of the frontend, including scheme and port when local.

Do not commit real credentials.

## Authentication endpoints

Better Auth handles routes below `/api/auth/*`. With email/password enabled, the standard endpoints include:

- `POST /api/auth/sign-up/email`
- `POST /api/auth/sign-in/email`
- `POST /api/auth/sign-out`
- `GET /api/auth/get-session`

Use the Better Auth client from the frontend and send requests with cookies/credentials enabled. Configure the frontend origin in `APP_ORIGIN`.

After a successful account creation, a Better Auth database hook creates the matching SoloSmart profile in the `users` table. Passwords remain managed by Better Auth and are not copied into the business profile.

## Company endpoints

All company endpoints require an authenticated Better Auth session.

### List companies for the current user

`GET /api/companies`

The API derives the user identity from the session, resolves the SoloSmart profile, and returns only companies with an active membership for that user.

### Create a company

`POST /api/companies`

Request body:

```json
{
  "name": "Minha empresa"
}
```

The API creates the company and an active `owner` membership in one database transaction. The client cannot choose the owner user ID or membership role.

## Authorization rules

- Never trust a `company_id` supplied by the browser as proof of access.
- Every future endpoint that reads or writes company-owned records must resolve the authenticated session and validate an active membership.
- Role-specific authorization must be enforced on the server.
- Add rate limiting, email verification, audit logs, and account recovery before production.
- Configure CORS and cookie behavior for the final frontend domain before production.

## Manual smoke test

1. Start the Worker locally with `npm run dev`.
2. Create a test account through the Better Auth email sign-up endpoint.
3. Confirm a corresponding row exists in the SoloSmart `users` table.
4. Sign in and keep the session cookie.
5. Call `GET /api/companies`, expecting an empty list for a new account.
6. Call `POST /api/companies` with a valid company name.
7. Call `GET /api/companies` again and confirm the new company appears with role `owner`.
8. Try the endpoints without a session and confirm they return HTTP 401.

## Property endpoints

Property data is scoped to a company and requires an active membership.

### List properties

`GET /api/companies/{companyId}/properties`

### Create a property

`POST /api/companies/{companyId}/properties`

Example request:

```json
{
  "name": "Fazenda Santa Maria",
  "municipality": "Guarulhos",
  "state_code": "SP",
  "total_area_ha": 125.5,
  "centroid_lat": -23.45,
  "centroid_lon": -46.52
}
```

Only users with the `owner`, `admin`, or `agronomist` role can create properties. The API checks the membership on the server before every request. Coordinates and area are validated before insertion.
