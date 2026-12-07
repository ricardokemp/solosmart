import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { createClient } from "@libsql/client/web";
import { drizzle } from "drizzle-orm/libsql/web";
import { authSchema } from "./db/schema";

export interface AuthEnv {
  TURSO_DATABASE_URL: string;
  TURSO_AUTH_TOKEN: string;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL?: string;
  APP_ORIGIN: string;
}

const DEFAULT_AUTH_URL = "https://solosmart-api.kemp-ricardo.workers.dev";

export function createAuth(env: AuthEnv) {
  const client = createClient({
    url: env.TURSO_DATABASE_URL,
    authToken: env.TURSO_AUTH_TOKEN
  });

  const db = drizzle({ client, schema: authSchema });

  const origins = env.APP_ORIGIN
    ? env.APP_ORIGIN.split(",").map(o => o.trim()).filter(Boolean)
    : [];

  const trustedOrigins = Array.from(new Set([
    ...origins,
    "https://ricardokemp.github.io",
    DEFAULT_AUTH_URL,
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5500",
    "http://127.0.0.1:5500",
    "http://localhost:8787",
    "http://127.0.0.1:8787"
  ]));

  let baseURL = DEFAULT_AUTH_URL;
  try {
    const configuredURL = new URL(env.BETTER_AUTH_URL || "");
    if (configuredURL.protocol === "https:" || configuredURL.hostname === "localhost" || configuredURL.hostname === "127.0.0.1") {
      baseURL = configuredURL.origin;
    }
  } catch {
    console.warn("BETTER_AUTH_URL ausente ou inválida; usando a URL padrão do SoloSmart.");
  }

  const auth = betterAuth({
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: authSchema
    }),
    secret: env.BETTER_AUTH_SECRET,
    baseURL,
    trustedOrigins,
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false
    },
    // O frontend está no github.io e a API em workers.dev.
    // O cookie precisa ser enviado em requisições cross-site com credentials: include.
    advanced: {
      defaultCookieAttributes: {
        sameSite: "none",
        secure: true,
        partitioned: true
      }
    },
  });

  return { auth, client };
}
