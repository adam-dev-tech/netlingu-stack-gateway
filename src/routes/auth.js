const crypto = require("node:crypto");
const express = require("express");

const {
  startSession,
  endSession,
  sameOrigin,
  csrfProtection,
  issueCsrfCookie,
  verifyCsrfCookie,
  upsertGoogleUser,
  createGoogleClient,
  hashPassword,
  verifyPassword,
  randomToken,
} = require("../auth");
const { email: validateEmail, text } = require("../util");
const {
  buildImage,
  createChallenge,
  getChallenge,
  verifyChallenge,
} = require("../captcha");

const CAPTCHA_ERROR =
  "Enter the characters from the verification image to continue.";

const AUTH_ERRORS = {
  google_not_configured:
    "Google sign-in is not configured yet. Use email and password instead.",
  access_denied: "Sign-in was cancelled.",
  invalid_callback: "The sign-in response was invalid. Please try again.",
  expired_login: "That sign-in attempt expired. Please try again.",
  signin_failed: "Sign-in failed. Please try again.",
};

function renderAuthPage({ db, config }, req, res, options = {}) {
  const mode = options.mode === "register" ? "register" : "login";
  const errorCode = String(options.errorCode || "");
  const csrf = issueCsrfCookie(req, res, config);
  const captcha = createChallenge(db);
  return res.status(options.status || 200).render("auth", {
    mode,
    error: options.error || AUTH_ERRORS[errorCode] || "",
    csrf,
    captchaId: captcha.id,
    googleConfigured: config.googleConfigured,
    devLogin: config.devLogin && !config.isProduction,
    values: options.values || {},
  });
}

function startDeveloperSession(db, config, req, res, email, name, forceAdmin) {
  const timestamp = Date.now();
  let user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!user) {
    const userCount = Number(
      db.prepare("SELECT count(*) AS n FROM users").get().n,
    );
    const role =
      forceAdmin ||
      config.adminEmails.includes(email) ||
      userCount === 0
        ? "admin"
        : "user";
    const result = db
      .prepare(
        "INSERT INTO users (google_sub, email, name, avatar_url, role, created_at, last_login_at) VALUES (NULL, ?, ?, NULL, ?, ?, ?)",
      )
      .run(email, name, role, timestamp, timestamp);
    user = db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(Number(result.lastInsertRowid));
  } else {
    const role =
      forceAdmin || config.adminEmails.includes(email) ? "admin" : user.role;
    db.prepare(
      "UPDATE users SET name = ?, role = ?, last_login_at = ? WHERE id = ?",
    ).run(name, role, timestamp, user.id);
    user = db.prepare("SELECT * FROM users WHERE id = ?").get(user.id);
  }

  startSession(db, config, req, res, Number(user.id));
  return res.redirect("/app");
}

const EXPIRED_CAPTCHA_PNG = buildImage("EXPIRED", {
  scale: 2,
  noise: false,
  ink: [134, 134, 139],
});

