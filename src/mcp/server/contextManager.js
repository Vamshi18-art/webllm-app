/**
 * Builds the active MCP context from Supabase auth or fallback data.
 */

import * as supabaseSync from "../../lib/supabaseSync.js";

let _override = null;
let _cache = null;
let _cacheAt = 0;
const CACHE_TTL_MS = 15_000;

function resolveClient() {
  return (
    supabaseSync.getSupabaseClient?.() ||
    supabaseSync.supabase ||
    supabaseSync.client ||
    null
  );
}

function normalizeRole(role) {
  const value = String(role || "").toLowerCase().trim();
  if (["teacher", "principal", "admin"].includes(value)) return value === "principal" ? "admin" : value;
  return "student";
}

function extractRole(user) {
  if (!user) return "student";
  const metaRole = user?.user_metadata?.role ?? user?.app_metadata?.role;
  return normalizeRole(metaRole);
}

function pickUserName(user) {
  return (
    user?.user_metadata?.name ||
    user?.user_metadata?.full_name ||
    user?.email?.split("@")[0] ||
    "User"
  );
}

export function createAnonymousContext(overrides = {}) {
  return {
    userId: "anonymous",
    role: "student",
    name: "Guest",
    email: null,
    isAuthenticated: false,
    user: null,
    session: null,
    source: "anonymous",
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

async function resolveSupabaseUser() {
  const existing = supabaseSync.getCurrentUser?.();
  if (existing && typeof existing.then === "function") {
    try {
      return await existing;
    } catch {
      // ignore
    }
  } else if (existing) {
    return existing;
  }

  const client = resolveClient();
  if (!client?.auth?.getUser) return null;

  try {
    const { data } = await client.auth.getUser();
    return data?.user || null;
  } catch {
    return null;
  }
}

export async function buildContext(overrides = {}) {
  if (_override) {
    return { ..._override, ...overrides };
  }

  const user = await resolveSupabaseUser();
  if (!user) {
    return createAnonymousContext(overrides);
  }

  return {
    userId: user.id,
    role: extractRole(user),
    name: pickUserName(user),
    email: user.email || null,
    isAuthenticated: true,
    user,
    session: null,
    source: "supabase",
    createdAt: new Date().toISOString(),
    permissions: {
      canCreateAssignments: ["teacher", "admin"].includes(extractRole(user)),
      canEvaluateAssignments: ["teacher", "admin"].includes(extractRole(user)),
      canViewAssignments: true,
    },
    ...overrides,
  };
}

export async function getContext(forceRefresh = false, overrides = {}) {
  const now = Date.now();
  if (!forceRefresh && _cache && now - _cacheAt < CACHE_TTL_MS) {
    return { ..._cache, ...overrides };
  }

  const ctx = await buildContext(overrides);
  _cache = ctx;
  _cacheAt = now;
  return ctx;
}

export function setContextOverride(context) {
  _override = context ? { ...context } : null;
  _cache = null;
  _cacheAt = 0;
}

export function clearContextCache() {
  _cache = null;
  _cacheAt = 0;
}

export function enrichContext(base, extra = {}) {
  return { ...(base || {}), ...(extra || {}) };
}

const ROLE_ORDER = { student: 1, teacher: 2, admin: 3 };

export function hasRole(context, role) {
  return normalizeRole(context?.role) === normalizeRole(role);
}

export function hasMinimumRole(context, role) {
  const current = ROLE_ORDER[normalizeRole(context?.role)] || 0;
  const target = ROLE_ORDER[normalizeRole(role)] || 0;
  return current >= target;
}
