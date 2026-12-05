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

const cols = await db.execute("PRAGMA table_info(companies)");
console.log("Colunas de companies:");
console.log(cols.rows.map(r => `${r.name} (${r.type})`).join("\n"));

db.close();