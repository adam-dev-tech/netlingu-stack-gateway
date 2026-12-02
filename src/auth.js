const crypto = require("node:crypto");
const { OAuth2Client } = require("google-auth-library");

const COOKIE_NAME = "nsg_session";
const CSRF_COOKIE = "nsg_csrf";
const DAY_MS = 24 * 60 * 60 * 1000;

// Anonymous visitors browse public content through this synthetic identity.
// It is never written to the database, so every progress write stays in the
// browser (see public/js/local-api.js). Keeping the id at 0 means owner-scoped
// SQL never matches a real account.
const GUEST_USER = Object.freeze({
  id: 0,
  email: null,
  name: "Guest",
  avatar_url: null,
  role: "user",
  created_at: 0,
  guest: true,
});

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString("base64url");
}

const SCRYPT_KEYLEN = 64;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password), salt, SCRYPT_KEYLEN);
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

function verifyPassword(password, stored) {
  if (typeof stored !== "string") return false;
  const [scheme, salt, digest] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !digest) return false;
  let expected;
  try {
    expected = Buffer.from(digest, "hex");
  } catch {
    return false;
  }
  if (expected.length !== SCRYPT_KEYLEN) return false;
  const derived = crypto.scryptSync(String(password), salt, SCRYPT_KEYLEN);
  return crypto.timingSafeEqual(derived, expected);
}

function cookieOptions(config, maxAgeMs) {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: config.cookieSecure,
    path: "/",
    maxAge: maxAgeMs,
  };
}

function startSession(db, config, req, res, userId) {
  const token = randomToken(32);
  const csrf = randomToken(24);
  const createdAt = Date.now();
  const expiresAt = createdAt + config.sessionDays * DAY_MS;
  db.prepare(
    "INSERT INTO sessions (token_hash, user_id, csrf_token, created_at, expires_at, user_agent, ip) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run(
    hashToken(token),
    userId,
    csrf,
    createdAt,
    expiresAt,
    String(req.get("user-agent") || "").slice(0, 500),
    String(req.ip || "").slice(0, 100),
  );
  res.cookie(COOKIE_NAME, token, cookieOptions(config, config.sessionDays * DAY_MS));
  return { token, csrf };
}

function endSession(db, config, req, res) {
  const token = req.cookies ? req.cookies[COOKIE_NAME] : null;
  if (token) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
  }
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.cookieSecure,
    path: "/",
  });
}

function sessionMiddleware(db, config) {
  return function attachSession(req, res, next) {
    req.user = null;
    req.session = null;
    const token = req.cookies ? req.cookies[COOKIE_NAME] : null;
    if (!token) return next();

    const row = db
      .prepare(
        `SELECT s.token_hash, s.csrf_token, s.expires_at,
                u.id, u.email, u.name, u.avatar_url, u.role, u.created_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > ?`,
      )
      .get(hashToken(token), Date.now());

    if (!row) {
      res.clearCookie(COOKIE_NAME, {
        httpOnly: true,
        sameSite: "lax",
        secure: config.cookieSecure,
        path: "/",
      });
      return next();
    }

    req.session = {
      tokenHash: row.token_hash,
      csrfToken: row.csrf_token,
      expiresAt: row.expires_at,
    };
    req.user = {
      id: Number(row.id),
      email: row.email,
      name: row.name,
      avatar_url: row.avatar_url,
      role: row.role,
      created_at: Number(row.created_at),
    };
    res.locals.user = req.user;
    res.locals.csrfToken = row.csrf_token;
    next();
  };
}

function wantsJson(req) {
  return (
    req.originalUrl.startsWith("/api/") || req.path.startsWith("/api/")
  );
}

function requireAuth(req, res, next) {
  if (req.user) return next();
  if (wantsJson(req)) {
    return res.status(401).json({ error: "Sign in required" });
  }
  return res.redirect("/login");
}

// Content routes call this so anonymous visitors can read public material.
// Progress stays in the browser, so a guest identity only ever reads rows that
// belong to user 0 (none) and can never be mistaken for a real account.
function attachGuest(req, _res, next) {
  if (!req.user) req.user = GUEST_USER;
  next();
}

