import { createClient } from "@libsql/client/web";
import { createAuth, type AuthEnv } from "./auth";

interface Env extends AuthEnv {
  APP_ENV?: string;
  APP_ORIGIN: string;
  PASSWORD_SETUP_TOKEN?: string;
  ASSETS: Fetcher;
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

function parseAllowedOrigins(raw: string | undefined): string[] {
  // O GitHub Pages do SoloSmart é uma origem pública fixa e deve continuar
  // autorizada mesmo se APP_ORIGIN estiver ausente ou mal configurado.
  const configured = (raw || "")
    .split(",")
    .map(o => o.trim())
    .filter(o => o.length > 0);
  return Array.from(new Set([
    ...configured,
    "https://ricardokemp.github.io"
  ]));
}

function isAllowedOrigin(origin: string | null, allowed: string[]): boolean {
  if (!origin) return false;
  return allowed.includes(origin);
}

// --- FUNÇÃO DE UPLOAD VIA APPS SCRIPT ---

async function uploadToDriveViaScript(
  buffer: ArrayBuffer,
  fileName: string,
  mimeType: string,
  amostraId: string,
  observacoes: string,
  fotoId: string,
  email: string
): Promise<string> {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = btoa(binary);

  // Endpoint do Apps Script já configurado para o SoloSmart.
  const scriptUrl = "https://script.google.com/macros/s/AKfycby5iZjwUifG6Vczljaa-01SBnui8rykHpphbgaee8djEEIZG_yAZvE3d2n2gD96rHuC/exec";

  const response = await fetch(scriptUrl, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    redirect: "follow",
    body: JSON.stringify({
      foto_id: fotoId,
      amostra_id: amostraId,
      email,
      fileName,
      mimeType,
      fileContent: base64,
      observacoes
    })
  });

  if (!response.ok) {
    throw new Error(`Apps Script respondeu com HTTP ${response.status}`);
  }

  let data: any;
  try {
    data = await response.json();
  } catch {
    throw new Error("O Apps Script não retornou uma resposta JSON válida.");
  }

  if (!data?.success || typeof data.url !== "string" || !data.url) {
    throw new Error(data?.error || data?.message || "Falha no upload via Apps Script");
  }

  return data.url;
}

// --- FIM DA FUNÇÃO DO APPS SCRIPT ---

