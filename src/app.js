const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const express = require("express");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const { rateLimit } = require("express-rate-limit");

const { createDatabase } = require("./db");
const {
  GUEST_USER,
  sessionMiddleware,
  requireAdmin,
  sameOrigin,
  csrfProtection,
  issueCsrfCookie,
} = require("./auth");
const { HttpError } = require("./util");
const authRoutes = require("./routes/auth");
const { createContent } = require("./content");
const { version: APP_VERSION } = require("../package.json");

const ASSET_FILES = [
  "styles.css",
  "theme-apple.css",
  "landing.css",
  "netlingu-catalog.css",
  "walkthrough.css",
  "brand-logo.png",
  "brand-mark.png",
  "favicon.png",
  "apple-touch-icon.png",
  "fonts/jetbrains-mono-latin.woff2",
  "js/main.js",
  "js/ui.js",
  "js/api.js",
  "js/local-api.js",
  "js/captcha.js",
  "js/appearance.js",
  "js/landing-features.js",
  "js/landing-journey.js",
  "js/app-walkthrough.js",
  "js/walkthrough.js",
  "js/ios-simulator.js",
  "js/views/labs.js",
  "js/views/paths.js",
  "js/views/visuals.js",
  "js/views/exams.js",
  "js/views/tools.js",
  "js/views/projects.js",
  "js/views/scenarios.js",
  "js/views/sandbox.js",
  "js/views/simulator.js",
];

function computeAssetVersion() {
  const hash = crypto.createHash("sha256").update(APP_VERSION);
  for (const name of ASSET_FILES) {
    try {
      const stat = fs.statSync(path.join(__dirname, "..", "public", name));
      hash.update(`${name}:${stat.size}:${stat.mtimeMs}`);
    } catch {
      // A missing optional asset should not prevent the app from booting.
    }
  }
  return hash.digest("hex").slice(0, 10);
}

const STATIC_ASSET_PATH =
  /\.(?:css|js|mjs|map|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|otf)$/i;

// A single page view fetches 15–20 CSS/JS/image assets. Counting those against
// the document budget locked active study sessions out after roughly 45 page
// views, so only pages, APIs, and auth consume the global limiter.
function shouldSkipRateLimit(req, config) {
  if (config.env === "test") return true;
  if (req.path === "/health") return true;
  return req.method === "GET" && STATIC_ASSET_PATH.test(req.path);
}

const ERROR_MESSAGES = {
  google_not_configured:
    "Google sign-in is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env.",
  access_denied: "Sign-in was cancelled.",
  invalid_callback: "The sign-in response was invalid. Please try again.",
  expired_login: "That sign-in attempt expired. Please try again.",
  signin_failed: "Sign-in failed. Please try again.",
  invalid_email: "Enter a valid email address.",
};

