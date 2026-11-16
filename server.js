try {
  process.loadEnvFile();
} catch {
  // .env is optional; container environments provide variables directly.
}

const { createApp } = require("./src/app");
const config = require("./src/config");

const { app, db } = createApp({ config });

const server = app.listen(config.port, config.host, () => {
  console.log(`Netlingu Stack Gateway listening on http://${config.host}:${config.port}`);
  if (!config.googleConfigured && !config.devLogin) {
    console.warn(
      "No sign-in method is configured. Set GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET or DEV_LOGIN=true.",
    );
  }
});

function shutdown(signal) {
  console.log(`Received ${signal}; shutting down.`);
  server.close(() => {
    try {
      db.close();
    } catch {
      // already closed
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
