import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

const apiUrl = process.env.SOLOSMART_API_URL?.replace(/\/$/, "");
const appOrigin = process.env.SOLOSMART_APP_ORIGIN;
const integrationEnabled = Boolean(apiUrl && appOrigin);

function cookieHeader(response) {
  const setCookies = response.headers.getSetCookie?.() ?? [];
  return setCookies.map((value) => value.split(";")[0]).filter(Boolean).join("; ");
}

async function request(path, { method = "GET", body, cookie } = {}) {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: {
      Origin: appOrigin,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(cookie ? { Cookie: cookie } : {})
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  return response;
}

async function createTestUser(label) {
  const email = `solosmart-${label}-${randomUUID()}@example.com`;
  const password = `Test-${randomUUID()}-Aa9!`;
  const signup = await request("/api/auth/sign-up/email", {
    method: "POST",
    body: { name: `Integration ${label}`, email, password }
  });
  assert.ok(signup.ok, `sign-up failed: HTTP ${signup.status} ${await signup.text()}`);

  const signin = await request("/api/auth/sign-in/email", {
    method: "POST",
    body: { email, password }
  });
  assert.ok(signin.ok, `sign-in failed: HTTP ${signin.status} ${await signin.text()}`);

  const cookie = cookieHeader(signin);
  assert.ok(cookie, "Better Auth did not return a session cookie");

  const session = await request("/api/auth/get-session", { cookie });
  assert.ok(session.ok, `session lookup failed: HTTP ${session.status}`);
  const sessionBody = await session.json();
  assert.ok(sessionBody?.user?.id, "session response did not include an authenticated user");

  const bootstrap = await request("/api/profile/bootstrap", {
    method: "POST",
    cookie
  });
  assert.equal(bootstrap.status, 200, "profile bootstrap should succeed");
  const bootstrapBody = await bootstrap.json();
  assert.ok(bootstrapBody?.profile?.id, "bootstrap response did not include a business profile");

  return { cookie, email };
}

test("development API supports signup, bootstrap, company onboarding and tenant isolation", {
  skip: !integrationEnabled && "Set SOLOSMART_API_URL and SOLOSMART_APP_ORIGIN to run against an isolated development Worker and database."
}, async () => {
  const first = await createTestUser("tenant-a");
  const second = await createTestUser("tenant-b");

  const companyResponse = await request("/api/companies", {
    method: "POST",
    cookie: first.cookie,
    body: { name: `Integration Company A ${randomUUID().slice(0, 8)}` }
  });
  assert.equal(companyResponse.status, 201);
  const company = (await companyResponse.json()).company;
  assert.equal(company.role, "owner");

  const propertyResponse = await request(`/api/companies/${company.id}/properties`, {
    method: "POST",
    cookie: first.cookie,
    body: { name: "Integration Property", total_area_ha: 12.5 }
  });
  assert.equal(propertyResponse.status, 201);
  const property = (await propertyResponse.json()).property;

  const fieldResponse = await request(`/api/companies/${company.id}/properties/${property.id}/fields`, {
    method: "POST",
    cookie: first.cookie,
    body: { name: "Integration Field", area_ha: 4.5 }
  });
  assert.equal(fieldResponse.status, 201);
  const field = (await fieldResponse.json()).field;

  const campaignResponse = await request(`/api/companies/${company.id}/campaigns`, {
    method: "POST",
    cookie: first.cookie,
    body: {
      property_id: property.id,
      field_id: field.id,
      name: "Integration Sampling Campaign"
    }
  });
  assert.equal(campaignResponse.status, 201);
  const campaign = (await campaignResponse.json()).campaign;

  const pointResponse = await request(`/api/companies/${company.id}/campaigns/${campaign.id}/points`, {
    method: "POST",
    cookie: first.cookie,
    body: {
      point_code: "INT-001",
      latitude: -23.55,
      longitude: -46.63,
      accuracy_m: 5
    }
  });
  assert.equal(pointResponse.status, 201);

  const secondCompaniesResponse = await request("/api/companies", { cookie: second.cookie });
  assert.equal(secondCompaniesResponse.status, 200);
  const secondCompanies = (await secondCompaniesResponse.json()).companies;
  assert.equal(secondCompanies.some((item) => item.id === company.id), false);

  for (const path of [
    `/api/companies/${company.id}/properties`,
    `/api/companies/${company.id}/properties/${property.id}/fields`,
    `/api/companies/${company.id}/campaigns`,
    `/api/companies/${company.id}/campaigns/${campaign.id}/points`
  ]) {
    const denied = await request(path, { cookie: second.cookie });
    assert.equal(denied.status, 403, `cross-tenant read was not denied for ${path}`);
  }

  const unauthenticated = await request("/api/companies");
  assert.equal(unauthenticated.status, 401);
});
