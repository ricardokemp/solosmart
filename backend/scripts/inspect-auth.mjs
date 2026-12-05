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

const db = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN });

const user = await db.execute("SELECT id, email, name, emailVerified FROM user");
const session = await db.execute("SELECT id, userId, expiresAt FROM session");
const account = await db.execute("SELECT id, userId, providerId FROM account");
const profile = await db.execute("SELECT id, auth_user_id, email, full_name, status FROM users");

console.log("user:");
console.table(user.rows);
console.log("session:");
console.table(session.rows);
console.log("account:");
console.table(account.rows);
console.log("users (perfil de negócio):");
console.table(profile.rows);

db.close();