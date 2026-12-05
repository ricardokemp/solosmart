import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { createClient } from "@libsql/client";

const db = createClient({ url: "file::memory:" });

before(async () => {
  const businessSchema = await readFile("../database/migrations/0001_initial_schema.sql", "utf8");
  const authSchema = await readFile("database/0002_better_auth.sql", "utf8");

  await db.executeMultiple(businessSchema);
  await db.executeMultiple(authSchema);
});

after(async () => {
  await db.close();
});

test("both migrations create the expected tables and indexes", async () => {
  const result = await db.execute(
    "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
  );
  const names = result.rows.map((row) => String(row.name));

  for (const table of [
    "companies",
    "users",
    "company_memberships",
    "properties",
    "fields",
    "sampling_campaigns",
    "sampling_points",
    "soil_samples",
    "soil_analyses",
    "soil_analysis_results",
    "stored_files",
    "sample_attachments",
    "devices",
    "sensor_readings",
    "subscriptions",
    "user",
    "session",
    "account",
    "verification"
  ]) {
    assert.ok(names.includes(table), `missing table: ${table}`);
  }

  const indexes = await db.execute(
    "SELECT name FROM sqlite_master WHERE type = 'index'"
  );
  const indexNames = indexes.rows.map((row) => String(row.name));
  assert.ok(indexNames.includes("idx_memberships_user"));
  assert.ok(indexNames.includes("session_userId_idx"));
});

test("membership role constraints reject unsupported roles", async () => {
  await db.execute({
    sql: "INSERT INTO companies (id, name) VALUES (?, ?)",
    args: ["company-a", "Company A"]
  });
  await db.execute({
    sql: "INSERT INTO users (id, auth_user_id, full_name, email) VALUES (?, ?, ?, ?)",
    args: ["profile-a", "auth-a", "Test User", "test@example.com"]
  });

  await assert.rejects(
    db.execute({
      sql: "INSERT INTO company_memberships (id, company_id, user_id, role) VALUES (?, ?, ?, ?)",
      args: ["membership-invalid", "company-a", "profile-a", "superuser"]
    })
  );
});

test("composite foreign keys prevent cross-company property references", async () => {
  await db.execute({
    sql: "INSERT INTO companies (id, name) VALUES (?, ?)",
    args: ["company-b", "Company B"]
  });
  await db.execute({
    sql: "INSERT INTO properties (id, company_id, name) VALUES (?, ?, ?)",
    args: ["property-a", "company-a", "Property A"]
  });

  await assert.rejects(
    db.execute({
      sql: "INSERT INTO fields (id, company_id, property_id, name) VALUES (?, ?, ?, ?)",
      args: ["field-cross-tenant", "company-b", "property-a", "Invalid field"]
    })
  );
});


test("all documented membership roles are accepted", async () => {
  const roles = ["owner", "admin", "agronomist", "field_operator", "viewer"];

  for (const [index, role] of roles.entries()) {
    const userId = `profile-role-${index}`;
    await db.execute({
      sql: "INSERT INTO users (id, auth_user_id, full_name, email) VALUES (?, ?, ?, ?)",
      args: [userId, `auth-role-${index}`, `Role User ${index}`, `role-${index}@example.com`]
    });
    await db.execute({
      sql: "INSERT INTO company_memberships (id, company_id, user_id, role) VALUES (?, ?, ?, ?)",
      args: [`membership-role-${index}`, "company-a", userId, role]
    });
  }

  const result = await db.execute({
    sql: "SELECT role FROM company_memberships WHERE company_id = ? ORDER BY role",
    args: ["company-a"]
  });
  assert.equal(result.rows.length, roles.length);
});

test("database constraints reject invalid property measurements", async () => {
  await assert.rejects(db.execute({
    sql: "INSERT INTO properties (id, company_id, name, total_area_ha) VALUES (?, ?, ?, ?)",
    args: ["property-negative-area", "company-a", "Invalid area", -0.5]
  }));

  await assert.rejects(db.execute({
    sql: "INSERT INTO properties (id, company_id, name, centroid_lat) VALUES (?, ?, ?, ?)",
    args: ["property-invalid-lat", "company-a", "Invalid latitude", 95]
  }));

  await assert.rejects(db.execute({
    sql: "INSERT INTO properties (id, company_id, name, centroid_lon) VALUES (?, ?, ?, ?)",
    args: ["property-invalid-lon", "company-a", "Invalid longitude", -190]
  }));
});

test("database constraints reject invalid sample depths and GPS coordinates", async () => {
  await db.execute({
    sql: "INSERT INTO sampling_campaigns (id, company_id, property_id, name) VALUES (?, ?, ?, ?)",
    args: ["campaign-a", "company-a", "property-a", "Campaign A"]
  });

  await assert.rejects(db.execute({
    sql: `INSERT INTO sampling_points
          (id, company_id, campaign_id, point_code, latitude, longitude)
          VALUES (?, ?, ?, ?, ?, ?)`,
    args: ["point-invalid-lat", "company-a", "campaign-a", "P-INVALID", 91, 0]
  }));

  await db.execute({
    sql: `INSERT INTO sampling_points
          (id, company_id, campaign_id, point_code, latitude, longitude)
          VALUES (?, ?, ?, ?, ?, ?)`,
    args: ["point-a", "company-a", "campaign-a", "P-001", -23.5, -46.6]
  });

  await assert.rejects(db.execute({
    sql: `INSERT INTO soil_samples
          (id, company_id, sampling_point_id, sample_code, depth_from_cm, depth_to_cm)
          VALUES (?, ?, ?, ?, ?, ?)`,
    args: ["sample-invalid-depth", "company-a", "point-a", "S-INVALID", 20, 10]
  }));
});

test("migrations can be applied more than once without duplicating schema objects", async () => {
  const businessSchema = await readFile("../database/migrations/0001_initial_schema.sql", "utf8");
  const authSchema = await readFile("database/0002_better_auth.sql", "utf8");

  await db.executeMultiple(businessSchema);
  await db.executeMultiple(authSchema);

  const result = await db.execute(
    "SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name IN ('companies', 'users', 'company_memberships', 'user', 'session', 'account', 'verification')"
  );
  assert.equal(Number(result.rows[0].count), 7);
});
