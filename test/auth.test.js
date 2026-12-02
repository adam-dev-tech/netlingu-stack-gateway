const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const request = require("supertest");

const { createApp } = require("../src/app");
const { buildImage, generateCode, hashAnswer } = require("../src/captcha");

let app;
let db;
let dataDir;

function testConfig(directory) {
  return {
    root: path.resolve(__dirname, ".."),
    env: "test",
    isProduction: false,
    host: "127.0.0.1",
    port: 0,
    publicOrigin: "http://localhost:3000",
    trustProxy: false,
    cookieSecure: false,
    sessionDays: 30,
    dataDir: directory,
    uploadDir: path.join(directory, "uploads"),
    libraryDir: path.join(directory, "library"),
    databasePath: path.join(directory, "netlingu.db"),
    seed: true,
    devLogin: false,
    adminEmails: ["owner@example.test"],
    uploadLimitBytes: 5 * 1024 * 1024,
    google: {
      clientId: "",
      clientSecret: "",
      redirectUri: "http://localhost:3000/auth/google/callback",
    },
    googleConfigured: false,
  };
}

function authPage(response) {
  const csrf = /name="_csrf" value="([^"]+)"/.exec(response.text);
  assert.ok(csrf, "the auth page embeds a CSRF token");

  const captchaId = /name="captcha_id" value="([^"]+)"/.exec(response.text);
  assert.ok(captchaId, "the auth page embeds a verification challenge");

  return {
    csrf: csrf[1],
    captchaId: captchaId[1],
  };
}

// Tests know the challenge id from the page, so they can give it a known
// answer instead of trying to read the rendered image.
function solveCaptcha(captchaId, answer = "TEST1") {
  const changed = db
    .prepare("UPDATE captcha_challenges SET answer_hash = ? WHERE id = ?")
    .run(hashAnswer(answer), captchaId);
  assert.equal(changed.changes, 1, "the verification challenge exists");
  return answer;
}

async function openRegister(client) {
  const page = await client.get("/register").expect(200);
  return authPage(page);
}

async function openLogin(client) {
  const page = await client.get("/login").expect(200);
  return authPage(page);
}

before(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "nsg-auth-test-"));
  const created = createApp({ config: testConfig(dataDir) });
  app = created.app;
  db = created.db;
});

after(() => {
  try {
    db.close();
  } catch {
    // ignore
  }
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test("auth pages render and the study lab is open to guests", async () => {
  const loginPage = await request(app).get("/login").expect(200);
  assert.match(loginPage.text, /action="\/auth\/login"/);
  assert.match(loginPage.text, /Welcome back/);
  assert.match(loginPage.text, /class="brand-logo"/);
  assert.match(loginPage.text, /src="\/brand-logo\.png\?v=[^"]+"/);
  assert.doesNotMatch(loginPage.text, /class="brand-text"/);
  assert.match(loginPage.text, /href="\/favicon\.png\?v=[^"]+"/);
  assert.match(loginPage.text, /name="captcha_id" value="[^"]+"/);
  assert.match(loginPage.text, /src="\/auth\/captcha\/[^"]+"/);
  assert.match(loginPage.text, /Verification code/);
  assert.doesNotMatch(loginPage.text, /Developer access|admin@local\.test/);
  assert.doesNotMatch(loginPage.text, /action="\/auth\/dev"/);
  assert.doesNotMatch(loginPage.text, /action="\/auth\/dev-admin"/);
  await request(app).get("/dev-login").expect(404);
  await request(app).post("/auth/dev-admin").expect(404);

  const registerPage = await request(app).get("/register").expect(200);
  assert.match(registerPage.text, /action="\/auth\/register"/);
  assert.match(registerPage.text, /Create your account/);
  assert.match(registerPage.text, /name="captcha_id" value="[^"]+"/);

  const shell = await request(app).get("/app").expect(200);
  assert.match(shell.text, /Progress saved in this browser/);
  assert.match(shell.text, /LOCAL PROGRESS · THIS BROWSER/);
  const guest = await request(app).get("/api/me").expect(200);
  assert.equal(guest.body.user.guest, true);
  assert.equal(guest.body.user.id, 0);
});

test("passwordless developer sign-in remains unavailable in production", async () => {
  const productionDataDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "nsg-auth-production-test-"),
  );
  const config = testConfig(productionDataDir);
  config.env = "production";
  config.isProduction = true;
  config.devLogin = true;
  const productionApp = createApp({ config });

  try {
    await request(productionApp.app).get("/dev-login").expect(404);
    await request(productionApp.app).post("/auth/dev-admin").expect(404);
    await request(productionApp.app).get("/login").expect(302).expect("location", "/app");
    await request(productionApp.app).get("/register").expect(302).expect("location", "/app");
    await request(productionApp.app).get("/admin").expect(302).expect("location", "/app");
    const me = await request(productionApp.app).get("/api/me").expect(200);
    assert.equal(me.body.user.guest, true);
  } finally {
    productionApp.db.close();
    fs.rmSync(productionDataDir, { recursive: true, force: true });
  }
});

