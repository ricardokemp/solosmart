import { createClient } from "@libsql/client/web";
import { createAuth, type AuthEnv } from "./auth";

interface Env extends AuthEnv {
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

function normalizeCompanyName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  if (name.length < 2 || name.length > 120) return null;
  return name;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/auth/")) {
      const { auth, client } = createAuth(env);
      try {
        return await auth.handler(request);
      } finally {
        client.close();
      }
    }

    if (request.method === "GET" && url.pathname === "/api/health") {
      return json({
        status: "ok",
        service: "solosmart-api",
        environment: env.APP_ENV ?? "unknown"
      });
    }

    if (request.method === "GET" && url.pathname === "/api/health/database") {
      if (!env.TURSO_DATABASE_URL || !env.TURSO_AUTH_TOKEN) {
        return json({ status: "not_configured" }, 503);
      }

      const db = createClient({
        url: env.TURSO_DATABASE_URL,
        authToken: env.TURSO_AUTH_TOKEN
      });

      try {
        await db.execute("SELECT 1");
        return json({ status: "ok", database: "turso" });
      } catch {
        return json({ status: "error", message: "Database connectivity check failed." }, 503);
      } finally {
        db.close();
      }
    }

    if (url.pathname === "/api/companies" && (request.method === "GET" || request.method === "POST")) {
      const { auth, client: authClient } = createAuth(env);
      try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session?.user?.id) {
          return json({ error: "unauthorized" }, 401);
        }

        const db = authClient;

        const profileResult = await db.execute({
          sql: "SELECT id, full_name, email, status FROM users WHERE auth_user_id = ? AND status = 'active' LIMIT 1",
          args: [session.user.id]
        });
        const profile = profileResult.rows[0];
        if (!profile) {
          return json({ error: "user_profile_not_found" }, 403);
        }

        if (request.method === "GET") {
          const result = await db.execute({
            sql: `SELECT c.id, c.name, c.status, cm.role, cm.created_at
                  FROM company_memberships cm
                  INNER JOIN companies c ON c.id = cm.company_id
                  WHERE cm.user_id = ? AND cm.status = 'active' AND c.status = 'active'
                  ORDER BY c.name COLLATE NOCASE`,
            args: [profile.id]
          });
          return json({ companies: result.rows });
        }

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return json({ error: "invalid_json" }, 400);
        }

        const name = normalizeCompanyName((body as { name?: unknown })?.name);
        if (!name) {
          return json({ error: "invalid_company_name", message: "Company name must contain 2 to 120 characters." }, 400);
        }

        const companyId = crypto.randomUUID();
        const membershipId = crypto.randomUUID();

        const tx = await db.transaction("write");
        try {
          await tx.execute({
            sql: "INSERT INTO companies (id, name) VALUES (?, ?)",
            args: [companyId, name]
          });
          await tx.execute({
            sql: "INSERT INTO company_memberships (id, company_id, user_id, role, status) VALUES (?, ?, ?, 'owner', 'active')",
            args: [membershipId, companyId, profile.id]
          });
          await tx.commit();
        } catch (error) {
          await tx.rollback();
          throw error;
        }

        return json({
          company: {
            id: companyId,
            name,
            role: "owner",
            status: "active"
          }
        }, 201);
      } catch {
        return json({ error: "company_operation_failed" }, 500);
      } finally {
        authClient.close();
      }
    }

    return json({ error: "not_found" }, 404);
  }
};