function createApp(options = {}) {
  const config = options.config || require("./config");
  for (const dir of [config.dataDir, config.uploadDir, config.libraryDir]) {
    if (dir) fs.mkdirSync(dir, { recursive: true });
  }
  const db =
    options.db || createDatabase(config.dataDir, { seed: options.seed !== false });
  const content = options.content || createContent();
  const app = express();
  app.disable("x-powered-by");
  app.set("view engine", "ejs");
  app.set("views", path.join(__dirname, "..", "views"));
  app.set("trust proxy", config.trustProxy ? 1 : false);
  app.locals.assetVersion = computeAssetVersion();

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", "https://*.googleusercontent.com", "data:"],
          connectSrc: ["'self'"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'", "https://accounts.google.com"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: null,
        },
      },
      crossOriginEmbedderPolicy: false,
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    }),
  );

  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 900,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      skip: (req) => shouldSkipRateLimit(req, config),
      message: { error: "Too many requests. Please slow down." },
    }),
  );

  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: false, limit: "100kb" }));
  app.use(cookieParser());
  app.use(
    express.static(path.join(__dirname, "..", "public"), {
      index: false,
      maxAge: config.isProduction ? "1h" : 0,
    }),
  );
  app.use(sessionMiddleware(db, config));
  app.use(sameOrigin(config));
  app.use("/api", csrfProtection);

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.get("/", (req, res) => {
    if (req.user) return res.redirect("/app");
    const errorCode = String(req.query.error || "");
    res.render("landing", {
      error: ERROR_MESSAGES[errorCode] || "",
      googleConfigured: config.googleConfigured,
      publicOrigin: config.publicOrigin,
    });
  });

  const supportEmail = config.supportEmail || "support@netlingu.app";
  const legalUpdated = "9 November 2026";

  app.get("/pricing", (_req, res) => {
    res.render("pricing", { supportEmail });
  });

  const LEGAL_PAGES = {
    privacy: {
      eyebrow: "PRIVACY",
      title: "Privacy policy",
      summary:
        "What Netlingu stores, why it stores it, and how to get your data back or removed.",
      sections: [
        {
          heading: "What we collect",
          body: [
            "We collect the information needed to run a study account: your email address, display name, a hashed password or Google account identifier, and the study activity you create.",
          ],
          bullets: [
            "Account data: email, display name, role, sign-in timestamps.",
            "Study data: lesson and path progress, project checklists, scenario attempts, flashcard reviews, quiz and exam attempts, notes, and lab progress.",
            "Operational data: session records, security events, and ordinary server logs such as request time, path, status code, and IP address.",
            "Optional Google sign-in data: the account identifier, email address, and display name Google returns after you approve the connection.",
          ],
        },
        {
          heading: "Why we use it",
          body: [
            "Account data authenticates you. Study data drives your dashboard, review schedule, exam history, and progress tracking. Operational data keeps the service secure, diagnoses failures, and limits abuse.",
            "We do not sell personal data, and we do not use your notes or study history for advertising.",
          ],
        },
        {
          heading: "Cookies",
          body: [
            "Netlingu sets a signed session cookie so you stay signed in, and a CSRF cookie that protects state-changing requests. These are required for the service to work.",
            "Google sign-in may set its own cookies while you are on Google's domain. Those are governed by Google's policies.",
          ],
        },
        {
          heading: "Sharing",
          body: [
            "We share data only with infrastructure needed to operate the service, such as the hosting provider, or when required by law. Administrators on this deployment can see account-level content and usage needed to operate and support the platform.",
          ],
        },
        {
          heading: "Retention and your choices",
          body: [
            "Study records stay while your account is open. You can delete notes and checklist progress in the app. To export or delete your account data, email the address below; we will confirm what was removed.",
            "Deleting an account removes your personal study records. Security and aggregate records may be retained for a limited period where needed to investigate abuse or meet legal obligations.",
          ],
        },
        {
          heading: "Security",
          body: [
            "Passwords are stored as scrypt hashes, sessions are signed and expiring, and state-changing API calls require a CSRF token. No system is perfectly secure, so use a unique password and tell us promptly if you suspect unauthorised access.",
          ],
        },
      ],
    },
    terms: {
      eyebrow: "TERMS",
      title: "Terms of use",
      summary:
        "The rules for using Netlingu, the limits of the service, and who owns what.",
      sections: [
        {
          heading: "Your account",
          body: [
            "You need an account to use the study workspace. Provide accurate details, keep your credentials private, and accept responsibility for activity performed through your account. One person should not share an account.",
          ],
        },
        {
          heading: "Acceptable use",
          body: [
            "Use Netlingu for lawful study and practice. Do not attempt to break authentication, probe other accounts, overload the service, scrape it at scale, upload malware, or use it to harass anyone.",
          ],
        },
        {
          heading: "Study content and accuracy",
          body: [
            "Networking material is provided for education. Commands, topologies, and exam answers can be wrong, incomplete, or outdated, and real equipment can behave differently. Verify anything you plan to apply to a production network.",
            "Practice questions and scenarios are not official exam content and do not guarantee a certification result.",
          ],
        },
        {
          heading: "Your content",
          body: [
            "You keep ownership of the notes and other material you create. You grant Netlingu permission to store and display that material back to you as part of the service.",
            "Imported or licensed third-party material remains subject to its own rights. Administrators must keep restricted material private unless they have the right to publish it.",
          ],
        },
        {
          heading: "Our content",
          body: [
            "The Netlingu name, brand assets, original lessons, questions, and interface are protected by their respective rights. You may use them for personal study, not for resale, redistribution, or training a competing product without permission.",
          ],
        },
        {
          heading: "Availability and liability",
          body: [
            "The service is provided as-is during early access. It may change, pause for maintenance, or lose data if something fails; keep your own copy of anything irreplaceable.",
            "To the maximum extent permitted by law, Netlingu is not liable for indirect or consequential loss, lost study time, or decisions made from the material. Nothing here excludes liability that cannot legally be excluded.",
          ],
        },
        {
          heading: "Ending access",
          body: [
            "You may stop using the service at any time. We may suspend an account that abuses the platform, threatens other users, or breaks these terms. Where practical, we will explain the reason.",
          ],
        },
      ],
    },
    refunds: {
      eyebrow: "REFUNDS",
      title: "Refund policy",
      summary:
        "Early access is free. This page explains how refunds will work when paid plans open.",
      sections: [
        {
          heading: "Nothing is charged today",
          body: [
            "Netlingu accounts are free during early access. No payment details are collected and no subscription is created, so there is nothing to refund.",
          ],
        },
        {
          heading: "When paid plans begin",
          body: [
            "Paid plans will show the price and billing period before you confirm. New subscribers will get a clear cancellation window, and annual plans will include a stated refund window for the unused portion unless local law requires more.",
            "If billing starts while your account is open, you will be asked to opt in. Silence is not consent and we will not charge an existing free account automatically.",
          ],
        },
        {
          heading: "Cancellation",
          body: [
            "Once billing is live, cancelling stops the next renewal and keeps access until the end of the paid period. Deleting your account does not automatically cancel a paid subscription, so cancel first and then delete if that is your intent.",
          ],
        },
        {
          heading: "Billing mistakes",
          body: [
            "If you are charged in error, contact us within 30 days with the account email and the payment reference. Verified duplicate or mistaken charges are refunded to the original payment method.",
          ],
        },
        {
          heading: "Chargebacks",
          body: [
            "Please contact us before opening a chargeback. A chargeback freezes the account while the payment provider investigates, which interrupts study access for no benefit if the issue can be settled directly.",
          ],
        },
      ],
    },
  };

  for (const [slug, page] of Object.entries(LEGAL_PAGES)) {
    app.get(`/${slug}`, (_req, res) => {
      res.render("legal", { page, updated: legalUpdated, supportEmail });
    });
  }

  app.get("/login", (req, res) => {
    if (req.user) return res.redirect("/app");
    authRoutes.renderAuthPage({ db, config }, req, res, {
      mode: "login",
      errorCode: req.query.error,
    });
  });

  app.get("/dev-login", (req, res) => {
    if (!config.devLogin || config.isProduction) return res.sendStatus(404);
    if (req.user) return res.redirect("/app");
    res.set("Cache-Control", "no-store");
    res.render("dev-login", {
      csrf: issueCsrfCookie(req, res, config),
    });
  });

  app.get("/register", (req, res) => {
    if (req.user) return res.redirect("/app");
    authRoutes.renderAuthPage({ db, config }, req, res, {
      mode: "register",
      errorCode: req.query.error,
    });
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 60,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    // Challenges are fetched repeatedly by the page and its refresh control;
    // letting those GETs consume the sign-in attempt budget would lock out
    // shared networks. POST attempts are still limited.
    skip: (req) =>
      config.env === "test" ||
      (req.method === "GET" && req.originalUrl.startsWith("/auth/captcha")),
    message: { error: "Too many sign-in attempts. Try again later." },
  });
  app.use(
    "/auth",
    authLimiter,
    authRoutes({ db, config }),
  );

  app.get("/api/me", (req, res) => {
    res.json({
      user: req.user || GUEST_USER,
      csrfToken: req.session ? req.session.csrfToken : "",
    });
  });

  app.use("/api", require("./routes/study")({ db }));
  app.use("/api/quizzes", require("./routes/quizzes")({ db }));
  app.use("/api/labs", require("./routes/labs")({ db }));
  app.use("/api/library", require("./routes/library")({ db, config }));
  app.use("/api/notes", require("./routes/notes")({ db }));
  app.use("/api", require("./routes/learn")({ db, content }));

  const adminLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 120,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: () => config.env === "test",
    message: { error: "Too many admin operations. Try again later." },
  });
  app.use(
    "/api/admin",
    adminLimiter,
    require("./routes/admin")({ db, config }),
  );

  app.use("/app", (req, res) => {
    res.render("app", {
      user: req.user || GUEST_USER,
      csrfToken: req.session ? req.session.csrfToken : "",
    });
  });

  app.use("/admin", requireAdmin, (req, res) => {
    res.render("app", {
      user: req.user,
    });
  });

  app.use((req, res) => {
    if (req.path.startsWith("/api/")) {
      return res.status(404).json({ error: "Not found" });
    }
    res.status(404).render("error", {
      title: "Not found",
      status: 404,
      message: "The page you requested does not exist.",
    });
  });

  app.use((error, req, res, _next) => {
    const status =
      error instanceof HttpError
        ? error.status
        : error.type === "entity.too.large"
          ? 413
          : error.code === "LIMIT_FILE_SIZE"
            ? 413
            : error instanceof SyntaxError
              ? 400
              : error.status && error.status < 500
                ? error.status
                : 500;
    if (status >= 500) {
      console.error(error);
    }
    const message =
      status >= 500 ? "Something went wrong on the server." : error.message;
    if (req.path.startsWith("/api/") || req.originalUrl.startsWith("/api/") || req.xhr) {
      return res.status(status).json({ error: message });
    }
    res.status(status).render("error", {
      title: status === 404 ? "Not found" : "Request failed",
      status,
      message,
    });
  });

  return { app, db, config };
}

module.exports = { createApp, shouldSkipRateLimit };