test("the first registered account becomes an admin", async () => {
  const client = request.agent(app);
  const page = await openRegister(client);

  const registered = await client
    .post("/auth/register")
    .type("form")
    .send({
      name: "First Owner",
      email: "first@example.test",
      password: "correct horse battery",
      _csrf: page.csrf,
      captcha_id: page.captchaId,
      captcha: solveCaptcha(page.captchaId).toLowerCase(),
    })
    .expect(302);
  assert.equal(registered.headers.location, "/app");

  const me = await client.get("/api/me").expect(200);
  assert.equal(me.body.user.email, "first@example.test");
  assert.equal(me.body.user.role, "admin");

  const stored = db
    .prepare("SELECT password_hash FROM users WHERE email = ?")
    .get("first@example.test");
  assert.match(stored.password_hash, /^scrypt\$[0-9a-f]+\$[0-9a-f]+$/);
  assert.ok(!stored.password_hash.includes("correct horse"));
});

test("registration rejects duplicate emails and short passwords", async () => {
  const duplicate = request.agent(app);
  const page = await openRegister(duplicate);
  const response = await duplicate
    .post("/auth/register")
    .type("form")
    .send({
      name: "Duplicate",
      email: "first@example.test",
      password: "another password",
      _csrf: page.csrf,
      captcha_id: page.captchaId,
      captcha: solveCaptcha(page.captchaId),
    })
    .expect(200);
  assert.match(response.text, /already exists/);

  const shortPassword = request.agent(app);
  const shortPage = await openRegister(shortPassword);
  const shortResponse = await shortPassword
    .post("/auth/register")
    .type("form")
    .send({
      name: "Short Password",
      email: "short@example.test",
      password: "tiny",
      _csrf: shortPage.csrf,
      captcha_id: shortPage.captchaId,
      captcha: solveCaptcha(shortPage.captchaId),
    })
    .expect(200);
  assert.match(shortResponse.text, /at least 8 characters/);
});

test("a second registered account is a normal user", async () => {
  const client = request.agent(app);
  const page = await openRegister(client);
  await client
    .post("/auth/register")
    .type("form")
    .send({
      name: "Second Student",
      email: "second@example.test",
      password: "another good password",
      _csrf: page.csrf,
      captcha_id: page.captchaId,
      captcha: solveCaptcha(page.captchaId),
    })
    .expect(302);

  const me = await client.get("/api/me").expect(200);
  assert.equal(me.body.user.role, "user");
});

test("login rejects a wrong password and accepts the right one", async () => {
  const client = request.agent(app);
  const wrongPage = await openLogin(client);

  const wrong = await client
    .post("/auth/login")
    .type("form")
    .send({
      email: "first@example.test",
      password: "not the password",
      _csrf: wrongPage.csrf,
      captcha_id: wrongPage.captchaId,
      captcha: solveCaptcha(wrongPage.captchaId),
    })
    .expect(200);
  assert.match(wrong.text, /Email or password is incorrect/);

  // A verification challenge is single-use, so the retry gets a fresh page.
  const page = await openLogin(client);
  const login = await client
    .post("/auth/login")
    .type("form")
    .send({
      email: "FIRST@example.test",
      password: "correct horse battery",
      _csrf: page.csrf,
      captcha_id: page.captchaId,
      captcha: solveCaptcha(page.captchaId),
    })
    .expect(302);
  assert.equal(login.headers.location, "/app");

  const me = await client.get("/api/me").expect(200);
  assert.equal(me.body.user.email, "first@example.test");
});

