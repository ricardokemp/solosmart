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

  // Transforma a string "url1,url2,url3" em um array ["url1", "url2", "url3"]
  // O .trim() remove qualquer espaço acidental que tenha ficado no .dev.vars
  const origins = env.APP_ORIGIN
    ? env.APP_ORIGIN.split(",").map(o => o.trim()).filter(Boolean)
    : [];

  // Garante que as origens locais padrão estejam sempre na lista para o dev
  const trustedOrigins = Array.from(new Set([
    ...origins,
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5500",
    "http://127.0.0.1:5500",
    "http://localhost:8787",
    "http://127.0.0.1:8787"
  ]));

  const auth = betterAuth({
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: authSchema
    }),
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    trustedOrigins: trustedOrigins,
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false
    },
  });

  return { auth, client };
}