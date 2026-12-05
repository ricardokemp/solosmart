import { createClient } from "@libsql/client";
import { readFile } from "node:fs/promises";

const env = Object.fromEntries(
  (await readFile(".dev.vars", "utf8"))
    .split(/\r?\n/)
    .filter(l => l && !l.startsWith("#") && l.includes("="))
    .map(l => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
    })
);

const db = createClient({
  url: env.TURSO_DATABASE_URL,
  authToken: env.TURSO_AUTH_TOKEN
});

const companies = await db.execute(
  "SELECT id, name, cnpj, email, phone, city, state_code, created_at FROM companies ORDER BY created_at DESC"
);
console.log("companies:");
console.table(companies.rows);

const memberships = await db.execute(
  `SELECT cm.company_id, c.name AS company_name, cm.role, cm.status, u.full_name AS user_name
   FROM company_memberships cm
   INNER JOIN companies c ON c.id = cm.company_id
   INNER JOIN users u ON u.id = cm.user_id
   ORDER BY cm.created_at DESC`
);
console.log("\nmemberships:");
console.table(memberships.rows);

db.close();