async function ensureUserProfile(
  client: ReturnType<typeof createClient>,
  user: { id: string; name: string; email: string }
) {
  await client.execute({
    sql: `INSERT INTO users (id, auth_user_id, full_name, email, status)
          VALUES (?, ?, ?, ?, 'active')
          ON CONFLICT(auth_user_id) DO UPDATE SET
            full_name = excluded.full_name,
            email = excluded.email,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
    args: [crypto.randomUUID(), user.id, user.name || user.email, user.email]
  });

  const result = await client.execute({
    sql: "SELECT id, full_name, email, status FROM users WHERE auth_user_id = ? AND status = 'active' LIMIT 1",
    args: [user.id]
  });

  return result.rows[0] ?? null;
}

async function getUserProfile(
  client: ReturnType<typeof createClient>,
  authUserId: string
) {
  const result = await client.execute({
    sql: "SELECT id, full_name, email, status FROM users WHERE auth_user_id = ? AND status = 'active' LIMIT 1",
    args: [authUserId]
  });
  return result.rows[0] ?? null;
}

async function handleRequest(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const requestOrigin = request.headers.get("Origin");
    const allowedOrigins = parseAllowedOrigins(env.APP_ORIGIN);

    if (!url.pathname.startsWith("/api/auth/") &&
        request.method === "POST" &&
        !isAllowedOrigin(requestOrigin, allowedOrigins)) {
      return json({ error: "untrusted_origin" }, 403);
    }

    if (request.method === "OPTIONS") {
      if (!isAllowedOrigin(requestOrigin, allowedOrigins)) {
        return new Response(null, { status: 403 });
      }
      return new Response(null, { status: 204 });
    }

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
      } catch (error) {
        console.error("health_database_error:", error);
        return json({ status: "error", message: "Database connectivity check failed." }, 503);
      } finally {
        db.close();
      }
    }

    // Configuração inicial de senha, protegida por segredo temporário do Worker.
    // A rota só atende a conta previamente definida e recusa contas que já tenham credencial.
    if (request.method === "POST" && url.pathname === "/api/admin/password-setup") {
      const configuredToken = env.PASSWORD_SETUP_TOKEN || "";
      const providedToken = request.headers.get("x-password-setup-token") || "";
      if (!configuredToken || providedToken.length !== configuredToken.length || providedToken !== configuredToken) {
        return json({ error: "unauthorized" }, 401);
      }

      let client: ReturnType<typeof createAuth>["client"] | undefined;
      try {
        const { auth, client: authClient } = createAuth(env);
        client = authClient;
        let body: any;
        try { body = await request.json(); }
        catch { return json({ error: "invalid_json" }, 400); }

        const newPassword = typeof body?.password === "string" ? body.password : "";
        if (newPassword.length < 8 || newPassword.length > 128) {
          return json({ error: "invalid_password_length" }, 400);
        }

        const userResult = await client.execute({
          sql: "SELECT id FROM \"user\" WHERE lower(email) = ? LIMIT 1",
          args: ["kemp.ricardo@gmail.com"]
        });
        const user = userResult.rows[0];
        if (!user) return json({ error: "target_user_not_found" }, 404);

        const accountResult = await client.execute({
          sql: "SELECT id FROM account WHERE userId = ? AND providerId = 'credential' LIMIT 1",
          args: [String(user.id)]
        });
        if (accountResult.rows.length) {
          return json({ error: "credential_already_exists" }, 409);
        }

        // O próprio Better Auth gera o hash scrypt e persiste pelo adaptador oficial.
        const context = await auth.$context;
        const passwordHash = await context.password.hash(newPassword);
        await context.internalAdapter.createAccount({
          accountId: String(user.id),
          providerId: "credential",
          userId: String(user.id),
          password: passwordHash
        });

        return json({ success: true, message: "password_configured" });
      } catch (error) {
        console.error("password_setup_error:", error);
        return json({ error: "password_setup_failed" }, 500);
      } finally {
        if (client) client.close();
      }
    }

    if (request.method === "POST" && url.pathname === "/api/profile/bootstrap") {
      const { auth, client } = createAuth(env);
      try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session?.user?.id) return json({ error: "unauthorized" }, 401);

        const profile = await ensureUserProfile(client, {
          id: session.user.id,
          name: session.user.name,
          email: session.user.email
        });
        if (!profile) return json({ error: "user_profile_not_found" }, 403);

        return json({ profile });
      } catch (error) {
        console.error("profile_bootstrap_error:", error);
        return json({ error: "profile_bootstrap_failed" }, 500);
      } finally {
        client.close();
      }
    }

    if (request.method === "POST" && url.pathname === "/api/onboarding") {
      const { auth, client } = createAuth(env);
      try {
        let body: unknown;
        try { body = await request.json(); }
        catch { return json({ error: "invalid_json" }, 400); }

        const input = body as any;
        const empresaNome = typeof input?.empresa?.nome === "string" ? input.empresa.nome.trim() : "";
        const responsavelNome = typeof input?.responsavel?.nome === "string" ? input.responsavel.nome.trim() : "";
        const responsavelEmail = typeof input?.responsavel?.email === "string" ? input.responsavel.email.trim().toLowerCase() : "";
        const responsavelSenha = typeof input?.responsavel?.senha === "string" ? input.responsavel.senha : "";

        if (empresaNome.length < 2 || empresaNome.length > 120) return json({ error: "invalid_company_name" }, 400);
        if (responsavelNome.length < 2) return json({ error: "invalid_responsavel_name" }, 400);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(responsavelEmail)) return json({ error: "invalid_email" }, 400);
        if (responsavelSenha.length < 8) return json({ error: "invalid_password" }, 400);

        let signUpResult;
        try {
          signUpResult = await auth.api.signUpEmail({
            body: { email: responsavelEmail, password: responsavelSenha, name: responsavelNome }
          });
        } catch (e: any) {
          const msg = String(e?.message || "");
          if (msg.includes("already") || msg.includes("exists")) return json({ error: "email_already_registered" }, 409);
          console.error("onboarding_signup_error:", e);
          return json({ error: "signup_failed" }, 500);
        }

        if (!signUpResult?.user?.id) return json({ error: "signup_failed" }, 500);
        const authUserId = signUpResult.user.id;
        const profileId = crypto.randomUUID();

        await client.execute({
          sql: `INSERT INTO users (id, auth_user_id, full_name, email, status) VALUES (?, ?, ?, ?, 'active')`,
          args: [profileId, authUserId, responsavelNome, responsavelEmail]
        });

        const companyId = crypto.randomUUID();
        const membershipId = crypto.randomUUID();
        const cnpj = typeof input?.empresa?.cnpj === "string" ? input.empresa.cnpj.trim().slice(0, 20) : null;
        const emailEmpresa = typeof input?.empresa?.email === "string" ? input.empresa.email.trim().toLowerCase().slice(0, 120) : null;
        const telefone = typeof input?.empresa?.telefone === "string" ? input.empresa.telefone.trim().slice(0, 30) : null;
        const cidade = typeof input?.empresa?.cidade === "string" ? input.empresa.cidade.trim().slice(0, 120) : null;
        const estado = typeof input?.empresa?.estado === "string" ? input.empresa.estado.trim().slice(0, 2).toUpperCase() : null;

        const tx = await client.transaction("write");
        try {
          await tx.execute({
            sql: `INSERT INTO companies (id, name, cnpj, email, phone, city, state_code) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            args: [companyId, empresaNome, cnpj, emailEmpresa, telefone, cidade, estado]
          });
          await tx.execute({
            sql: `INSERT INTO company_memberships (id, company_id, user_id, role, status) VALUES (?, ?, ?, 'owner', 'active')`,
            args: [membershipId, companyId, profileId]
          });
          await tx.commit();
        } catch (error) {
          await tx.rollback();
          return json({ error: "company_creation_failed" }, 500);
        }

        return json({
          user: { id: authUserId, email: responsavelEmail, name: responsavelNome },
          profile: { id: profileId, full_name: responsavelNome, email: responsavelEmail },
          company: { id: companyId, name: empresaNome, role: "owner" }
        }, 201);
      } catch (error) {
        console.error("onboarding_error:", error);
        return json({ error: "onboarding_failed" }, 500);
      } finally {
        client.close();
      }
    }

    if (url.pathname === "/api/companies" && (request.method === "GET" || request.method === "POST")) {
      const { auth, client: authClient } = createAuth(env);
      try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session?.user?.id) return json({ error: "unauthorized" }, 401);
        const profile = await getUserProfile(authClient, session.user.id);
        if (!profile) return json({ error: "user_profile_not_found" }, 403);

        if (request.method === "GET") {
          const result = await authClient.execute({
            sql: `SELECT c.id, c.name, c.status, cm.role, cm.created_at FROM company_memberships cm INNER JOIN companies c ON c.id = cm.company_id WHERE cm.user_id = ? AND cm.status = 'active' AND c.status = 'active' ORDER BY c.name COLLATE NOCASE`,
            args: [profile.id]
          });
          return json({ companies: result.rows });
        }

        let body: any;
        try { body = await request.json(); } catch { return json({ error: "invalid_json" }, 400); }
        const name = normalizeCompanyName(body?.name);
        if (!name) return json({ error: "invalid_company_name" }, 400);

        const companyId = crypto.randomUUID();
        const membershipId = crypto.randomUUID();

        const tx = await authClient.transaction("write");
        try {
          await tx.execute({ sql: "INSERT INTO companies (id, name) VALUES (?, ?)", args: [companyId, name] });
          await tx.execute({ sql: "INSERT INTO company_memberships (id, company_id, user_id, role, status) VALUES (?, ?, ?, 'owner', 'active')", args: [membershipId, companyId, profile.id] });
          await tx.commit();
        } catch (error) {
          await tx.rollback();
          throw error;
        }

        return json({ company: { id: companyId, name, role: "owner", status: "active" } }, 201);
      } catch (error) {
        return json({ error: "company_operation_failed" }, 500);
      } finally {
        authClient.close();
      }
    }

    if (url.pathname === "/api/overview" && request.method === "GET") {
      const { auth, client } = createAuth(env);
      try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session?.user?.id) return json({ error: "unauthorized" }, 401);
        const profile = await getUserProfile(client, session.user.id);
        if (!profile) return json({ error: "user_profile_not_found" }, 403);

        const membershipFilter = `
          EXISTS (
            SELECT 1
            FROM company_memberships cm
            INNER JOIN companies co
              ON co.id = cm.company_id
             AND co.status = 'active'
            WHERE cm.company_id = entity.company_id
              AND cm.user_id = ?
              AND cm.status = 'active'
          )
        `;

        const companiesResult = await client.execute({
          sql: `SELECT c.id, c.name, c.status, cm.role
                FROM company_memberships cm
                INNER JOIN companies c ON c.id = cm.company_id
                WHERE cm.user_id = ?
                  AND cm.status = 'active'
                  AND c.status = 'active'
                ORDER BY c.name COLLATE NOCASE`,
          args: [profile.id]
        });

        const propertiesResult = await client.execute({
          sql: `SELECT p.id, p.company_id, c.name AS company_name,
                       p.name, p.municipality, p.state_code,
                       p.total_area_ha, p.status, p.created_at
                FROM properties p
                INNER JOIN companies c ON c.id = p.company_id
                WHERE p.status != 'archived'
                  AND EXISTS (
                    SELECT 1
                    FROM company_memberships cm
                    INNER JOIN companies co
                      ON co.id = cm.company_id
                     AND co.status = 'active'
                    WHERE cm.company_id = p.company_id
                      AND cm.user_id = ?
                      AND cm.status = 'active'
                  )
                ORDER BY c.name COLLATE NOCASE, p.name COLLATE NOCASE`,
          args: [profile.id]
        });

        const [fieldsResult, campaignsResult, pointsResult] = await Promise.all([
          client.execute({
            sql: `SELECT COUNT(*) AS total
                  FROM fields entity
                  WHERE entity.status != 'archived'
                    AND ${membershipFilter}`,
            args: [profile.id]
          }),
          client.execute({
            sql: `SELECT COUNT(*) AS total
                  FROM sampling_campaigns entity
                  WHERE ${membershipFilter}`,
            args: [profile.id]
          }),
          client.execute({
            sql: `SELECT COUNT(*) AS total
                  FROM sampling_points entity
                  WHERE ${membershipFilter}`,
            args: [profile.id]
          })
        ]);

        return json({
          companies: companiesResult.rows,
          properties: propertiesResult.rows,
          totals: {
            properties: propertiesResult.rows.length,
            fields: Number(fieldsResult.rows[0]?.total || 0),
            campaigns: Number(campaignsResult.rows[0]?.total || 0),
            points: Number(pointsResult.rows[0]?.total || 0)
          }
        });
      } catch (error) {
        console.error("overview_error:", error);
        return json({ error: "overview_failed" }, 500);
      } finally {
        client.close();
      }
    }

    const propertiesMatch = url.pathname.match(/^\/api\/companies\/([^/]+)\/properties$/);
    if (propertiesMatch && (request.method === "GET" || request.method === "POST")) {
      const companyId = propertiesMatch[1];
      const { auth, client } = createAuth(env);
      try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session?.user?.id) return json({ error: "unauthorized" }, 401);
        const profile = await getUserProfile(client, session.user.id);
        if (!profile) return json({ error: "user_profile_not_found" }, 403);

        const membershipResult = await client.execute({
          sql: `SELECT cm.role FROM company_memberships cm INNER JOIN companies co ON co.id = cm.company_id AND co.status = 'active' WHERE cm.company_id = ? AND cm.user_id = ? AND cm.status = 'active' LIMIT 1`,
          args: [companyId, profile.id]
        });
        const membership = membershipResult.rows[0];
        if (!membership) return json({ error: "company_access_denied" }, 403);

        if (request.method === "GET") {
          const result = await client.execute({
            sql: `SELECT id, name, registration_code, description, municipality, state_code, country_code, total_area_ha, centroid_lat, centroid_lon, status, created_at FROM properties WHERE company_id = ? AND status != 'archived' ORDER BY name COLLATE NOCASE`,
            args: [companyId]
          });
          return json({ properties: result.rows });
        }

        if (!["owner", "admin", "agronomist"].includes(String(membership.role))) return json({ error: "insufficient_permissions" }, 403);

        let body: any;
        try { body = await request.json(); } catch { return json({ error: "invalid_json" }, 400); }

        const name = normalizeCompanyName(body?.name);
        if (!name) return json({ error: "invalid_property_name" }, 400);
        const area = body?.total_area_ha;
        if (area !== undefined && area !== null && (typeof area !== "number" || !Number.isFinite(area) || area < 0)) return json({ error: "invalid_total_area_ha" }, 400);
        const lat = body?.centroid_lat;
        const lon = body?.centroid_lon;
        if ((lat !== undefined && lat !== null && (typeof lat !== "number" || lat < -90 || lat > 90)) || (lon !== undefined && lon !== null && (typeof lon !== "number" || lon < -180 || lon > 180))) return json({ error: "invalid_coordinates" }, 400);

        const propertyId = crypto.randomUUID();
        await client.execute({
          sql: `INSERT INTO properties (id, company_id, name, registration_code, description, municipality, state_code, total_area_ha, centroid_lat, centroid_lon) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [propertyId, companyId, name, body?.registration_code || null, body?.description || null, body?.municipality || null, body?.state_code || null, area ?? null, lat ?? null, lon ?? null]
        });

        return json({ property: { id: propertyId, company_id: companyId, name, total_area_ha: area ?? null, centroid_lat: lat ?? null, centroid_lon: lon ?? null } }, 201);
      } catch (error) {
        return json({ error: "property_operation_failed" }, 500);
      } finally {
        client.close();
      }
    }

    const fieldsMatch = url.pathname.match(/^\/api\/companies\/([^/]+)\/properties\/([^/]+)\/fields$/);
    if (fieldsMatch && (request.method === "GET" || request.method === "POST")) {
      const [, companyId, propertyId] = fieldsMatch;
      const { auth, client } = createAuth(env);
      try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session?.user?.id) return json({ error: "unauthorized" }, 401);
        const profile = await getUserProfile(client, session.user.id);
        if (!profile) return json({ error: "user_profile_not_found" }, 403);

        const membershipResult = await client.execute({
          sql: `SELECT cm.role FROM company_memberships cm INNER JOIN companies co ON co.id = cm.company_id AND co.status = 'active' WHERE cm.company_id = ? AND cm.user_id = ? AND cm.status = 'active' LIMIT 1`,
          args: [companyId, profile.id]
        });
        const membership = membershipResult.rows[0];
        if (!membership) return json({ error: "company_access_denied" }, 403);

        const propertyResult = await client.execute({
          sql: "SELECT id FROM properties WHERE id = ? AND company_id = ? AND status = 'active' LIMIT 1",
          args: [propertyId, companyId]
        });
        if (!propertyResult.rows.length) return json({ error: "property_not_found" }, 404);

        if (request.method === "GET") {
          const result = await client.execute({
            sql: `SELECT id, name, code, area_ha, notes, status, created_at FROM fields WHERE company_id = ? AND property_id = ? AND status != 'archived' ORDER BY name COLLATE NOCASE`,
            args: [companyId, propertyId]
          });
          return json({ fields: result.rows });
        }

        if (!["owner", "admin", "agronomist"].includes(String(membership.role))) return json({ error: "insufficient_permissions" }, 403);

        let body: any;
        try { body = await request.json(); } catch { return json({ error: "invalid_json" }, 400); }

        const name = normalizeCompanyName(body?.name);
        if (!name) return json({ error: "invalid_field_name" }, 400);
        const area = body?.area_ha;
        if (area !== undefined && area !== null && (typeof area !== "number" || !Number.isFinite(area) || area < 0)) return json({ error: "invalid_area_ha" }, 400);

        const fieldId = crypto.randomUUID();
        await client.execute({
          sql: `INSERT INTO fields (id, company_id, property_id, name, code, area_ha, notes) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          args: [fieldId, companyId, propertyId, name, body?.code || null, area ?? null, body?.notes || null]
        });
        return json({ field: { id: fieldId, company_id: companyId, property_id: propertyId, name, area_ha: area ?? null } }, 201);
      } catch (error) {
        return json({ error: "field_operation_failed" }, 500);
      } finally {
        client.close();
      }
    }

    const campaignsMatch = url.pathname.match(/^\/api\/companies\/([^/]+)\/campaigns$/);
    if (campaignsMatch && (request.method === "GET" || request.method === "POST")) {
      const companyId = campaignsMatch[1];
      const { auth, client } = createAuth(env);
      try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session?.user?.id) return json({ error: "unauthorized" }, 401);
        const profile = await getUserProfile(client, session.user.id);
        if (!profile) return json({ error: "user_profile_not_found" }, 403);

        const membershipResult = await client.execute({
          sql: `SELECT cm.role FROM company_memberships cm INNER JOIN companies co ON co.id = cm.company_id AND co.status = 'active' WHERE cm.company_id = ? AND cm.user_id = ? AND cm.status = 'active' LIMIT 1`,
          args: [companyId, profile.id]
        });
        const membership = membershipResult.rows[0];
        if (!membership) return json({ error: "company_access_denied" }, 403);

        if (request.method === "GET") {
          const result = await client.execute({
            sql: `SELECT id, property_id, field_id, name, campaign_type, planned_date, started_at, completed_at, status, notes, created_at FROM sampling_campaigns WHERE company_id = ? ORDER BY planned_date DESC, created_at DESC`,
            args: [companyId]
          });
          return json({ campaigns: result.rows });
        }

        if (!["owner", "admin", "agronomist"].includes(String(membership.role))) return json({ error: "insufficient_permissions" }, 403);

        let body: any;
        try { body = await request.json(); } catch { return json({ error: "invalid_json" }, 400); }

        const name = normalizeCompanyName(body?.name);
        const propertyId = typeof body?.property_id === "string" ? body.property_id : "";
        if (!name || !propertyId) return json({ error: "invalid_campaign_data" }, 400);

        const property = await client.execute({
          sql: "SELECT id FROM properties WHERE id = ? AND company_id = ? AND status = 'active' LIMIT 1",
          args: [propertyId, companyId]
        });
        if (!property.rows.length) return json({ error: "property_not_found" }, 404);

        const fieldId = typeof body?.field_id === "string" && body.field_id.trim() ? body.field_id.trim() : null;
        if (fieldId) {
          const field = await client.execute({
            sql: "SELECT id FROM fields WHERE id = ? AND company_id = ? AND property_id = ? AND status = 'active' LIMIT 1",
            args: [fieldId, companyId, propertyId]
          });
          if (!field.rows.length) return json({ error: "field_not_found" }, 404);
        }

        const plannedDate = typeof body?.planned_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.planned_date) ? body.planned_date : null;
        const campaignType = typeof body?.campaign_type === "string" ? body.campaign_type.trim().slice(0, 60) : "soil_sampling";
        const campaignId = crypto.randomUUID();
        await client.execute({
          sql: `INSERT INTO sampling_campaigns (id, company_id, property_id, field_id, name, campaign_type, planned_date, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [campaignId, companyId, propertyId, fieldId, name, campaignType || "soil_sampling", plannedDate, body?.notes || null]
        });
        return json({ campaign: { id: campaignId, company_id: companyId, property_id: propertyId, field_id: fieldId, name, campaign_type: campaignType || "soil_sampling", planned_date: plannedDate, status: "planned" } }, 201);
      } catch (error) {
        return json({ error: "campaign_operation_failed" }, 500);
      } finally {
        client.close();
      }
    }


    // ----- Consulta de análises laboratoriais para relatórios -----
    const soilAnalysesMatch = url.pathname.match(new RegExp("^/api/companies/([^/]+)/soil-analyses$"));
    if (soilAnalysesMatch && request.method === "GET") {
      const companyId = soilAnalysesMatch[1];
      const { auth, client } = createAuth(env);
      try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session?.user?.id) return json({ error: "unauthorized" }, 401);
        const profile = await getUserProfile(client, session.user.id);
        if (!profile) return json({ error: "user_profile_not_found" }, 403);
        const membership = await client.execute({
          sql: `SELECT cm.company_id
                FROM company_memberships cm
                INNER JOIN companies co ON co.id = cm.company_id
                WHERE cm.company_id = ? AND cm.user_id = ?
                  AND cm.status = 'active' AND co.status = 'active'
                LIMIT 1`,
          args: [companyId, profile.id]
        });
        if (!membership.rows.length) return json({ error: "company_access_denied" }, 403);
        const result = await client.execute({
          sql: `SELECT
                  sa.id AS analysis_id, sa.sample_id, sa.laboratory_name,
                  sa.report_code, sa.analysed_at, sa.method_reference,
                  sa.notes AS analysis_notes, ss.sample_code, ss.collected_at,
                  ss.depth_from_cm, ss.depth_to_cm, ss.sample_kind,
                  ss.status AS sample_status, sp.point_code,
                  c.id AS campaign_id, c.name AS campaign_name, c.property_id,
                  f.name AS field_name, sar.parameter_code, sar.parameter_name,
                  sar.value_numeric, sar.value_text, sar.unit, sar.reference_range
                FROM soil_analyses sa
                INNER JOIN soil_samples ss
                  ON ss.id = sa.sample_id AND ss.company_id = sa.company_id
                INNER JOIN sampling_points sp
                  ON sp.id = ss.sampling_point_id AND sp.company_id = ss.company_id
                INNER JOIN sampling_campaigns c
                  ON c.id = sp.campaign_id AND c.company_id = ss.company_id
                LEFT JOIN fields f
                  ON f.id = sp.field_id AND f.company_id = sp.company_id
                LEFT JOIN soil_analysis_results sar
                  ON sar.analysis_id = sa.id AND sar.company_id = sa.company_id
                WHERE sa.company_id = ?
                ORDER BY sa.analysed_at DESC, ss.sample_code COLLATE NOCASE,
                         sar.parameter_code COLLATE NOCASE`,
          args: [companyId]
        });
        return json({ analyses: result.rows });
      } catch (error) {
        console.error("soil_analyses_report_error:", error);
        return json({ error: "soil_analyses_report_failed" }, 500);
      } finally {
        client.close();
      }
    }

    const samplesMatch = url.pathname.match(/^\/api\/companies\/([^/]+)\/campaigns\/([^/]+)\/samples$/);
    if (samplesMatch && (request.method === "GET" || request.method === "POST")) {
      const [, companyId, campaignId] = samplesMatch;
      const { auth, client } = createAuth(env);
      try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session?.user?.id) return json({ error: "unauthorized" }, 401);

        const profile = await getUserProfile(client, session.user.id);
        if (!profile) return json({ error: "user_profile_not_found" }, 403);

        const membership = await client.execute({
          sql: `SELECT cm.role
                FROM company_memberships cm
                INNER JOIN companies co ON co.id = cm.company_id
                WHERE cm.company_id = ?
                  AND cm.user_id = ?
                  AND cm.status = 'active'
                  AND co.status = 'active'
                LIMIT 1`,
          args: [companyId, profile.id]
        });
        const member = membership.rows[0];
        if (!member) return json({ error: "company_access_denied" }, 403);

        const campaign = await client.execute({
          sql: "SELECT id, property_id FROM sampling_campaigns WHERE id = ? AND company_id = ? LIMIT 1",
          args: [campaignId, companyId]
        });
        if (!campaign.rows.length) return json({ error: "campaign_not_found" }, 404);

        if (request.method === "GET") {
          const result = await client.execute({
            sql: `SELECT
                    ss.id, ss.company_id, ss.sampling_point_id, ss.sample_code,
                    ss.collected_at, ss.depth_from_cm, ss.depth_to_cm, ss.sample_kind,
                    ss.laboratory_name, ss.laboratory_reference, ss.status, ss.notes,
                    ss.created_at, sp.point_code, sp.latitude, sp.longitude, sp.altitude_m,
                    sp.field_id, f.name AS field_name, c.id AS campaign_id,
                    c.name AS campaign_name, c.property_id, p.name AS property_name
                  FROM soil_samples ss
                  INNER JOIN sampling_points sp
                    ON sp.id = ss.sampling_point_id AND sp.company_id = ss.company_id
                  INNER JOIN sampling_campaigns c
                    ON c.id = sp.campaign_id AND c.company_id = ss.company_id
                  LEFT JOIN fields f
                    ON f.id = sp.field_id AND f.company_id = sp.company_id
                  INNER JOIN properties p
                    ON p.id = c.property_id AND p.company_id = c.company_id
                  WHERE ss.company_id = ? AND c.id = ?
                  ORDER BY ss.created_at DESC, ss.sample_code COLLATE NOCASE`,
            args: [companyId, campaignId]
          });
          return json({ samples: result.rows });
        }

        if (!["owner", "admin", "agronomist", "field_operator"].includes(String(member.role))) {
          return json({ error: "insufficient_permissions" }, 403);
        }

        let body: any;
        try { body = await request.json(); }
        catch { return json({ error: "invalid_json" }, 400); }

        const pointCode = typeof body?.point_code === "string" ? body.point_code.trim().slice(0, 60) : "";
        const sampleCode = typeof body?.sample_code === "string" && body.sample_code.trim()
          ? body.sample_code.trim().slice(0, 80)
          : "A-" + Date.now().toString(36).toUpperCase();
        const lat = body?.latitude;
        const lon = body?.longitude;
        const fieldId = typeof body?.field_id === "string" && body.field_id.trim() ? body.field_id.trim() : null;
        const collectedAt = typeof body?.collected_at === "string" && body.collected_at.trim()
          ? body.collected_at.trim()
          : null;
        const notes = typeof body?.notes === "string" ? body.notes.trim().slice(0, 1000) : null;

        if (!pointCode || typeof lat !== "number" || !Number.isFinite(lat) || lat < -90 || lat > 90 ||
            typeof lon !== "number" || !Number.isFinite(lon) || lon < -180 || lon > 180) {
          return json({ error: "invalid_sample_location" }, 400);
        }

        if (fieldId) {
          const field = await client.execute({
            sql: `SELECT id FROM fields
                  WHERE id = ? AND company_id = ? AND property_id = ? AND status = 'active'
                  LIMIT 1`,
            args: [fieldId, companyId, campaign.rows[0].property_id]
          });
          if (!field.rows.length) return json({ error: "field_not_found_for_campaign" }, 400);
        }

        const pointId = crypto.randomUUID();
        const sampleId = crypto.randomUUID();
        const tx = await client.transaction("write");
        try {
          await tx.execute({
            sql: `INSERT INTO sampling_points
                  (id, company_id, campaign_id, field_id, point_code, latitude, longitude, notes)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [pointId, companyId, campaignId, fieldId, pointCode, Number(lat.toFixed(4)), Number(lon.toFixed(4)), notes]
          });
          await tx.execute({
            sql: `INSERT INTO soil_samples
                  (id, company_id, sampling_point_id, sample_code, collected_at,
                   depth_from_cm, depth_to_cm, sample_kind, status, notes)
                  VALUES (?, ?, ?, ?, ?, 0, 20, 'soil', 'collected', ?)`,
            args: [sampleId, companyId, pointId, sampleCode, collectedAt, notes]
          });
          await tx.commit();
        } catch (error) {
          await tx.rollback();
          throw error;
        }

        return json({
          sample: {
            id: sampleId, company_id: companyId, sampling_point_id: pointId,
            sample_code: sampleCode, point_code: pointCode, collected_at: collectedAt,
            latitude: Number(lat.toFixed(4)), longitude: Number(lon.toFixed(4)),
            depth_from_cm: 0, depth_to_cm: 20, field_id: fieldId, notes
          }
        }, 201);
      } catch (error) {
        console.error("soil_sample_operation_error:", error);
        return json({ error: "soil_sample_operation_failed" }, 500);
      } finally {
        client.close();
      }
    }

    const pointsMatch = url.pathname.match(/^\/api\/companies\/([^/]+)\/campaigns\/([^/]+)\/points$/);
    if (pointsMatch && (request.method === "GET" || request.method === "POST")) {
      const [, companyId, campaignId] = pointsMatch;
      const { auth, client } = createAuth(env);
      try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session?.user?.id) return json({ error: "unauthorized" }, 401);
        const profile = await getUserProfile(client, session.user.id);
        if (!profile) return json({ error: "user_profile_not_found" }, 403);

        const membershipResult = await client.execute({
          sql: `SELECT cm.role FROM company_memberships cm INNER JOIN companies co ON co.id = cm.company_id AND co.status = 'active' WHERE cm.company_id = ? AND cm.user_id = ? AND cm.status = 'active' LIMIT 1`,
          args: [companyId, profile.id]
        });
        const membership = membershipResult.rows[0];
        if (!membership) return json({ error: "company_access_denied" }, 403);

        const campaignResult = await client.execute({
          sql: "SELECT id FROM sampling_campaigns WHERE id = ? AND company_id = ? LIMIT 1",
          args: [campaignId, companyId]
        });
        if (!campaignResult.rows.length) return json({ error: "campaign_not_found" }, 404);

        if (request.method === "GET") {
          const result = await client.execute({
            sql: `SELECT id, point_code, field_id, latitude, longitude, altitude_m, accuracy_m, collection_status, notes, created_at FROM sampling_points WHERE company_id = ? AND campaign_id = ? ORDER BY point_code COLLATE NOCASE`,
            args: [companyId, campaignId]
          });
          return json({ points: result.rows });
        }

        if (!["owner", "admin", "agronomist", "field_operator"].includes(String(membership.role))) return json({ error: "insufficient_permissions" }, 403);

        let body: any;
        try { body = await request.json(); } catch { return json({ error: "invalid_json" }, 400); }

        const pointCode = typeof body?.point_code === "string" ? body.point_code.trim().slice(0, 60) : "";
        const lat = body?.latitude;
        const lon = body?.longitude;
        if (!pointCode || typeof lat !== "number" || !Number.isFinite(lat) || lat < -90 || lat > 90 || typeof lon !== "number" || !Number.isFinite(lon) || lon < -180 || lon > 180) {
          return json({ error: "invalid_point_data" }, 400);
        }

        const fieldId = typeof body?.field_id === "string" && body.field_id.trim() ? body.field_id.trim() : null;
        if (fieldId) {
          const field = await client.execute({
            sql: `SELECT f.id FROM fields f INNER JOIN sampling_campaigns c ON c.company_id = f.company_id AND c.property_id = f.property_id WHERE f.id = ? AND f.company_id = ? AND c.id = ? AND f.status = 'active' LIMIT 1`,
            args: [fieldId, companyId, campaignId]
          });
          if (!field.rows.length) return json({ error: "field_not_found_for_campaign" }, 400);
        }

        const altitude = body?.altitude_m;
        const accuracy = body?.accuracy_m;
        if (altitude !== undefined && altitude !== null && (typeof altitude !== "number" || !Number.isFinite(altitude))) return json({ error: "invalid_altitude" }, 400);
        if (accuracy !== undefined && accuracy !== null && (typeof accuracy !== "number" || !Number.isFinite(accuracy) || accuracy < 0)) return json({ error: "invalid_accuracy" }, 400);

        const pointId = crypto.randomUUID();
        await client.execute({
          sql: `INSERT INTO sampling_points (id, company_id, campaign_id, field_id, point_code, latitude, longitude, altitude_m, accuracy_m, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [pointId, companyId, campaignId, fieldId, pointCode, lat, lon, altitude ?? null, accuracy ?? null, body?.notes || null]
        });

        return json({ point: { id: pointId, company_id: companyId, campaign_id: campaignId, field_id: fieldId, point_code: pointCode, latitude: lat, longitude: lon, altitude_m: altitude ?? null, accuracy_m: accuracy ?? null, collection_status: "pending" } }, 201);
      } catch (error) {
        return json({ error: "sampling_point_operation_failed" }, 500);
      } finally {
        client.close();
      }
    }

    // ----- Galeria e Upload de Fotografias -----

    if (request.method === "GET" && url.pathname === "/api/photos") {
      const { auth, client } = createAuth(env);
      try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session?.user?.id) return json({ error: "unauthorized" }, 401);

        const profile = await getUserProfile(client, session.user.id);
        if (!profile) return json({ error: "user_profile_not_found" }, 403);

        const companyId = url.searchParams.get("company_id");
        const amostraId = url.searchParams.get("amostra_id");

        if (companyId) {
          const membership = await client.execute({
            sql: `SELECT cm.company_id
                  FROM company_memberships cm
                  INNER JOIN companies co ON co.id = cm.company_id
                  WHERE cm.company_id = ?
                    AND cm.user_id = ?
                    AND cm.status = 'active'
                    AND co.status = 'active'
                  LIMIT 1`,
            args: [companyId, profile.id]
          });
          if (!membership.rows.length) return json({ error: "company_access_denied" }, 403);
        }

        const conditions: string[] = [
          `EXISTS (
            SELECT 1
            FROM company_memberships cm
            INNER JOIN companies co ON co.id = cm.company_id
            WHERE cm.company_id = sf.company_id
              AND cm.user_id = ?
              AND cm.status = 'active'
              AND co.status = 'active'
          )`
        ];
        const args: any[] = [profile.id];

        if (companyId) {
          conditions.push("sf.company_id = ?");
          args.push(companyId);
        }

        if (amostraId) {
          conditions.push("sa.sample_id = ?");
          args.push(amostraId);
        }

        const result = await client.execute({
          sql: `SELECT
                  sf.id AS foto_id,
                  sa.sample_id AS amostra_id,
                  sf.original_name AS nome_arquivo,
                  sf.object_key AS arquivo_url,
                  sf.created_at AS data_upload,
                  sa.caption AS observacoes,
                  sf.mime_type,
                  sf.size_bytes
                FROM sample_attachments sa
                INNER JOIN stored_files sf
                  ON sf.id = sa.file_id
                 AND sf.company_id = sa.company_id
                WHERE ${conditions.join(" AND ")}
                ORDER BY sf.created_at DESC`,
          args
        });

        return json({ photos: result.rows });
      } catch (error) {
        console.error("photos_list_error:", error);
        return json({ error: "photos_list_failed" }, 500);
      } finally {
        client.close();
      }
    }

    // A página atual usa POST /api/photos com JSON/Base64.
    // POST /api/upload continua aceitando FormData para compatibilidade.
    if (
      request.method === "POST" &&
      (url.pathname === "/api/photos" || url.pathname === "/api/upload")
    ) {
      const { auth, client } = createAuth(env);
      try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session?.user?.id) return json({ error: "unauthorized" }, 401);

        const profile = await getUserProfile(client, session.user.id);
        if (!profile) return json({ error: "user_profile_not_found" }, 403);

        let fileName = "";
        let mimeType = "";
        let amostraId = "";
        let observacoes = "";
        let fotoId = "";
        let fileBuffer: ArrayBuffer;

        const contentType = request.headers.get("Content-Type") || "";

        if (contentType.toLowerCase().includes("multipart/form-data")) {
          const formData = await request.formData();
          const file = formData.get("file");
          if (!(file instanceof File)) return json({ error: "missing_file" }, 400);

          fileName = file.name;
          mimeType = file.type;
          amostraId = String(formData.get("amostra_id") || "");
          observacoes = String(formData.get("observacoes") || "");
          fotoId = String(formData.get("foto_id") || crypto.randomUUID());
          fileBuffer = await file.arrayBuffer();
        } else {
          let body: any;
          try {
            body = await request.json();
          } catch {
            return json({ error: "invalid_json" }, 400);
          }

          fileName = typeof body?.fileName === "string" ? body.fileName.trim() : "";
          mimeType = typeof body?.mimeType === "string" ? body.mimeType.trim().toLowerCase() : "";
          amostraId = typeof body?.amostra_id === "string" ? body.amostra_id.trim() : "";
          observacoes = typeof body?.observacoes === "string" ? body.observacoes.trim() : "";
          fotoId = typeof body?.foto_id === "string" && body.foto_id.trim()
            ? body.foto_id.trim()
            : crypto.randomUUID();

          let base64 = typeof body?.fileContent === "string" ? body.fileContent : "";
          base64 = base64.replace(/^data:[^;]+;base64,/i, "").replace(/\s/g, "");

          if (!base64) return json({ error: "missing_file_content" }, 400);

          try {
            const binary = atob(base64);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) {
              bytes[i] = binary.charCodeAt(i);
            }
            fileBuffer = bytes.buffer;
          } catch {
            return json({ error: "invalid_file_content" }, 400);
          }
        }

        if (!fileName || !amostraId) return json({ error: "missing_fields" }, 400);
        if (!["image/jpeg", "image/png"].includes(mimeType)) {
          return json({ error: "unsupported_file_type", allowed: ["image/jpeg", "image/png"] }, 400);
        }
        if (fileBuffer.byteLength === 0) return json({ error: "empty_file" }, 400);
        if (fileBuffer.byteLength > 4 * 1024 * 1024) {
          return json({ error: "file_too_large", max_bytes: 4 * 1024 * 1024 }, 413);
        }
        if (observacoes.length > 2000) return json({ error: "observacoes_too_long" }, 400);

        // A empresa é obtida pela própria amostra, nunca pelo payload do navegador.
        const sampleResult = await client.execute({
          sql: `SELECT id, company_id
                FROM soil_samples
                WHERE id = ?
                LIMIT 1`,
          args: [amostraId]
        });
        const sample = sampleResult.rows[0];
        if (!sample) return json({ error: "sample_not_found" }, 404);

        const companyId = String(sample.company_id);

        const membershipResult = await client.execute({
          sql: `SELECT cm.role
                FROM company_memberships cm
                INNER JOIN companies co ON co.id = cm.company_id
                  AND co.status = 'active'
                WHERE cm.company_id = ?
                  AND cm.user_id = ?
                  AND cm.status = 'active'
                LIMIT 1`,
          args: [companyId, profile.id]
        });
        const membership = membershipResult.rows[0];
        if (!membership) return json({ error: "company_access_denied" }, 403);

        if (!["owner", "admin", "agronomist", "field_operator"].includes(String(membership.role))) {
          return json({ error: "insufficient_permissions" }, 403);
        }

        const safeFileName = fileName.replace(/[\\\/]/g, "_").slice(0, 240);
        const fileUrl = await uploadToDriveViaScript(
          fileBuffer,
          safeFileName,
          mimeType,
          amostraId,
          observacoes,
          fotoId,
          String(profile.email)
        );

        const fileId = fotoId;
        const attachmentId = crypto.randomUUID();
        const tx = await client.transaction("write");

        try {
          await tx.execute({
            sql: `INSERT INTO stored_files
                    (id, company_id, storage_provider, object_key, original_name,
                     mime_type, size_bytes, uploaded_by_user_id)
                  VALUES (?, ?, 'google_drive', ?, ?, ?, ?, ?)`,
            args: [
              fileId,
              companyId,
              fileUrl,
              safeFileName,
              mimeType,
              fileBuffer.byteLength,
              profile.id
            ]
          });

          await tx.execute({
            sql: `INSERT INTO sample_attachments
                    (id, company_id, sample_id, file_id, caption)
                  VALUES (?, ?, ?, ?, ?)`,
            args: [attachmentId, companyId, amostraId, fileId, observacoes || null]
          });

          await tx.commit();
        } catch (error) {
          await tx.rollback();
          throw error;
        }

        return json({
          success: true,
          foto_id: fileId,
          amostra_id: amostraId,
          nome_arquivo: safeFileName,
          arquivo_url: fileUrl,
          url: fileUrl,
          fileId,
          data_upload: new Date().toISOString(),
          observacoes
        }, 201);
      } catch (error) {
        console.error("photo_upload_error:", error);
        return json({
          error: "photo_upload_failed",
          message: error instanceof Error ? error.message : String(error)
        }, 500);
      } finally {
        client.close();
      }
    }

    return json({ error: "not_found" }, 404);
}

function withCors(request: Request, env: Env, response: Response): Response {
  const origin = request.headers.get("Origin");
  const allowedOrigins = parseAllowedOrigins(env.APP_ORIGIN);
  const headers = new Headers(response.headers);
  headers.set("Vary", "Origin");

  if (isAllowedOrigin(origin, allowedOrigins) && origin) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization, Cookie");
    headers.set("Access-Control-Max-Age", "86400");
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      let response: Response;
      try {
        response = await handleRequest(request, env);
      } catch (error) {
        console.error("api_unhandled_error:", error);
        response = json({ error: "internal_server_error" }, 500);
      }
      return withCors(request, env, response);
    }
    return env.ASSETS.fetch(request);
  }
};