import { createClient } from "@libsql/client/web";

interface Env {
  TURSO_DATABASE_URL: string;
  TURSO_AUTH_TOKEN: string;
  APP_ENV?: string;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/api/health") {
      return json({
        status: "ok",
        service: "solosmart-api",
        environment: env.APP_ENV ?? "unknown"
      });
    }

    if (request.method === "GET" && url.pathname === "/api/health/database") {
      if (!env.TURSO_DATABASE_URL || !env.TURSO_AUTH_TOKEN) {
        return json({
          status: "not_configured",
          message: "Turso credentials are not configured."
        }, 503);
      }

      const db = createClient({
        url: env.TURSO_DATABASE_URL,
        authToken: env.TURSO_AUTH_TOKEN
      });

      try {
        await db.execute("SELECT 1");
        return json({ status: "ok", database: "turso" });
      } catch {
        return json({
          status: "error",
          message: "Database connectivity check failed."
        }, 503);
      } finally {
        db.close();
      }
    }

    return json({ error: "not_found" }, 404);
  }
};
