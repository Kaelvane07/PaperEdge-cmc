import { isAbsolute, resolve } from "node:path";
import { existsSync } from "node:fs";
import { DEFAULT_BLOCKED, parseCountries } from "./geo.mjs";

const positiveNumber = (value, fallback) => {
  const n = Number(value);
  return value !== undefined && value !== "" && Number.isFinite(n) && n > 0 ? n : fallback;
};
const positiveInt = (value, fallback) =>
  /^\d{1,6}$/.test(value ?? "") && Number(value) > 0 ? Number(value) : fallback;

export const LEGAL_VERSION = "2026-11-27-1";

const SOURCES = ["cmc", "logos"];

export function loadConfig(root, { isPublic = false } = {}) {
  const envFile = resolve(root, ".env");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const env = process.env;
  const db = env.PAPEREDGE_DB ?? "data/paperedge.db";
  const licensed = (env.LICENSED_SOURCES ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => SOURCES.includes(s));
  return {
    isPublic,
    file: isAbsolute(db) ? db : resolve(root, db),
    key: env.CMC_API_KEY,
    aiKey: env.ANTHROPIC_API_KEY,
    aiModel: env.ANTHROPIC_MODEL,

    openaiKey: env.OPENAI_API_KEY,
    openaiModel: env.OPENAI_MODEL,
    telegramToken: env.TELEGRAM_BOT_TOKEN,

    resendKey: env.RESEND_API_KEY,
    mailFrom: env.MAIL_FROM,
    telegramApi: env.TELEGRAM_API_BASE,
    supabaseUrl: env.SUPABASE_URL?.replace(/\/+$/, ""),
    supabaseKey: env.SUPABASE_PUBLISHABLE_KEY,

    passwordSignup: env.PASSWORD_SIGNUP === "true" ? true : undefined,

    aiCredit: positiveNumber(env.AI_MONTHLY_CREDIT_USD, 1),
    aiGlobalUsd: positiveNumber(env.AI_DAILY_GLOBAL_USD, 20),

    blockedCountries:
      env.BLOCKED_COUNTRIES !== undefined ? parseCountries(env.BLOCKED_COUNTRIES) : new Set(DEFAULT_BLOCKED),
    thesisCountries: env.THESIS_COUNTRIES ? parseCountries(env.THESIS_COUNTRIES) : null,

    archive: {
      coins: positiveInt(env.ARCHIVE_COINS, 10),
      hourlyDays: positiveInt(env.ARCHIVE_HOURLY_DAYS, 730),
    },
    shareLimits: {
      ...(env.SHARE_DAILY_LIMIT && { perDay: positiveInt(env.SHARE_DAILY_LIMIT, 20) }),
    },
    postLimits: {
      ...(env.THESIS_DAILY_LIMIT && { thesesPerDay: positiveInt(env.THESIS_DAILY_LIMIT, 5) }),
      ...(env.POST_DAILY_LIMIT && { postsPerDay: positiveInt(env.POST_DAILY_LIMIT, 20) }),
      ...(env.OPEN_CALL_LIMIT && { openCalls: positiveInt(env.OPEN_CALL_LIMIT, 10) }),
      ...(env.REPLY_DAILY_LIMIT && { repliesPerDay: positiveInt(env.REPLY_DAILY_LIMIT, 100) }),
    },

    sources: new Set(isPublic ? licensed : ["cmc"]),

    social: env.SOCIAL_ENABLED === "true",
    stream: env.CMC_STREAM !== "off",
    demo: env.DEMO_MODE === "true",
    origin: env.PUBLIC_ORIGIN?.replace(/\/$/, ""),
    trustProxy: env.TRUST_PROXY === "true",
    operator: {
      name: env.LEGAL_NAME ?? "",
      email: env.LEGAL_EMAIL ?? "",
      address: env.LEGAL_ADDRESS ?? "",
      country: env.LEGAL_COUNTRY ?? "",

      euRep: env.LEGAL_EU_REPRESENTATIVE ?? "",
      ukRep: env.LEGAL_UK_REPRESENTATIVE ?? "",

      copyrightAgent: env.LEGAL_COPYRIGHT_AGENT ?? "",
    },
  };
}

export function launchBlockers(c) {
  const out = [];
  if (!/^https:\/\/[^/]+$/.test(c.origin ?? "")) out.push("PUBLIC_ORIGIN must be your https:// address");
  for (const k of ["name", "email", "address", "country"])
    if (!c.operator[k]) out.push(`LEGAL_${k.toUpperCase()} is missing (shown in Terms and Privacy)`);
  if (!c.key) out.push("CMC_API_KEY is missing");
  if (!(c.supabaseUrl && c.supabaseKey) && !c.passwordSignup && !c.demo)
    out.push("SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are missing: new accounts sign up with Google");
  if (!c.sources.has("cmc")) out.push('LICENSED_SOURCES must include "cmc": confirm commercial display rights first');
  return out;
}
