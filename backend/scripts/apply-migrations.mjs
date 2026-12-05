import { createClient } from "@libsql/client";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

function loadVars(content) {
  const vars = {};

  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const separator = trimmed.indexOf("=");
    if (separator < 1) continue;

    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    vars[key] = value;
  }

  return vars;
}

const expectedTables = [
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
];

let client;

try {
  const envContent = await readFile(".dev.vars", "utf8");
  const env = loadVars(envContent);

  if (
    env.TURSO_DATABASE_URL !==
    "libsql://solosmart-dev-rwkemp.aws-sa-east-1.turso.io"
  ) {
    throw new Error("Database diferente do SoloSmart de desenvolvimento. Execução cancelada.");
  }

  if (!env.TURSO_AUTH_TOKEN) {
    throw new Error("TURSO_AUTH_TOKEN não encontrado.");
  }

  client = createClient({
    url: env.TURSO_DATABASE_URL,
    authToken: env.TURSO_AUTH_TOKEN
  });

  console.log("Conectando ao banco SoloSmart de desenvolvimento...");

  const before = await client.execute(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  );

  const existing = before.rows.map(row => String(row.name));
  const unexpected = existing.filter(
    name => !expectedTables.includes(name)
  );

  if (unexpected.length) {
    throw new Error(
      `Foram encontradas tabelas inesperadas: ${unexpected.join(", ")}. Execução cancelada.`
    );
  }

  console.log(`Tabelas existentes antes da migração: ${existing.length}`);

  const migration1 = await readFile(
    resolve("..", "database", "migrations", "0001_initial_schema.sql"),
    "utf8"
  );

  const migration2 = await readFile(
    resolve("database", "0002_better_auth.sql"),
    "utf8"
  );

  console.log("Aplicando migração 0001, estrutura de negócio...");
  await client.executeMultiple(migration1);
  console.log("Migração 0001 concluída.");

  console.log("Aplicando migração 0002, autenticação...");
  await client.executeMultiple(migration2);
  console.log("Migração 0002 concluída.");

  // ----- Migração 0003 — detalhes da empresa (idempotente via PRAGMA) -----

  const cols = await client.execute("PRAGMA table_info(companies)");
  const colNames = cols.rows.map(r => String(r.name));
  const hasCity = colNames.includes("city");

  if (!hasCity) {
    console.log("Aplicando migração 0003, detalhes da empresa...");
    const migration3 = await readFile(
      resolve("..", "database", "migrations", "0003_company_details.sql"),
      "utf8"
    );
    await client.executeMultiple(migration3);
    console.log("Migração 0003 concluída.");
  } else {
    console.log("Migração 0003 já aplicada, pulando.");
  }

  // ----- Verificação final -----

  const after = await client.execute(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  );

  const created = after.rows.map(row => String(row.name));
  const missing = expectedTables.filter(name => !created.includes(name));

  if (missing.length) {
    throw new Error(
      `Migração incompleta. Tabelas ausentes: ${missing.join(", ")}`
    );
  }

  console.log("");
  console.log("SUCESSO: estrutura do SoloSmart criada.");
  console.log(`Total de tabelas verificadas: ${expectedTables.length}`);
  console.log(created.join(", "));
} catch (error) {
  console.error("");
  console.error("ERRO NA EXECUÇÃO DAS MIGRAÇÕES.");
  console.error(error.message);
  process.exitCode = 1;
} finally {
  client?.close();
}