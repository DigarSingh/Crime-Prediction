import { attachDatabasePool } from "@neon/functions";
import { parseTriggerDelivery } from "@neon/functions/triggers";
import { createRealtime, rawSql } from "@neon/realtime/server";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { Pool } from "pg";

const ALLOWED_ORIGINS = new Set([
  "https://crime-prediction-india.vercel.app",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  ...(process.env.EXTRA_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter((s) => s.startsWith("https://") || s.startsWith("http://localhost")),
]);

const RAW_DATABASE_URL = process.env.DATABASE_URL ?? "";
const POOL_URL = RAW_DATABASE_URL.includes("sslmode=require")
  ? RAW_DATABASE_URL.replace("sslmode=require", "sslmode=verify-full")
  : RAW_DATABASE_URL;

const pool = new Pool({
  connectionString: POOL_URL || undefined,
  max: 5,
});
attachDatabasePool(pool);

function resolveDbName(connectionString: string): string {
  try {
    const pathname = new URL(connectionString).pathname.replace(/^\/+/, "");
    return pathname || "neondb";
  } catch {
    return "neondb";
  }
}

const DB_NAME = resolveDbName(RAW_DATABASE_URL);
const REALTIME_SECRET = process.env.NEON_REALTIME_SECRET ?? "";
const realtime = REALTIME_SECRET
  ? createRealtime({ secret: REALTIME_SECRET, db: DB_NAME })
  : null;

const AUTH_BASE_URL = (process.env.NEON_AUTH_BASE_URL ?? "").replace(/\/+$/, "");
const AUTH_ORIGIN = AUTH_BASE_URL ? new URL(AUTH_BASE_URL).origin : "";
const AUTH_JWKS_URL =
  process.env.NEON_AUTH_JWKS_URL ||
  (AUTH_BASE_URL ? `${AUTH_BASE_URL}/.well-known/jwks.json` : "");
const jwks = AUTH_JWKS_URL ? createRemoteJWKSet(new URL(AUTH_JWKS_URL)) : null;

const AI_GATEWAY_BASE_URL = (process.env.NEON_AI_GATEWAY_BASE_URL ?? "").replace(/\/+$/, "");
const AI_GATEWAY_TOKEN = process.env.NEON_AI_GATEWAY_TOKEN ?? "";

type PublicIncidentRow = {
  id: number;
  incident_type: string;
  severity: string;
  city: string | null;
  locality: string | null;
  status: string;
  verified: boolean;
  created_at: string;
};

type ReportStatusCount = {
  status: string;
  count: number;
};

const recentReportsLiveQuery = rawSql<PublicIncidentRow>(
  `SELECT id, incident_type, severity, city, locality, status, verified, created_at
   FROM incident_reports
   ORDER BY created_at DESC
   LIMIT 25`
);

const reportStatusCountsLiveQuery = rawSql<ReportStatusCount>(
  `SELECT status, COUNT(*)::int AS count
   FROM incident_reports
   GROUP BY status
   ORDER BY status ASC`
);

function corsHeaders(req: Request): Headers {
  const headers = new Headers({
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  });
  const origin = req.headers.get("Origin");
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    headers.set(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-Neon-Client-Info"
    );
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set("Vary", "Origin");
  }
  return headers;
}

function jsonResponse(
  req: Request,
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  const headers = corsHeaders(req);
  headers.set("Content-Type", "application/json; charset=utf-8");
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function clampLimit(raw: string | null, fallback = 20, max = 50): number {
  const parsed = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

async function verifyNeonUser(
  req: Request
): Promise<{ id: string; email?: string } | null> {
  if (!jwks || !AUTH_ORIGIN) return null;
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: AUTH_ORIGIN,
      audience: AUTH_ORIGIN,
    });
    if (!payload.sub) return null;
    const email = typeof payload.email === "string" ? payload.email : undefined;
    return { id: payload.sub, email };
  } catch {
    return null;
  }
}