// Progress writes and account-only reads still require a real session.
function requireAccount(req, res, next) {
  if (req.user && !req.user.guest) return next();
  if (wantsJson(req)) {
    return res.status(401).json({ error: "Sign in required" });
  }
  return res.redirect("/login");
}

function requireAdmin(req, res, next) {
  if (!req.user) {
    if (wantsJson(req)) {
      return res.status(401).json({ error: "Sign in required" });
    }
    return res.redirect("/login");
  }
  if (req.user.role !== "admin") {
    if (wantsJson(req)) {
      return res.status(403).json({ error: "Admin access required" });
    }
    return res.status(403).render("error", {
      title: "Access denied",
      status: 403,
      message: "You do not have permission to view this page.",
    });
  }
  next();
}

function safeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function sameOrigin(config) {
  return function enforceSameOrigin(req, res, next) {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const origin = req.get("origin");
    const fetchSite = req.get("sec-fetch-site");
    if (origin && origin !== config.publicOrigin) {
      return res.status(403).json({ error: "Cross-origin request rejected" });
    }
    if (!origin && fetchSite && !["same-origin", "none"].includes(fetchSite)) {
      return res.status(403).json({ error: "Cross-origin request rejected" });
    }
    next();
  };
}

function csrfProtection(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  if (!req.session) return next();
  const token = req.get("x-csrf-token") || req.body?._csrf;
  if (!safeEqual(token, req.session.csrfToken)) {
    return res.status(403).json({ error: "Invalid CSRF token" });
  }
  next();
}

function issueCsrfCookie(req, res, config) {
  if (req.cookies && req.cookies[CSRF_COOKIE]) {
    return req.cookies[CSRF_COOKIE];
  }
  const token = randomToken(24);
  res.cookie(CSRF_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.cookieSecure,
    path: "/",
    maxAge: 10 * 60 * 1000,
  });
  return token;
}

function verifyCsrfCookie(req) {
  const cookie = req.cookies ? req.cookies[CSRF_COOKIE] : "";
  const body = req.body?._csrf;
  return safeEqual(cookie, body);
}

function upsertGoogleUser(db, config, payload) {
  if (!payload || !payload.sub || !payload.email) {
    throw new Error("Google account did not return an email address");
  }
  if (payload.email_verified === false) {
    throw new Error("Google account email is not verified");
  }

  const email = String(payload.email).trim().toLowerCase();
  const name = String(payload.name || email.split("@")[0]).slice(0, 120);
  const avatar = payload.picture ? String(payload.picture).slice(0, 500) : null;
  const isAdmin = config.adminEmails.includes(email);
  const timestamp = Date.now();

  let user = db
    .prepare("SELECT * FROM users WHERE google_sub = ?")
    .get(String(payload.sub));
  if (!user) {
    user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  }

  if (user) {
    db.prepare(
      `UPDATE users
       SET google_sub = ?, email = ?, name = ?, avatar_url = ?,
           role = ?, last_login_at = ?
       WHERE id = ?`,
    ).run(
      String(payload.sub),
      email,
      name,
      avatar,
      isAdmin ? "admin" : user.role,
      timestamp,
      user.id,
    );
    return db.prepare("SELECT * FROM users WHERE id = ?").get(user.id);
  }

  const result = db
    .prepare(
      `INSERT INTO users (google_sub, email, name, avatar_url, role, created_at, last_login_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      String(payload.sub),
      email,
      name,
      avatar,
      isAdmin ? "admin" : "user",
      timestamp,
      timestamp,
    );
  return db
    .prepare("SELECT * FROM users WHERE id = ?")
    .get(Number(result.lastInsertRowid));
}

function createGoogleClient(config) {
  return new OAuth2Client(
    config.google.clientId,
    config.google.clientSecret,
    config.google.redirectUri,
  );
}

module.exports = {
  COOKIE_NAME,
  CSRF_COOKIE,
  GUEST_USER,
  hashToken,
  randomToken,
  hashPassword,
  verifyPassword,
  startSession,
  endSession,
  sessionMiddleware,
  requireAuth,
  requireAccount,
  attachGuest,
  requireAdmin,
  safeEqual,
  sameOrigin,
  csrfProtection,
  issueCsrfCookie,
  verifyCsrfCookie,
  upsertGoogleUser,
  createGoogleClient,
  cookieOptions,
};
