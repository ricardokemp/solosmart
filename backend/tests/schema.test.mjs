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
