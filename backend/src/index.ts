import { createClient } from "@libsql/client/web";
import { createAuth, type AuthEnv } from "./auth";

interface Env extends AuthEnv {
  APP_ENV?: string;
  APP_ORIGIN: string;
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
  if (!raw) return [];
  return raw
    .split(",")
    .map(o => o.trim())
    .filter(o => o.length > 0);
}

function isAllowedOrigin(origin: string | null, allowed: string[]): boolean {
  if (!origin) return false;
  return allowed.includes(origin);
}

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

    // Custom cookie-authenticated POST routes call auth.api directly, so enforce
    // the configured browser origin here rather than relying on auth.handler.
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

    // ----- Onboarding: cadastro completo (usuário + perfil + empresa) -----

    if (request.method === "POST" && url.pathname === "/api/onboarding") {
      const { auth, client } = createAuth(env);
      try {
        let body: unknown;
        try { body = await request.json(); }
        catch { return json({ error: "invalid_json" }, 400); }

        const input = body as {
          empresa?: {
            nome?: unknown;
            cnpj?: unknown;
            email?: unknown;
            telefone?: unknown;
            cidade?: unknown;
            estado?: unknown;
          };
          responsavel?: {
            nome?: unknown;
            email?: unknown;
            senha?: unknown;
          };
        } | null;

        const empresaNome = typeof input?.empresa?.nome === "string" ? input.empresa.nome.trim() : "";
        const responsavelNome = typeof input?.responsavel?.nome === "string" ? input.responsavel.nome.trim() : "";
        const responsavelEmail = typeof input?.responsavel?.email === "string" ? input.responsavel.email.trim().toLowerCase() : "";
        const responsavelSenha = typeof input?.responsavel?.senha === "string" ? input.responsavel.senha : "";

        if (empresaNome.length < 2 || empresaNome.length > 120) {
          return json({ error: "invalid_company_name", message: "Nome da empresa deve ter entre 2 e 120 caracteres." }, 400);
        }
        if (responsavelNome.length < 2) {
          return json({ error: "invalid_responsavel_name" }, 400);
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(responsavelEmail)) {
          return json({ error: "invalid_email" }, 400);
        }
        if (responsavelSenha.length < 8) {
          return json({ error: "invalid_password", message: "Senha deve ter pelo menos 8 caracteres." }, 400);
        }

        // 1. Criar usuário no Better Auth
        let signUpResult;
        try {
          signUpResult = await auth.api.signUpEmail({
            body: {
              email: responsavelEmail,
              password: responsavelSenha,
              name: responsavelNome
            }
          });
        } catch (e: any) {
          const msg = String(e?.message || "");
          if (msg.includes("already") || msg.includes("exists")) {
            return json({ error: "email_already_registered" }, 409);
          }
          console.error("onboarding_signup_error:", e);
          return json({ error: "signup_failed", message: msg }, 500);
        }

        if (!signUpResult?.user?.id) {
          return json({ error: "signup_failed" }, 500);
        }

        const authUserId = signUpResult.user.id;

        // 2. Criar perfil de negócio
        const profileId = crypto.randomUUID();
        await client.execute({
          sql: `INSERT INTO users (id, auth_user_id, full_name, email, status)
                VALUES (?, ?, ?, ?, 'active')`,
          args: [profileId, authUserId, responsavelNome, responsavelEmail]
        });

        // 3. Criar empresa + membership em transação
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
            sql: `INSERT INTO companies (id, name, cnpj, email, phone, city, state_code)
                  VALUES (?, ?, ?, ?, ?, ?, ?)`,
            args: [companyId, empresaNome, cnpj, emailEmpresa, telefone, cidade, estado]
          });
          await tx.execute({
            sql: `INSERT INTO company_memberships (id, company_id, user_id, role, status)
                  VALUES (?, ?, ?, 'owner', 'active')`,
            args: [membershipId, companyId, profileId]
          });
          await tx.commit();
        } catch (error) {
          await tx.rollback();
          console.error("onboarding_company_error:", error);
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
        if (!session?.user?.id) {
          return json({ error: "unauthorized" }, 401);
        }

        const db = authClient;

        const profile = await getUserProfile(db, session.user.id);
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
      } catch (error) {
        console.error("company_operation_error:", error);
        return json({ error: "company_operation_failed" }, 500);
      } finally {
        authClient.close();
      }
    }

    const propertiesMatch = url.pathname.match(/^\/api\/companies\/([^/]+)\/properties$/);
    if (propertiesMatch && (request.method === "GET" || request.method === "POST")) {
      const companyId = propertiesMatch[1];
      const { auth, client } = createAuth(env);
      try {
        const session = await auth.api.getSession({ headers: request.headers });
        if (!session?.user?.id) {
          return json({ error: "unauthorized" }, 401);
        }

        const profile = await getUserProfile(client, session.user.id);
        if (!profile) {
          return json({ error: "user_profile_not_found" }, 403);
        }

        const membershipResult = await client.execute({
          sql: `SELECT cm.role FROM company_memberships cm
                INNER JOIN companies co ON co.id = cm.company_id AND co.status = 'active'
                WHERE cm.company_id = ? AND cm.user_id = ? AND cm.status = 'active' LIMIT 1`,
          args: [companyId, profile.id]
        });
        const membership = membershipResult.rows[0];
        if (!membership) {
          return json({ error: "company_access_denied" }, 403);
        }

        if (request.method === "GET") {
          const result = await client.execute({
            sql: `SELECT id, name, registration_code, description, municipality,
                         state_code, country_code, total_area_ha, centroid_lat,
                         centroid_lon, status, created_at
                  FROM properties
                  WHERE company_id = ? AND status != 'archived'
                  ORDER BY name COLLATE NOCASE`,
            args: [companyId]
          });
          return json({ properties: result.rows });
        }

        const role = String(membership.role);
        if (!["owner", "admin", "agronomist"].includes(role)) {
          return json({ error: "insufficient_permissions" }, 403);
        }

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return json({ error: "invalid_json" }, 400);
        }

        const input = body as {
          name?: unknown;
          registration_code?: unknown;
          description?: unknown;
          municipality?: unknown;
          state_code?: unknown;
          total_area_ha?: unknown;
          centroid_lat?: unknown;
          centroid_lon?: unknown;
        } | null;

        const name = normalizeCompanyName(input?.name);
        if (!name) {
          return json({ error: "invalid_property_name", message: "Property name must contain 2 to 120 characters." }, 400);
        }

        const area = input?.total_area_ha;
        if (area !== undefined && area !== null &&
            (typeof area !== "number" || !Number.isFinite(area) || area < 0)) {
          return json({ error: "invalid_total_area_ha" }, 400);
        }

        const lat = input?.centroid_lat;
        const lon = input?.centroid_lon;
        if ((lat !== undefined && lat !== null &&
              (typeof lat !== "number" || lat < -90 || lat > 90)) ||
            (lon !== undefined && lon !== null &&
              (typeof lon !== "number" || lon < -180 || lon > 180))) {
          return json({ error: "invalid_coordinates" }, 400);
        }

        const propertyId = crypto.randomUUID();
        await client.execute({
          sql: `INSERT INTO properties
                (id, company_id, name, registration_code, description,
                 municipality, state_code, total_area_ha, centroid_lat, centroid_lon)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            propertyId,
            companyId,
            name,
            typeof input?.registration_code === "string" ? input.registration_code.trim().slice(0, 80) : null,
            typeof input?.description === "string" ? input.description.trim().slice(0, 2000) : null,
            typeof input?.municipality === "string" ? input.municipality.trim().slice(0, 120) : null,
            typeof input?.state_code === "string" ? input.state_code.trim().slice(0, 2).toUpperCase() : null,
            area ?? null,
            lat ?? null,
            lon ?? null
          ]
        });

        return json({
          property: {
            id: propertyId,
            company_id: companyId,
            name,
            total_area_ha: area ?? null,
            centroid_lat: lat ?? null,
            centroid_lon: lon ?? null
          }
        }, 201);
      } catch (error) {
        console.error("property_operation_error:", error);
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
          sql: `SELECT cm.role FROM company_memberships cm
                INNER JOIN companies co ON co.id = cm.company_id AND co.status = 'active'
                WHERE cm.company_id = ? AND cm.user_id = ? AND cm.status = 'active' LIMIT 1`,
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
            sql: `SELECT id, name, code, area_ha, notes, status, created_at
                  FROM fields WHERE company_id = ? AND property_id = ? AND status != 'archived'
                  ORDER BY name COLLATE NOCASE`,
            args: [companyId, propertyId]
          });
          return json({ fields: result.rows });
        }

        if (!["owner", "admin", "agronomist"].includes(String(membership.role))) {
          return json({ error: "insufficient_permissions" }, 403);
        }

        let body: unknown;
        try { body = await request.json(); }
        catch { return json({ error: "invalid_json" }, 400); }

        const input = body as { name?: unknown; code?: unknown; area_ha?: unknown; notes?: unknown } | null;
        const name = normalizeCompanyName(input?.name);
        if (!name) return json({ error: "invalid_field_name" }, 400);
        const area = input?.area_ha;
        if (area !== undefined && area !== null &&
            (typeof area !== "number" || !Number.isFinite(area) || area < 0)) {
          return json({ error: "invalid_area_ha" }, 400);
        }

        const fieldId = crypto.randomUUID();
        await client.execute({
          sql: `INSERT INTO fields (id, company_id, property_id, name, code, area_ha, notes)
                VALUES (?, ?, ?, ?, ?, ?, ?)`,
          args: [
            fieldId, companyId, propertyId, name,
            typeof input?.code === "string" ? input.code.trim().slice(0, 60) : null,
            area ?? null,
            typeof input?.notes === "string" ? input.notes.trim().slice(0, 2000) : null
          ]
        });
        return json({ field: { id: fieldId, company_id: companyId, property_id: propertyId, name, area_ha: area ?? null } }, 201);
      } catch (error) {
        console.error("field_operation_error:", error);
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
          sql: `SELECT cm.role FROM company_memberships cm
                INNER JOIN companies co ON co.id = cm.company_id AND co.status = 'active'
                WHERE cm.company_id = ? AND cm.user_id = ? AND cm.status = 'active' LIMIT 1`,
          args: [companyId, profile.id]
        });
        const membership = membershipResult.rows[0];
        if (!membership) return json({ error: "company_access_denied" }, 403);

        if (request.method === "GET") {
          const result = await client.execute({
            sql: `SELECT id, property_id, field_id, name, campaign_type, planned_date,
                         started_at, completed_at, status, notes, created_at
                  FROM sampling_campaigns WHERE company_id = ?
                  ORDER BY planned_date DESC, created_at DESC`,
            args: [companyId]
          });
          return json({ campaigns: result.rows });
        }

        if (!["owner", "admin", "agronomist"].includes(String(membership.role))) {
          return json({ error: "insufficient_permissions" }, 403);
        }

        let body: unknown;
        try { body = await request.json(); }
        catch { return json({ error: "invalid_json" }, 400); }

        const input = body as {
          property_id?: unknown; field_id?: unknown; name?: unknown;
          campaign_type?: unknown; planned_date?: unknown; notes?: unknown;
        } | null;
        const name = normalizeCompanyName(input?.name);
        const propertyId = typeof input?.property_id === "string" ? input.property_id : "";
        if (!name || !propertyId) return json({ error: "invalid_campaign_data" }, 400);

        const property = await client.execute({
          sql: "SELECT id FROM properties WHERE id = ? AND company_id = ? AND status = 'active' LIMIT 1",
          args: [propertyId, companyId]
        });
        if (!property.rows.length) return json({ error: "property_not_found" }, 404);

        const fieldId = typeof input?.field_id === "string" && input.field_id.trim() ? input.field_id.trim() : null;
        if (fieldId) {
          const field = await client.execute({
            sql: "SELECT id FROM fields WHERE id = ? AND company_id = ? AND property_id = ? AND status = 'active' LIMIT 1",
            args: [fieldId, companyId, propertyId]
          });
          if (!field.rows.length) return json({ error: "field_not_found" }, 404);
        }

        const plannedDate = typeof input?.planned_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.planned_date)
          ? input.planned_date : null;
        const campaignType = typeof input?.campaign_type === "string" ? input.campaign_type.trim().slice(0, 60) : "soil_sampling";
        const campaignId = crypto.randomUUID();
        await client.execute({
          sql: `INSERT INTO sampling_campaigns
                (id, company_id, property_id, field_id, name, campaign_type, planned_date, notes)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [campaignId, companyId, propertyId, fieldId, name, campaignType || "soil_sampling", plannedDate,
            typeof input?.notes === "string" ? input.notes.trim().slice(0, 2000) : null]
        });
        return json({
          campaign: { id: campaignId, company_id: companyId, property_id: propertyId, field_id: fieldId, name, campaign_type: campaignType || "soil_sampling", planned_date: plannedDate, status: "planned" }
        }, 201);
      } catch (error) {
        console.error("campaign_operation_error:", error);
        return json({ error: "campaign_operation_failed" }, 500);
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
          sql: `SELECT cm.role FROM company_memberships cm
                INNER JOIN companies co ON co.id = cm.company_id AND co.status = 'active'
                WHERE cm.company_id = ? AND cm.user_id = ? AND cm.status = 'active' LIMIT 1`,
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
            sql: `SELECT id, point_code, field_id, latitude, longitude, altitude_m,
                         accuracy_m, collection_status, notes, created_at
                  FROM sampling_points WHERE company_id = ? AND campaign_id = ?
                  ORDER BY point_code COLLATE NOCASE`,
            args: [companyId, campaignId]
          });
          return json({ points: result.rows });
        }

        if (!["owner", "admin", "agronomist", "field_operator"].includes(String(membership.role))) {
          return json({ error: "insufficient_permissions" }, 403);
        }

        let body: unknown;
        try { body = await request.json(); }
        catch { return json({ error: "invalid_json" }, 400); }

        const input = body as {
          point_code?: unknown; latitude?: unknown; longitude?: unknown;
          field_id?: unknown; altitude_m?: unknown; accuracy_m?: unknown; notes?: unknown;
        } | null;

        const pointCode = typeof input?.point_code === "string" ? input.point_code.trim().slice(0, 60) : "";
        const lat = input?.latitude;
        const lon = input?.longitude;
        if (!pointCode || typeof lat !== "number" || !Number.isFinite(lat) || lat < -90 || lat > 90 ||
            typeof lon !== "number" || !Number.isFinite(lon) || lon < -180 || lon > 180) {
          return json({ error: "invalid_point_data" }, 400);
        }

        const fieldId = typeof input?.field_id === "string" && input.field_id.trim() ? input.field_id.trim() : null;
        if (fieldId) {
          const field = await client.execute({
            sql: `SELECT f.id FROM fields f
                  INNER JOIN sampling_campaigns c ON c.company_id = f.company_id AND c.property_id = f.property_id
                  WHERE f.id = ? AND f.company_id = ? AND c.id = ? AND f.status = 'active' LIMIT 1`,
            args: [fieldId, companyId, campaignId]
          });
          if (!field.rows.length) return json({ error: "field_not_found_for_campaign" }, 400);
        }

        const altitude = input?.altitude_m;
        const accuracy = input?.accuracy_m;
        if (altitude !== undefined && altitude !== null && (typeof altitude !== "number" || !Number.isFinite(altitude))) {
          return json({ error: "invalid_altitude" }, 400);
        }
        if (accuracy !== undefined && accuracy !== null && (typeof accuracy !== "number" || !Number.isFinite(accuracy) || accuracy < 0)) {
          return json({ error: "invalid_accuracy" }, 400);
        }

        const pointId = crypto.randomUUID();
        try {
          await client.execute({
            sql: `INSERT INTO sampling_points
                  (id, company_id, campaign_id, field_id, point_code, latitude, longitude, altitude_m, accuracy_m, notes)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [pointId, companyId, campaignId, fieldId, pointCode, lat, lon, altitude ?? null, accuracy ?? null,
              typeof input?.notes === "string" ? input.notes.trim().slice(0, 2000) : null]
          });
        } catch (error) {
          console.error("sampling_point_insert_error:", error);
          return json({ error: "point_code_already_exists_or_invalid" }, 409);
        }

        return json({
          point: { id: pointId, company_id: companyId, campaign_id: campaignId, field_id: fieldId, point_code: pointCode, latitude: lat, longitude: lon, altitude_m: altitude ?? null, accuracy_m: accuracy ?? null, collection_status: "pending" }
        }, 201);
      } catch (error) {
        console.error("sampling_point_operation_error:", error);
        return json({ error: "sampling_point_operation_failed" }, 500);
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
    const response = await handleRequest(request, env);
    return withCors(request, env, response);
  }
};