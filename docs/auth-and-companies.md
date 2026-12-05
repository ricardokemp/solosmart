# Authentication and company onboarding

## Important status

This is the first implementation of the onboarding flow. GitHub Actions has successfully installed dependencies, type-checked the backend, and built the Worker bundle. Local migration integrity tests are now passing in CI. The Worker has not been deployed, and authentication and authorization have not yet been tested against a live Turso database.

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

After sign-up or sign-in, call `POST /api/profile/bootstrap` to create or synchronize the matching SoloSmart profile in the `users` table. Passwords remain managed by Better Auth and are not copied into the business profile.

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
3. Sign in and keep the session cookie.
4. Call `POST /api/profile/bootstrap` and confirm it returns an active profile.
5. Confirm a corresponding row exists in the SoloSmart `users` table.
6. Call `GET /api/companies`, expecting an empty list for a new account.
7. Call `POST /api/companies` with a valid company name.
8. Call `GET /api/companies` again and confirm the new company appears with role `owner`.
9. Try the endpoints without a session and confirm they return HTTP 401.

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

## Fields (talhões)

### List fields in a property

`GET /api/companies/{companyId}/properties/{propertyId}/fields`

### Create a field

`POST /api/companies/{companyId}/properties/{propertyId}/fields`

Example:

```json
{
  "name": "Talhão Norte",
  "code": "TN-01",
  "area_ha": 18.75,
  "notes": "Área de cultivo experimental"
}
```

Only owner, admin, and agronomist members can create fields. The property must belong to the company in the URL.

## Sampling campaigns

### List campaigns

`GET /api/companies/{companyId}/campaigns`

### Create a campaign

`POST /api/companies/{companyId}/campaigns`

Example:

```json
{
  "property_id": "PROPERTY_ID",
  "field_id": "FIELD_ID",
  "name": "Amostragem de verão 2027",
  "campaign_type": "soil_sampling",
  "planned_date": "2027-01-15"
}
```

The property and optional field are checked against the company before the campaign is inserted.

## GPS sampling points

### List points

`GET /api/companies/{companyId}/campaigns/{campaignId}/points`

### Create a point

`POST /api/companies/{companyId}/campaigns/{campaignId}/points`

Example:

```json
{
  "point_code": "P-001",
  "latitude": -23.45,
  "longitude": -46.52,
  "altitude_m": 760,
  "accuracy_m": 4.5
}
```

Coordinates are validated for latitude and longitude ranges. The point code must be unique within the campaign. Owner, admin, agronomist, and field_operator members can add points.

## Business profile provisioning

The Better Auth account is the identity record. The SoloSmart `users` row is a separate business profile and is provisioned idempotently through the explicit bootstrap endpoint.

This avoids depending on a post-create database hook for a second write. Better Auth's after hooks run after the original entity has been created, so a failure in a separate profile write can otherwise leave an account without its business profile. The API now uses an `INSERT ... ON CONFLICT(auth_user_id) DO UPDATE` operation followed by an active-profile lookup. A blocked profile remains blocked and is not reactivated by a login.

A successful sign-up alone does not create a company or a business profile. After sign-up or sign-in, the frontend must call `POST /api/profile/bootstrap` with `credentials: "include"`. This authenticated endpoint provisions the profile. Subsequent GET routes are read-only and require that the profile already exists.

### Profile bootstrap

`POST /api/profile/bootstrap`

Requires an authenticated Better Auth session and a trusted frontend origin. The endpoint creates or synchronizes the business profile idempotently and returns the active profile. It does not create a company or grant membership.

Frontend example:

```ts
await fetch(`${API_URL}/api/profile/bootstrap`, {
  method: "POST",
  credentials: "include"
});
```

Call this once after sign-up or sign-in, before loading companies or other business resources.

## Frontend integration, CORS and browser sessions

The Worker allows credentialed browser requests only from the exact `APP_ORIGIN` configured in its environment. Preflight requests are answered with `OPTIONS`; requests with a different browser origin are rejected for state-changing API routes.

When calling the API from the frontend, include browser credentials so the Better Auth session cookie is sent:

```ts
const response = await fetch(`${API_URL}/api/companies`, {
  method: "GET",
  credentials: "include"
});
```

For JSON mutations, also send `Content-Type: application/json` and `credentials: "include"`.

**Production deployment warning:** CORS permission alone does not make cross-site cookies work. Better Auth uses `SameSite=Lax` by default. Prefer deploying the frontend and API on the same site under controlled domains, for example `app.example.com` and `api.example.com`. If they must be on different sites, cookie policy and browser third-party-cookie restrictions need a deliberate deployment decision and real-browser testing. Do not disable CSRF protections to work around cookie problems.

Set `APP_ORIGIN` to the exact frontend origin, including protocol and port where applicable. Do not use a wildcard origin when credentials are enabled.

## Automated API integration test

An opt-in integration test is available at `backend/tests/api.integration.test.mjs`. It creates two disposable test accounts and verifies sign-up, sign-in, session retrieval, profile bootstrap, company creation, property/field/campaign/point creation, and cross-company read denial.

Run it only against a separate development Worker and a dedicated development Turso database:

```sh
cd backend
SOLOSMART_API_URL="https://your-development-worker.example.workers.dev" \
SOLOSMART_APP_ORIGIN="https://your-development-frontend.example.com" \
npm test
```

On Windows PowerShell:

```powershell
$env:SOLOSMART_API_URL = "https://your-development-worker.example.workers.dev"
$env:SOLOSMART_APP_ORIGIN = "https://your-development-frontend.example.com"
npm test
```

If either variable is absent, the API integration test is skipped while local schema tests still run. The integration test creates accounts and business records and does not clean them up, so use a disposable development database only. It does not replace real-browser cookie testing.
