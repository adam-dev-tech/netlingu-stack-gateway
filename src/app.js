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
    options.db ||
    createDatabase(config.dataDir, {
      seed: options.seed !== false,
      memory: config.memoryDatabase !== false,
    });
  const content = options.content || createContent();
  // Account pages exist only inside the test harness. The deployed site is
  // open: every visitor is a guest with browser-local progress.
  const authRoutesEnabled = config.env === "test";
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
        "What Netlingu stores, why it stores it, and what stays in your browser.",
      sections: [
        {
          heading: "What we collect",
          body: [
            "Netlingu has no account system and no study database. The platform serves public content and stores your progress only in this browser.",
          ],
          bullets: [
            "Local study data: flashcard schedules, quiz and exam attempts, lab progress, notes, checklists, and lesson completion, saved in this browser's localStorage.",
            "Operational data: ordinary server logs such as request time, path, status code, and IP address, used for security and reliability.",
            "No account data: no email address, password, or third-party profile is collected.",
          ],
        },
        {
          heading: "Why we use it",
          body: [
            "Local study data powers your dashboard, review schedule, exam history, and progress tracking without sending it to a server.",
            "Operational data keeps the service secure, diagnoses failures, and limits abuse. We do not sell personal data or use study history for advertising.",
          ],
        },
        {
          heading: "Cookies and local storage",
          body: [
            "Netlingu stores appearance and language preferences in local storage so the interface keeps your choices. Study progress is also kept there.",
            "You can clear this data at any time through your browser settings. Clearing site data removes your progress.",
          ],
        },
        {
          heading: "Sharing",
          body: [
            "We share data only with the infrastructure needed to serve the site, such as the hosting provider, or when required by law. No account-level content exists to share.",
          ],
        },
        {
          heading: "Retention and your choices",
          body: [
            "Your study data stays in this browser until you clear it. There is no server-side account or study record to export or delete.",
            "Server logs are retained only as long as needed to investigate abuse or meet legal obligations.",
          ],
        },
        {
          heading: "Security",
          body: [
            "The site is served over HTTPS in production and does not accept accounts or passwords. No system is perfectly secure, so keep your browser and device up to date.",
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
          heading: "Open access",
          body: [
            "The study workspace is open without an account. Progress is stored in your own browser, so using a private window or clearing site data starts a fresh record.",
          ],
        },
        {
          heading: "Acceptable use",
          body: [
            "Use Netlingu for lawful study and practice. Do not overload the service, scrape it at scale, upload malware, or use it to harass anyone.",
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
          heading: "Your notes",
          body: [
            "Notes and checklist progress you create stay in your browser. Netlingu does not receive or store them on the server.",
            "Bundled third-party or licensed material remains subject to its own rights and may not be redistributed.",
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
            "You may stop using the service at any time by clearing site data or leaving the site. We may block abusive traffic that threatens the platform.",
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
            "Netlingu is free and open during early access. No payment details are collected and no subscription is created, so there is nothing to refund.",
          ],
        },
        {
          heading: "When paid plans begin",
          body: [
            "Paid plans will show the price and billing period before you confirm. New subscribers will get a clear cancellation window, and annual plans will include a stated refund window for the unused portion unless local law requires more.",
            "If billing starts, you will be asked to opt in. Silence is not consent and no existing visitor will be charged automatically.",
          ],
        },
        {
          heading: "Cancellation",
          body: [
            "Once billing is live, cancelling stops the next renewal and keeps access until the end of the paid period.",
          ],
        },
        {
          heading: "Billing mistakes",
          body: [
            "If you are charged in error, contact us within 30 days with the payment reference. Verified duplicate or mistaken charges are refunded to the original payment method.",
          ],
        },
        {
          heading: "Chargebacks",
          body: [
            "Please contact us before opening a chargeback. A chargeback freezes the payment while the provider investigates, which interrupts access for no benefit if the issue can be settled directly.",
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

  if (authRoutesEnabled) {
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
    app.use("/auth", authLimiter, authRoutes({ db, config }));
  } else {
    app.get(["/login", "/register"], (_req, res) => res.redirect("/app"));
  }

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

  if (authRoutesEnabled) {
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
  } else {
    app.use("/api/admin", (_req, res) =>
      res.status(404).json({ error: "Not found" }),
    );
  }

  app.use("/app", (req, res) => {
    res.render("app", {
      user: req.user || GUEST_USER,
      csrfToken: req.session ? req.session.csrfToken : "",
    });
  });

  if (authRoutesEnabled) {
    app.use("/admin", requireAdmin, (req, res) => {
      res.render("app", {
        user: req.user,
      });
    });
  } else {
    app.get("/admin", (_req, res) => res.redirect("/app"));
  }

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