async function fetchGatewayModels(): Promise<{
  reachable: boolean;
  http_status: number;
  total_models: number;
  enabled_models: number;
  unavailable_reason: string | null;
  recovery_url: string | null;
  sample_enabled_models: string[];
}> {
  if (!AI_GATEWAY_BASE_URL || !AI_GATEWAY_TOKEN) {
    return {
      reachable: false,
      http_status: 0,
      total_models: 0,
      enabled_models: 0,
      unavailable_reason: "not_configured",
      recovery_url: null,
      sample_enabled_models: [],
    };
  }
  const resp = await fetch(`${AI_GATEWAY_BASE_URL}/v1/models`, {
    headers: { Authorization: `Bearer ${AI_GATEWAY_TOKEN}` },
    signal: AbortSignal.timeout(10_000),
  });
  const text = await resp.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    parsed = {};
  }
  if (!resp.ok) {
    const errObj = (parsed.error as Record<string, unknown> | undefined) ?? parsed;
    return {
      reachable: false,
      http_status: resp.status,
      total_models: 0,
      enabled_models: 0,
      unavailable_reason:
        typeof errObj.unavailable_reason === "string"
          ? errObj.unavailable_reason
          : `http_${resp.status}`,
      recovery_url:
        typeof errObj.recovery_url === "string" ? errObj.recovery_url : null,
      sample_enabled_models: [],
    };
  }
  const items = Array.isArray(parsed.data)
    ? (parsed.data as Array<Record<string, unknown>>)
    : [];
  const enabled = items.filter((m) => m.enabled !== false);
  const firstReason = items.find((m) => typeof m.unavailable_reason === "string");
  const firstRecovery = items.find((m) => typeof m.recovery_url === "string");
  return {
    reachable: true,
    http_status: resp.status,
    total_models: items.length,
    enabled_models: enabled.length,
    unavailable_reason:
      enabled.length === 0 && firstReason
        ? String(firstReason.unavailable_reason)
        : null,
    recovery_url:
      enabled.length === 0 && firstRecovery
        ? String(firstRecovery.recovery_url)
        : null,
    sample_enabled_models: enabled
      .map((m) => (typeof m.id === "string" ? m.id : ""))
      .filter(Boolean)
      .slice(0, 5),
  };
}

