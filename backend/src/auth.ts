import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { createClient } from "@libsql/client/web";
import { drizzle } from "drizzle-orm/libsql/web";
import { authSchema } from "./db/schema";

export interface AuthEnv {
  TURSO_DATABASE_URL: string;
  TURSO_AUTH_TOKEN: string;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
  APP_ORIGIN: string;
}

export function createAuth(env: AuthEnv) {
  const client = createClient({
    url: env.TURSO_DATABASE_URL,
    authToken: env.TURSO_AUTH_TOKEN
  });

  const db = drizzle({ client, schema: authSchema });

  const auth = betterAuth({
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: authSchema
    }),
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    trustedOrigins: [env.APP_ORIGIN],
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            await client.execute({
              sql: `INSERT INTO users (id, auth_user_id, full_name, email, status)
                    VALUES (?, ?, ?, ?, 'active')
                    ON CONFLICT(auth_user_id) DO UPDATE SET
                      full_name = excluded.full_name,
                      email = excluded.email,
                      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
              args: [crypto.randomUUID(), user.id, user.name, user.email]
            });
          }
        }
      }
    }
  });

  return { auth, client };
}