module.exports = function authRoutes({ db, config }) {
  const router = express.Router();
  const originCheck = sameOrigin(config);

  router.get("/captcha/new", (_req, res) => {
    const challenge = createChallenge(db);
    res.set("Cache-Control", "no-store, max-age=0");
    res.json({ id: challenge.id, url: `/auth/captcha/${challenge.id}` });
  });

  router.get("/captcha/:id", (req, res) => {
    const challenge = getChallenge(db, String(req.params.id || ""));
    res.set({
      "Cache-Control": "no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    });
    res.type("image/png");
    return res.send(challenge ? challenge.image_data : EXPIRED_CAPTCHA_PNG);
  });

  router.get("/google", (req, res) => {
    if (!config.googleConfigured) {
      return res.redirect("/?error=google_not_configured");
    }
    const state = randomToken(24);
    const codeVerifier = randomToken(48);
    const challenge = crypto
      .createHash("sha256")
      .update(codeVerifier)
      .digest("base64url");

    db.prepare("DELETE FROM oauth_states WHERE created_at < ?").run(
      Date.now() - 15 * 60 * 1000,
    );
    db.prepare(
      "INSERT INTO oauth_states (state, code_verifier, created_at, redirect_to) VALUES (?, ?, ?, ?)",
    ).run(state, codeVerifier, Date.now(), "/app");

    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id", config.google.clientId);
    url.searchParams.set("redirect_uri", config.google.redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "openid email profile");
    url.searchParams.set("state", state);
    url.searchParams.set("code_challenge", challenge);
    url.searchParams.set("code_challenge_method", "S256");
    url.searchParams.set("prompt", "select_account");
    res.redirect(url.toString());
  });

  router.get(
    "/google/callback",
    async (req, res) => {
      if (req.query.error) {
        return res.redirect("/?error=access_denied");
      }
      const { code, state } = req.query;
      if (typeof code !== "string" || typeof state !== "string") {
        return res.redirect("/?error=invalid_callback");
      }
      const stored = db
        .prepare("SELECT * FROM oauth_states WHERE state = ?")
        .get(state);
      db.prepare("DELETE FROM oauth_states WHERE state = ?").run(state);
      if (!stored || Date.now() - Number(stored.created_at) > 10 * 60 * 1000) {
        return res.redirect("/?error=expired_login");
      }

      try {
        const client = createGoogleClient(config);
        const { tokens } = await client.getToken({
          code,
          codeVerifier: stored.code_verifier,
          redirect_uri: config.google.redirectUri,
        });
        if (!tokens.id_token) throw new Error("Google did not return an ID token");
        const ticket = await client.verifyIdToken({
          idToken: tokens.id_token,
          audience: config.google.clientId,
        });
        const payload = ticket.getPayload();
        const user = upsertGoogleUser(db, config, payload);
        startSession(db, config, req, res, Number(user.id));
        return res.redirect("/app");
      } catch (error) {
        console.error("Google sign-in failed:", error.message);
        return res.redirect("/?error=signin_failed");
      }
    },
  );

  router.post("/register", (req, res) => {
    const values = {
      name: String(req.body?.name || "").slice(0, 120),
      email: String(req.body?.email || "").slice(0, 254),
    };
    const fail = (message, status = 200) =>
      renderAuthPage({ db, config }, req, res, {
        mode: "register",
        status,
        error: message,
        values,
      });

    if (!verifyCsrfCookie(req)) {
      return fail("Your session expired. Reload the page and try again.", 403);
    }

    if (!verifyChallenge(db, req.body?.captcha_id, req.body?.captcha)) {
      return fail(CAPTCHA_ERROR);
    }

    let name;
    let email;
    let password;
    try {
      name = text(req.body?.name || "", { min: 1, max: 120, field: "name" });
      email = validateEmail(req.body?.email || "");
      password = String(req.body?.password || "");
    } catch {
      return fail("Enter your name and a valid email address.");
    }
    if (password.length < 8) {
      return fail("Choose a password with at least 8 characters.");
    }
    if (password.length > 200) {
      return fail("Choose a password with at most 200 characters.");
    }

    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (existing) {
      return fail(
        "An account with that email already exists. Sign in instead.",
      );
    }

    const timestamp = Date.now();
    const userCount = Number(
      db.prepare("SELECT count(*) AS n FROM users").get().n,
    );
    const role =
      config.adminEmails.includes(email) || userCount === 0 ? "admin" : "user";
    const result = db
      .prepare(
        `INSERT INTO users
           (google_sub, email, name, avatar_url, password_hash, role, created_at, last_login_at)
         VALUES (NULL, ?, ?, NULL, ?, ?, ?, ?)`,
      )
      .run(
        email,
        name,
        hashPassword(password),
        role,
        timestamp,
        timestamp,
      );

    startSession(db, config, req, res, Number(result.lastInsertRowid));
    return res.redirect("/app");
  });

  router.post("/login", (req, res) => {
    const values = {
      email: String(req.body?.email || "").slice(0, 254),
    };
    const fail = (message, status = 200) =>
      renderAuthPage({ db, config }, req, res, {
        mode: "login",
        status,
        error: message,
        values,
      });

    if (!verifyCsrfCookie(req)) {
      return fail("Your session expired. Reload the page and try again.", 403);
    }

    if (!verifyChallenge(db, req.body?.captcha_id, req.body?.captcha)) {
      return fail(CAPTCHA_ERROR);
    }

    let email;
    try {
      email = validateEmail(req.body?.email || "");
    } catch {
      return fail("Enter a valid email address.");
    }
    const password = String(req.body?.password || "");
    if (!password) {
      return fail("Enter your password.");
    }

    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    if (!user || !user.password_hash || !verifyPassword(password, user.password_hash)) {
      return fail("Email or password is incorrect.");
    }

    const isAdmin = config.adminEmails.includes(email);
    db.prepare("UPDATE users SET role = ?, last_login_at = ? WHERE id = ?").run(
      isAdmin ? "admin" : user.role,
      Date.now(),
      user.id,
    );

    startSession(db, config, req, res, Number(user.id));
    return res.redirect("/app");
  });

  router.post("/dev", originCheck, (req, res) => {
    if (!config.devLogin || config.env !== "test") {
      return res.status(404).json({ error: "Development login is disabled" });
    }
    if (!verifyCsrfCookie(req)) {
      return res.status(403).json({ error: "Invalid CSRF token" });
    }
    let loginEmail;
    try {
      loginEmail = validateEmail(req.body?.email || "");
    } catch {
      return res.redirect("/?error=invalid_email");
    }
    const name =
      String(req.body?.name || "").trim().slice(0, 120) ||
      loginEmail.split("@")[0];
    return startDeveloperSession(db, config, req, res, loginEmail, name, false);
  });

  router.post("/dev-admin", originCheck, (req, res) => {
    if (!config.devLogin || config.isProduction) {
      return res.status(404).json({ error: "Development login is disabled" });
    }
    if (!verifyCsrfCookie(req)) {
      return res.status(403).json({ error: "Invalid CSRF token" });
    }
    return startDeveloperSession(
      db,
      config,
      req,
      res,
      "admin@local.test",
      "Local Admin",
      true,
    );
  });

  router.post("/logout", csrfProtection, (req, res) => {
    endSession(db, config, req, res);
    return res.redirect("/");
  });

  return router;
};

module.exports.issueCsrfCookie = issueCsrfCookie;
module.exports.text = text;
module.exports.renderAuthPage = renderAuthPage;