test("login rejects a wrong verification code and consumes it", async () => {
  const client = request.agent(app);
  const page = await openLogin(client);
  solveCaptcha(page.captchaId, "TEST1");

  const response = await client
    .post("/auth/login")
    .type("form")
    .send({
      email: "first@example.test",
      password: "correct horse battery",
      _csrf: page.csrf,
      captcha_id: page.captchaId,
      captcha: "WRONG",
    })
    .expect(200);
  assert.match(response.text, /verification image/i);

  const remaining = db
    .prepare("SELECT count(*) AS n FROM captcha_challenges WHERE id = ?")
    .get(page.captchaId);
  assert.equal(remaining.n, 0);
  const guest = await client.get("/api/me").expect(200);
  assert.equal(guest.body.user.guest, true);
});

test("an expired verification code is rejected", async () => {
  const client = request.agent(app);
  const page = await openLogin(client);
  db.prepare(
    "UPDATE captcha_challenges SET answer_hash = ?, expires_at = ? WHERE id = ?",
  ).run(hashAnswer("TEST1"), Date.now() - 1, page.captchaId);

  const response = await client
    .post("/auth/login")
    .type("form")
    .send({
      email: "first@example.test",
      password: "correct horse battery",
      _csrf: page.csrf,
      captcha_id: page.captchaId,
      captcha: "TEST1",
    })
    .expect(200);
  assert.match(response.text, /verification image/i);
});

test("a consumed verification code cannot be reused", async () => {
  const client = request.agent(app);
  const page = await openLogin(client);
  const answer = solveCaptcha(page.captchaId);

  const consumed = await client
    .post("/auth/login")
    .type("form")
    .send({
      email: "first@example.test",
      password: "not the password",
      _csrf: page.csrf,
      captcha_id: page.captchaId,
      captcha: answer,
    })
    .expect(200);
  assert.match(consumed.text, /Email or password is incorrect/);

  const reused = await client
    .post("/auth/login")
    .type("form")
    .send({
      email: "first@example.test",
      password: "correct horse battery",
      _csrf: page.csrf,
      captcha_id: page.captchaId,
      captcha: answer,
    })
    .expect(200);
  assert.match(reused.text, /verification image/i);
  const guest = await client.get("/api/me").expect(200);
  assert.equal(guest.body.user.guest, true);
});

test("verification images are served as PNG and refresh rotates the challenge", async () => {
  const pageResponse = await request(app).get("/register").expect(200);
  const page = authPage(pageResponse);

  const image = await request(app)
    .get(`/auth/captcha/${page.captchaId}`)
    .expect(200);
  assert.match(image.headers["content-type"], /image\/png/);
  assert.match(image.headers["cache-control"], /no-store/);
  assert.deepEqual(
    [...image.body.subarray(0, 8)],
    [137, 80, 78, 71, 13, 10, 26, 10],
  );

  const fresh = await request(app).get("/auth/captcha/new").expect(200);
  assert.ok(fresh.body.id);
  assert.notEqual(fresh.body.id, page.captchaId);
  assert.equal(fresh.body.url, `/auth/captcha/${fresh.body.id}`);

  const freshImage = await request(app).get(fresh.body.url).expect(200);
  assert.deepEqual(
    [...freshImage.body.subarray(0, 8)],
    [137, 80, 78, 71, 13, 10, 26, 10],
  );
});

test("verification challenges are rasterised and avoid ambiguous characters", () => {
  for (let index = 0; index < 100; index += 1) {
    assert.match(generateCode(), /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{5}$/);
  }

  const png = buildImage("7K9PM");
  assert.deepEqual(
    [...png.subarray(0, 8)],
    [137, 80, 78, 71, 13, 10, 26, 10],
  );
  const raw = png.toString("latin1");
  assert.ok(!raw.includes("<text"));
  assert.ok(!raw.includes("7K9PM"));
});

test("login requires a matching CSRF token", async () => {
  const response = await request(app)
    .post("/auth/login")
    .type("form")
    .send({
      email: "first@example.test",
      password: "correct horse battery",
      _csrf: "not-the-token",
    })
    .expect(403);
  assert.match(response.text, /session expired/i);
});

test("signed-in users are redirected away from auth pages", async () => {
  const client = request.agent(app);
  const page = await openLogin(client);
  await client
    .post("/auth/login")
    .type("form")
    .send({
      email: "first@example.test",
      password: "correct horse battery",
      _csrf: page.csrf,
      captcha_id: page.captchaId,
      captcha: solveCaptcha(page.captchaId),
    })
    .expect(302);

  const login = await client.get("/login").redirects(0).expect(302);
  assert.equal(login.headers.location, "/app");
  const register = await client.get("/register").redirects(0).expect(302);
  assert.equal(register.headers.location, "/app");
});
