const path = require("node:path");
const fs = require("node:fs");

const root = path.resolve(__dirname, "..");

function envBool(name, fallback = false) {
  const value = process.env[name];
  if (value === undefined || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
}

const port = Number(process.env.PORT || 3000);
const publicOrigin =
  process.env.PUBLIC_ORIGIN ||
  process.env.RENDER_EXTERNAL_URL ||
  `http://localhost:${port}`;

const dataDir = path.resolve(process.env.DATA_DIR || path.join(root, "data"));
const uploadDir = path.join(dataDir, "uploads");
const libraryDir = path.join(dataDir, "library");

for (const dir of [dataDir, uploadDir, libraryDir]) {
  fs.mkdirSync(dir, { recursive: true });
}

module.exports = {
  root,
  env: process.env.NODE_ENV || "development",
  isProduction: process.env.NODE_ENV === "production",
  host: process.env.HOST || "0.0.0.0",
  port,
  publicOrigin,
  trustProxy: envBool("TRUST_PROXY", false),
  cookieSecure: envBool(
    "COOKIE_SECURE",
    publicOrigin.startsWith("https://"),
  ),
  sessionDays: Number(process.env.SESSION_DAYS || 30),
  dataDir,
  uploadDir,
  libraryDir,
  databasePath: path.join(dataDir, "netlingu.db"),
  seed: envBool("SEED_PUBLIC_CONTENT", true),
  // No SQLite file or external database: content is seeded into process memory
  // on boot and every visitor's progress lives in their own browser.
  memoryDatabase: envBool("MEMORY_DB", true),
  devLogin: envBool(
    "DEV_LOGIN",
    (process.env.NODE_ENV || "development") !== "production",
  ),
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || "",
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
    redirectUri:
      process.env.GOOGLE_REDIRECT_URI ||
      `${publicOrigin}/auth/google/callback`,
  },
  adminEmails: (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean),
  supportEmail: process.env.SUPPORT_EMAIL || "support@netlingu.app",
  uploadLimitBytes: Number(process.env.UPLOAD_LIMIT_MB || 100) * 1024 * 1024,
};

module.exports.googleConfigured = Boolean(
  module.exports.google.clientId && module.exports.google.clientSecret,
);
