import { attachDatabasePool } from "@neon/functions";
import { createRealtime, rawSql } from "@neon/realtime/server";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { Pool } from "pg";

const ALLOWED_ORIGINS = new Set([
  "https://crime-prediction-india.vercel.app",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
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
      const limit = clampLimit(url.searchParams.get("limit"), 20, 50);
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
      const result = await pool.query<PublicIncidentRow>(
        `SELECT id, incident_type, severity, city, locality, status, verified, created_at
         FROM incident_reports
         ORDER BY created_at DESC
         LIMIT $1`,
        [limit]
      );
      return jsonResponse(req, {
        success: true,
        count: result.rows.length,
        reports: result.rows,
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

      const modelId = gwStatus.sample_enabled_models[0];
      const chatRes = await fetch(`${AI_GATEWAY_BASE_URL}/v1/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${AI_GATEWAY_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: modelId,
          max_tokens: 260,
          messages: [
            {
              role: "system",
              content:
                "You are a concise public safety assistant for India. Never stereotype neighborhoods or accuse groups. Provide practical, neutral situational preparedness tips and remind callers that 112 is India's emergency number.",
            },
            {
              role: "user",
              content: `Give 4 brief practical safety reminders for ${city} focused on: ${focus}.`,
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

    return jsonResponse(req, { success: false, error: `Route not found: ${path}` }, 404);
  } catch (err) {
    const code = (err as { code?: string })?.code ?? "internal_error";
    console.error("safetyapi error:", code);
    return jsonResponse(req, { success: false, error: "Internal server error." }, 500);
  }
}