export default async function safetyapi(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }

  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  try {
    if (path.startsWith("/neon-auth/")) {
      if (!AUTH_BASE_URL) {
        return jsonResponse(
          req,
          { success: false, error: "Neon Auth is not configured on this branch." },
          503
        );
      }
      const subPath = url.pathname.slice("/neon-auth".length);
      if (
        !subPath.startsWith("/") ||
        subPath.includes("..") ||
        subPath.includes("\\") ||
        subPath.includes("//")
      ) {
        return jsonResponse(req, { success: false, error: "Invalid auth path." }, 400);
      }
      const targetUrl = `${AUTH_BASE_URL}${subPath}${url.search}`;
      const fwdHeaders = new Headers();
      for (const h of [
        "content-type",
        "accept",
        "authorization",
        "cookie",
        "x-neon-client-info",
        "user-agent",
      ]) {
        const val = req.headers.get(h);
        if (val) fwdHeaders.set(h, val);
      }
      const reqOrigin = req.headers.get("Origin");
      if (reqOrigin && ALLOWED_ORIGINS.has(reqOrigin)) {
        fwdHeaders.set("origin", reqOrigin);
      } else {
        fwdHeaders.set("origin", "https://crime-prediction-india.vercel.app");
      }
      const hasBody = !["GET", "HEAD", "OPTIONS"].includes(req.method);
      const upstream = await fetch(targetUrl, {
        method: req.method,
        headers: fwdHeaders,
        body: hasBody ? await req.arrayBuffer() : undefined,
        redirect: "manual",
        signal: AbortSignal.timeout(15_000),
      });
      const respHeaders = corsHeaders(req);
      const ct = upstream.headers.get("content-type");
      if (ct) respHeaders.set("content-type", ct);
      const loc = upstream.headers.get("location");
      if (loc) respHeaders.set("location", loc);
      const setCookies =
        typeof upstream.headers.getSetCookie === "function"
          ? upstream.headers.getSetCookie()
          : [];
      for (const sc of setCookies) {
        const rewritten = sc
          .replace(/;\s*Domain=[^;]*/gi, "")
          .replace(/;\s*SameSite=None/gi, "; SameSite=Lax");
        respHeaders.append("set-cookie", rewritten);
      }
      respHeaders.set("cache-control", "no-store");
      return new Response(upstream.body, {
        status: upstream.status,
        headers: respHeaders,
      });
    }

    if (
      (req.method === "GET" || req.method === "HEAD") &&
      (path === "/" || path === "/health")
    ) {
      const dbRes = await pool.query<{ ok: number; db: string; pg_version: string }>(
        "SELECT 1 AS ok, current_database() AS db, version() AS pg_version"
      );
      const tblRes = await pool.query<{ tablename: string }>(
        "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename"
      );
      const row = dbRes.rows[0];
      if (req.method === "HEAD") {
        const headers = corsHeaders(req);
        headers.set("Content-Type", "application/json; charset=utf-8");
        return new Response(null, { status: 200, headers });
      }
      return jsonResponse(req, {
        service: "crimesafe-neon-safetyapi",
        status: "healthy",
        branch: process.env.NEON_BRANCH ?? null,
        branch_id: process.env.NEON_BRANCH_ID ?? null,
        database: row?.db ?? DB_NAME,
        pg_version: row?.pg_version?.split(" ").slice(0, 2).join(" ") ?? "unknown",
        table_count: tblRes.rows.length,
        tables: tblRes.rows.map((r) => r.tablename),
        services: {
          postgres: Boolean(RAW_DATABASE_URL),
          realtime: Boolean(realtime),
          auth: Boolean(AUTH_BASE_URL && AUTH_JWKS_URL),
          ai_gateway: Boolean(AI_GATEWAY_BASE_URL && AI_GATEWAY_TOKEN),
        },
      });
    }

    if (req.method === "GET" && path === "/stations") {
      const city = (url.searchParams.get("city") ?? "").trim().slice(0, 80);
      const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
      const limit = clampLimit(url.searchParams.get("limit"), 20, 50);
      if (q) {
        const result = await pool.query(
          `SELECT id, name, city, latitude, longitude, address, phone, cug_mobile,
                  officer_in_charge, total_officers, rating, open_now, facilities,
                  ts_rank_cd(
                    to_tsvector('english', coalesce(name, '') || ' ' || coalesce(city, '') || ' ' || coalesce(address, '') || ' ' || coalesce(officer_in_charge, '') || ' ' || coalesce(facilities::text, '')),
                    websearch_to_tsquery('english', $1)
                  ) AS rank
           FROM police_stations
           WHERE ($2 = '' OR city ILIKE $3)
             AND (
               to_tsvector('english', coalesce(name, '') || ' ' || coalesce(city, '') || ' ' || coalesce(address, '') || ' ' || coalesce(officer_in_charge, '') || ' ' || coalesce(facilities::text, ''))
               @@ websearch_to_tsquery('english', $1)
               OR name ILIKE $4
               OR city ILIKE $4
               OR address ILIKE $4
               OR facilities::text ILIKE $4
             )
           ORDER BY rank DESC, city ASC, name ASC
           LIMIT $5`,
          [q, city, `%${city}%`, `%${q}%`, limit]
        );
        return jsonResponse(req, {
          success: true,
          count: result.rows.length,
          stations: result.rows,
        });
      }
      const result = city
        ? await pool.query(
            `SELECT id, name, city, latitude, longitude, address, phone, cug_mobile,
                    officer_in_charge, total_officers, rating, open_now, facilities
             FROM police_stations
             WHERE city ILIKE $1
             ORDER BY city ASC, name ASC
             LIMIT $2`,
            [`%${city}%`, limit]
          )
        : await pool.query(
            `SELECT id, name, city, latitude, longitude, address, phone, cug_mobile,
                    officer_in_charge, total_officers, rating, open_now, facilities
             FROM police_stations
             ORDER BY city ASC, name ASC
             LIMIT $1`,
            [limit]
          );
      return jsonResponse(req, {
        success: true,
        count: result.rows.length,
        stations: result.rows,
      });
    }

    if (req.method === "GET" && path === "/reports") {
      const limit = clampLimit(url.searchParams.get("limit"), 20, 50);
      const statusParam = (url.searchParams.get("status") ?? "").trim().toUpperCase();
      const validStatus = ["PENDING", "VERIFIED", "DISMISSED"].includes(statusParam)
        ? statusParam
        : null;
      const includeCoords = url.searchParams.get("includeCoords") === "1";
      const cols = includeCoords
        ? "id, latitude, longitude, incident_type, description, severity, city, locality, status, verified, created_at"
        : "id, incident_type, severity, city, locality, status, verified, created_at";
      const result = validStatus
        ? await pool.query(
            `SELECT ${cols} FROM incident_reports WHERE status = $1 ORDER BY created_at DESC LIMIT $2`,
            [validStatus, limit]
          )
        : await pool.query(
            `SELECT ${cols} FROM incident_reports ORDER BY created_at DESC LIMIT $1`,
            [limit]
          );
      return jsonResponse(req, {
        success: true,
        count: result.rows.length,
        reports: result.rows,
      });
    }

    if (req.method === "GET" && path === "/watchlist") {
      const user = await verifyNeonUser(req);
      if (!user) {
        return jsonResponse(req, { success: false, error: "Sign in with Neon Auth required." }, 401);
      }
      const result = await pool.query(
        `SELECT id, label, city, state, state_code, district_code, latitude, longitude, created_at
         FROM citizen_watchlist
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 50`,
        [user.id]
      );
      return jsonResponse(req, { success: true, count: result.rows.length, items: result.rows });
    }

    if (req.method === "POST" && path === "/watchlist") {
      const user = await verifyNeonUser(req);
      if (!user) {
        return jsonResponse(req, { success: false, error: "Sign in with Neon Auth required." }, 401);
      }
      let payload: Record<string, unknown> = {};
      try {
        payload = (await req.json()) as Record<string, unknown>;
      } catch {
        return jsonResponse(req, { success: false, error: "Invalid JSON body." }, 400);
      }
      const label = String(payload.label ?? "").trim().slice(0, 140);
      if (!label) {
        return jsonResponse(req, { success: false, error: "Label is required." }, 400);
      }
      const city = payload.city ? String(payload.city).trim().slice(0, 100) : null;
      const state = payload.state ? String(payload.state).trim().slice(0, 100) : null;
      const stateCode = Number.isInteger(payload.state_code) ? Number(payload.state_code) : null;
      const districtCode = Number.isInteger(payload.district_code) ? Number(payload.district_code) : null;
      const lat = typeof payload.latitude === "number" && Number.isFinite(payload.latitude) ? payload.latitude : null;
      const lon = typeof payload.longitude === "number" && Number.isFinite(payload.longitude) ? payload.longitude : null;
      const ins = await pool.query(
        `INSERT INTO citizen_watchlist (user_id, label, city, state, state_code, district_code, latitude, longitude)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, label, city, state, state_code, district_code, latitude, longitude, created_at`,
        [user.id, label, city, state, stateCode, districtCode, lat, lon]
      );
      return jsonResponse(req, { success: true, item: ins.rows[0] }, 201);
    }

    if (req.method === "DELETE" && path.startsWith("/watchlist/")) {
      const user = await verifyNeonUser(req);
      if (!user) {
        return jsonResponse(req, { success: false, error: "Sign in with Neon Auth required." }, 401);
      }
      const itemId = Number.parseInt(path.slice("/watchlist/".length), 10);
      if (!Number.isInteger(itemId) || itemId < 1) {
        return jsonResponse(req, { success: false, error: "Invalid watchlist item id." }, 400);
      }
      const del = await pool.query(
        "DELETE FROM citizen_watchlist WHERE id = $1 AND user_id = $2 RETURNING id",
        [itemId, user.id]
      );
      if (del.rowCount === 0) {
        return jsonResponse(req, { success: false, error: "Watchlist item not found." }, 404);
      }
      return jsonResponse(req, { success: true, deleted_id: itemId });
    }

    if (req.method === "GET" && path === "/digests") {
      const limit = clampLimit(url.searchParams.get("limit"), 10, 24);
      const result = await pool.query(
        `SELECT id, scheduled_at, total_reports, pending_reports, verified_reports,
                active_sos, predictions_count, summary_json, created_at
         FROM safety_digests
         ORDER BY scheduled_at DESC
         LIMIT $1`,
        [limit]
      );
      return jsonResponse(req, { success: true, count: result.rows.length, digests: result.rows });
    }

    if (req.method === "POST" && path === "/cron/weekly-digest") {
      const parsed = await parseTriggerDelivery(req);
      if (!parsed.ok) {
        const status = parsed.error === "invalid_body" ? 400 : 401;
        return jsonResponse(req, { success: false, error: parsed.error }, status);
      }
      if (parsed.invocation.type !== "schedule") {
        return jsonResponse(req, { success: false, error: "Unsupported trigger type." }, 400);
      }
      const invId = parsed.invocation.invocationId;
      const scheduledAt = parsed.invocation.data.scheduledAt || new Date().toISOString();
      const repCounts = await pool.query<{ total: number; pending: number; verified: number }>(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending,
                COUNT(*) FILTER (WHERE status = 'VERIFIED')::int AS verified
         FROM incident_reports`
      );
      const sosRes = await pool.query<{ active: number }>(
        "SELECT COUNT(*)::int AS active FROM sos_alerts WHERE status = 'ACTIVE'"
      );
      const predRes = await pool.query<{ total: number }>(
        "SELECT COUNT(*)::int AS total FROM prediction_history"
      );
      const rc = repCounts.rows[0] ?? { total: 0, pending: 0, verified: 0 };
      const summary = {
        trigger_name: parsed.invocation.trigger.name,
        generated_at: new Date().toISOString(),
        reports_breakdown: rc,
      };
      const ins = await pool.query(
        `INSERT INTO safety_digests (invocation_id, scheduled_at, total_reports, pending_reports, verified_reports, active_sos, predictions_count, summary_json)
         VALUES ($1, $2::timestamptz, $3, $4, $5, $6, $7, $8::json)
         ON CONFLICT (invocation_id) DO NOTHING
         RETURNING id, scheduled_at`,
        [
          invId,
          scheduledAt,
          rc.total,
          rc.pending,
          rc.verified,
          sosRes.rows[0]?.active ?? 0,
          predRes.rows[0]?.total ?? 0,
          JSON.stringify(summary),
        ]
      );
      return jsonResponse(req, {
        success: true,
        duplicate: ins.rowCount === 0,
        digest_id: ins.rows[0]?.id ?? null,
        summary,
      });
    }

    if (
      (req.method === "GET" || req.method === "POST") &&
      path === "/reports/live"
    ) {
      if (!realtime) {
        return jsonResponse(
          req,
          { success: false, error: "Neon Realtime sealing secret is not configured." },
          503
        );
      }
      const sealed = await realtime.seal({ query: recentReportsLiveQuery });
      return jsonResponse(req, sealed, 200, { "Cache-Control": "no-store" });
    }

    if (
      (req.method === "GET" || req.method === "POST") &&
      path === "/stats/live"
    ) {
      if (!realtime) {
        return jsonResponse(
          req,
          { success: false, error: "Neon Realtime sealing secret is not configured." },
          503
        );
      }
      const sealed = await realtime.seal({ query: reportStatusCountsLiveQuery });
      return jsonResponse(req, sealed, 200, { "Cache-Control": "no-store" });
    }

    if (req.method === "GET" && path === "/auth/me") {
      const user = await verifyNeonUser(req);
      if (!user) {
        return jsonResponse(
          req,
          { authenticated: false, error: "Valid Neon Auth Bearer token required." },
          401
        );
      }
      return jsonResponse(req, {
        authenticated: true,
        user_id: user.id,
        email: user.email ?? null,
      });
    }

    if (req.method === "GET" && path === "/ai/status") {
      const status = await fetchGatewayModels();
      return jsonResponse(req, { success: true, ...status });
    }

    if (req.method === "POST" && path === "/ai/brief") {
      const user = await verifyNeonUser(req);
      if (!user) {
        return jsonResponse(
          req,
          { success: false, error: "Sign in with Neon Auth to request an AI safety brief." },
          401
        );
      }
      let payload: Record<string, unknown> = {};
      try {
        payload = (await req.json()) as Record<string, unknown>;
      } catch {
        return jsonResponse(req, { success: false, error: "Invalid JSON body." }, 400);
      }
      const city = String(payload.city ?? "India").trim().slice(0, 80) || "India";
      const focus =
        String(payload.focus ?? "general situational safety").trim().slice(0, 140) ||
        "general situational safety";
      const lang = payload.lang === "hi" ? "hi" : "en";
      const riskTier = payload.riskTier ? String(payload.riskTier).trim().slice(0, 20) : null;
      const forecastTotal =
        typeof payload.forecastTotal === "number" && Number.isFinite(payload.forecastTotal)
          ? Math.round(payload.forecastTotal)
          : null;
      const low90 =
        typeof payload.low90 === "number" && Number.isFinite(payload.low90)
          ? Math.round(payload.low90)
          : null;
      const high90 =
        typeof payload.high90 === "number" && Number.isFinite(payload.high90)
          ? Math.round(payload.high90)
          : null;

      const gwStatus = await fetchGatewayModels();
      if (!gwStatus.reachable || gwStatus.enabled_models === 0) {
        return jsonResponse(
          req,
          {
            success: false,
            error:
              gwStatus.unavailable_reason === "paid_plan_required"
                ? "Neon AI Gateway requires a payment card and prepaid AI credits on this organization."
                : "Neon AI Gateway has no enabled models on this branch.",
            unavailable_reason: gwStatus.unavailable_reason,
            recovery_url: gwStatus.recovery_url,
          },
          403
        );
      }

      const contextNote =
        riskTier && forecastTotal != null
          ? `Model context (do not alter numbers): Risk tier=${riskTier}, 2023 forecast=${forecastTotal}${
              low90 != null && high90 != null ? ` (90% PI ${low90}-${high90})` : ""
            }.`
          : "";
      const modelId = gwStatus.sample_enabled_models[0];
      const chatRes = await fetch(`${AI_GATEWAY_BASE_URL}/v1/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${AI_GATEWAY_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: modelId,
          max_tokens: 280,
          messages: [
            {
              role: "system",
              content: `You are a concise public safety assistant for India. Reply in ${
                lang === "hi" ? "Hindi (Devanagari)" : "English"
              }. Never stereotype neighborhoods or accuse groups. Provide practical, neutral situational preparedness tips grounded only in supplied model figures, and remind callers that 112 is India's emergency number.`,
            },
            {
              role: "user",
              content: `Give 4 brief practical safety reminders for ${city} focused on: ${focus}. ${contextNote}`.trim(),
            },
          ],
        }),
        signal: AbortSignal.timeout(20_000),
      });

      const chatBody = (await chatRes.json().catch(() => ({}))) as Record<string, unknown>;
      if (!chatRes.ok) {
        const errObj = (chatBody.error as Record<string, unknown> | undefined) ?? chatBody;
        return jsonResponse(
          req,
          {
            success: false,
            error: "AI Gateway request rejected.",
            unavailable_reason:
              typeof errObj.unavailable_reason === "string"
                ? errObj.unavailable_reason
                : `http_${chatRes.status}`,
            recovery_url:
              typeof errObj.recovery_url === "string" ? errObj.recovery_url : null,
          },
          chatRes.status
        );
      }
      const choices = Array.isArray(chatBody.choices) ? chatBody.choices : [];
      const first = (choices[0] as Record<string, unknown> | undefined) ?? {};
      const message = (first.message as Record<string, unknown> | undefined) ?? {};
      return jsonResponse(req, {
        success: true,
        model: modelId,
        city,
        brief: typeof message.content === "string" ? message.content : "",
      });
    }

    if (req.method === "POST" && path === "/ai/triage") {
      const user = await verifyNeonUser(req);
      if (!user) {
        return jsonResponse(
          req,
          { success: false, error: "Sign in with Neon Auth to request AI report triage." },
          401
        );
      }
      let payload: Record<string, unknown> = {};
      try {
        payload = (await req.json()) as Record<string, unknown>;
      } catch {
        return jsonResponse(req, { success: false, error: "Invalid JSON body." }, 400);
      }
      const description = String(payload.description ?? "").trim().slice(0, 1000);
      if (!description) {
        return jsonResponse(req, { success: false, error: "description is required." }, 400);
      }
      const gwStatus = await fetchGatewayModels();
      if (!gwStatus.reachable || gwStatus.enabled_models === 0) {
        return jsonResponse(
          req,
          {
            success: false,
            error: "Neon AI Gateway requires prepaid AI credits on this organization.",
            unavailable_reason: gwStatus.unavailable_reason,
            recovery_url: gwStatus.recovery_url,
          },
          403
        );
      }
      const modelId = gwStatus.sample_enabled_models[0];
      const chatRes = await fetch(`${AI_GATEWAY_BASE_URL}/v1/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${AI_GATEWAY_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: modelId,
          max_tokens: 160,
          messages: [
            {
              role: "system",
              content:
                "Classify this civic incident description as compact JSON only: {\"suggested_type\": one of Theft|Burglary|Assault|Robbery|Harassment|Vandalism|Suspicious Activity|Cybercrime / Fraud|Road Hazard|Other, \"suggested_severity\": one of LOW|MEDIUM|HIGH|CRITICAL, \"summary\": max 18 words}.",
            },
            { role: "user", content: description },
          ],
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const chatBody = (await chatRes.json().catch(() => ({}))) as Record<string, unknown>;
      if (!chatRes.ok) {
        return jsonResponse(req, { success: false, error: "AI triage failed." }, chatRes.status);
      }
      const choices = Array.isArray(chatBody.choices) ? chatBody.choices : [];
      const first = (choices[0] as Record<string, unknown> | undefined) ?? {};
      const message = (first.message as Record<string, unknown> | undefined) ?? {};
      return jsonResponse(req, {
        success: true,
        model: modelId,
        raw: typeof message.content === "string" ? message.content : "",
      });
    }

    return jsonResponse(req, { success: false, error: `Route not found: ${path}` }, 404);
  } catch (err) {
    const code = (err as { code?: string })?.code ?? "internal_error";
    console.error("safetyapi error:", code);
    return jsonResponse(req, { success: false, error: "Internal server error." }, 500);
  }
}
