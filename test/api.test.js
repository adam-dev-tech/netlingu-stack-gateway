const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const request = require("supertest");

const { createApp, shouldSkipRateLimit } = require("../src/app");

let app;
let db;
let dataDir;
let agent;
let csrfToken;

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
    devLogin: true,
    adminEmails: ["admin@local.test"],
    uploadLimitBytes: 5 * 1024 * 1024,
    google: {
      clientId: "",
      clientSecret: "",
      redirectUri: "http://localhost:3000/auth/google/callback",
    },
    googleConfigured: false,
  };
}

function assertAppearanceControl(markup) {
  assert.match(markup, /data-appearance-option="light"/);
  assert.match(markup, /data-appearance-option="dark"/);
  assert.match(markup, /data-appearance-option="auto"/);
  assert.match(markup, /aria-label="Use light theme"/);
  assert.match(markup, /aria-label="Use dark theme"/);
  assert.match(markup, /aria-label="Use automatic theme"/);
  assert.match(markup, /data-language-option="en"/);
  assert.match(markup, /aria-label="Switch to English"/);
  assert.match(markup, /data-language-option="id"/);
  assert.match(markup, /aria-label="Switch to Indonesian"/);
  assert.ok(
    markup.indexOf("/js/appearance.js") < markup.indexOf("/styles.css"),
    "appearance bootstrap runs before stylesheets",
  );
}

async function devLogin(client, email, name) {
  const loginPage = await client.get("/login").expect(200);
  const cookies = loginPage.headers["set-cookie"] || [];
  const csrfCookie = cookies
    .map((cookie) => cookie.split(";")[0])
    .find((cookie) => cookie.startsWith("nsg_csrf="));
  assert.ok(csrfCookie, "landing page issues a CSRF cookie");
  const csrf = decodeURIComponent(csrfCookie.split("=")[1]);
  await client
    .post("/auth/dev")
    .set("Cookie", csrfCookie)
    .type("form")
    .send({ email, name, _csrf: csrf })
    .expect(302);
  const me = await client.get("/api/me").expect(200);
  return { user: me.body.user, csrfToken: me.body.csrfToken };
}

before(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "nsg-test-"));
  const config = testConfig(dataDir);
  const created = createApp({ config });
  app = created.app;
  db = created.db;
  agent = request.agent(app);
});

after(() => {
  try {
    db.close();
  } catch {
    // ignore
  }
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test("health endpoint responds", async () => {
  const response = await request(app).get("/health").expect(200);
  assert.deepEqual(response.body, { status: "ok" });
});

test("unauthenticated API requests are rejected", async () => {
  const response = await request(app).get("/api/dashboard").expect(401);
  assert.match(response.body.error, /sign in/i);
});

test("guests read public content but cannot write progress", async () => {
  const client = request.agent(app);

  const me = await client.get("/api/me").expect(200);
  assert.equal(me.body.user.guest, true);
  assert.equal(me.body.user.id, 0);

  const shell = await client.get("/app").expect(200);
  assert.match(shell.text, /Guest/);
  assert.match(shell.text, /Progress saved in this browser/);

  await client.get("/api/decks").expect(200);
  await client.get("/api/review/cards").expect(200);
  await client.get("/api/labs").expect(200);
  await client.get("/api/paths").expect(200);
  await client.get("/api/projects").expect(200);
  await client.get("/api/scenarios").expect(200);
  await client.get("/api/library").expect(200);

  const quizzes = await client.get("/api/quizzes").expect(200);
  const quiz = quizzes.body.quizzes.find((entry) => entry.question_count > 0);
  assert.ok(quiz, "a seeded quiz is available to guests");
  const study = await client.get(`/api/quizzes/${quiz.id}/study`).expect(200);
  assert.ok(study.body.questions.length > 0);
  assert.ok(
    study.body.questions.every((question) => Number.isInteger(question.correctIndex)),
    "study endpoint exposes answers for local scoring",
  );

  // Account-only progress stays locked.
  await client.get("/api/notes").expect(401);
  await client.get("/api/dashboard").expect(401);
  await client.get("/api/review/queue").expect(401);
  await client.post(`/api/quizzes/${quiz.id}/attempts`).expect(401);
  await client
    .put("/api/labs/1/progress")
    .send({ status: "completed" })
    .expect(401);
  await client
    .post("/api/paths/ccna/lessons/whatever/progress")
    .send({ completed: true })
    .expect(401);
});

test("stale session cookies are cleared without failing the request", async () => {
  const response = await request(app)
    .get("/")
    .set("Cookie", "nsg_session=stale-session-token")
    .expect(200);
  assert.ok(
    (response.headers["set-cookie"] || []).some((cookie) =>
      cookie.startsWith("nsg_session=;"),
    ),
  );
});

test("development login creates an admin session", async () => {
  const result = await devLogin(agent, "admin@local.test", "Local Admin");
  assert.equal(result.user.email, "admin@local.test");
  assert.equal(result.user.role, "admin");
  csrfToken = result.csrfToken;
  assert.ok(csrfToken);
});

test("developer sign-in is on its own page and always uses the local admin", async () => {
  const client = request.agent(app);
  const landing = await client.get("/").expect(200);
  assert.doesNotMatch(landing.text, /action="\/auth\/dev"/);
  const loginPage = await client.get("/login").expect(200);
  assert.match(loginPage.text, /Developer access/);
  assert.match(loginPage.text, /admin@local\.test/);
  assert.match(loginPage.text, /Passwordless/);
  assert.match(loginPage.text, /href="\/dev-login"/);
  assert.doesNotMatch(loginPage.text, /action="\/auth\/dev-admin"/);
  const page = await client.get("/dev-login").expect(200);
  assert.match(page.text, /Developer sign-in/);
  assert.match(page.text, /action="\/auth\/dev-admin"/);
  assert.match(page.text, /name="robots" content="noindex, nofollow"/);

  const csrfMatch = /name="_csrf" value="([^"]+)"/.exec(page.text);
  assert.ok(csrfMatch);
  const csrf = csrfMatch[1];
  const csrfCookie = (loginPage.headers["set-cookie"] || [])
    .map((cookie) => cookie.split(";")[0])
    .find((cookie) => cookie.startsWith("nsg_csrf="));
  assert.ok(csrfCookie);

  const login = await client
    .post("/auth/dev-admin")
    .set("Cookie", csrfCookie)
    .type("form")
    .send({ email: "attacker@local.test", name: "Attacker", _csrf: csrf })
    .expect(302);
  assert.equal(login.headers.location, "/app");
  const me = await client.get("/api/me").expect(200);
  assert.equal(me.body.user.email, "admin@local.test");
  assert.equal(me.body.user.role, "admin");
});

test("app shell serves the offline IOS simulator", async () => {
  const shell = await agent.get("/app/simulator").expect(200);
  assert.match(shell.text, /href="\/app\/simulator"/);
  assert.match(shell.text, /Review &amp; Desk/);
  assert.match(shell.text, /Exams &amp; Quizzes/);
  assert.match(shell.text, /Labs &amp; Simulator/);
  assert.match(shell.text, /href="\/app\/notes"/);
  assert.match(shell.text, /href="\/app\/projects"/);
  assert.match(shell.text, /href="\/app\/scenarios"/);
  assert.match(shell.text, /href="\/app\/library"/);
  assertAppearanceControl(shell.text);
  await agent.get("/js/appearance.js").expect(200);
  await agent.get("/js/ios-simulator.js").expect(200);
  await agent.get("/js/routeros-simulator.js").expect(200);
  await agent.get("/js/views/simulator.js").expect(200);
  await agent.get("/js/views/labs.js").expect(200);
});

test("dashboard returns seeded study statistics", async () => {
  const response = await agent.get("/api/dashboard").expect(200);
  assert.ok(response.body.stats);
  assert.ok(response.body.stats.dueCards >= 26);
  assert.ok(Number.isInteger(response.body.streak));
  assert.ok(Array.isArray(response.body.recent));
});

test("seeded decks are listed and cards can be managed", async () => {
  const list = await agent.get("/api/decks").expect(200);
  assert.ok(list.body.decks.length >= 1);
  const seeded = list.body.decks.find((deck) => deck.name === "Networking Foundations");
  assert.ok(seeded);
  assert.equal(seeded.visibility, "public");
  assert.equal(seeded.card_count, 26);

  const created = await agent
    .post("/api/decks")
    .set("x-csrf-token", csrfToken)
    .send({ name: "Private Test Deck", description: "for tests" })
    .expect(201);
  assert.ok(created.body.id);

  const card = await agent
    .post(`/api/decks/${created.body.id}/cards`)
    .set("x-csrf-token", csrfToken)
    .send({ front: "What is a broadcast domain?", back: "A set of hosts reached by one broadcast.", tags: "switching" })
    .expect(201);
  assert.ok(card.body.id);

  const detail = await agent.get(`/api/decks/${created.body.id}/cards`).expect(200);
  assert.equal(detail.body.cards.length, 1);
  assert.equal(detail.body.cards[0].front, "What is a broadcast domain?");

  await agent
    .patch(`/api/cards/${card.body.id}`)
    .set("x-csrf-token", csrfToken)
    .send({ front: "What is a VLAN?" })
    .expect(200);

  await agent
    .delete(`/api/cards/${card.body.id}`)
    .set("x-csrf-token", csrfToken)
    .expect(200);
});

test("mutations require a valid CSRF token", async () => {
  const response = await agent
    .post("/api/decks")
    .send({ name: "No CSRF" })
    .expect(403);
  assert.match(response.body.error, /csrf/i);
});

test("review queue serves cards and records a rating", async () => {
  const queue = await agent.get("/api/review/queue?limit=5").expect(200);
  assert.ok(queue.body.cards.length > 0);
  assert.ok(queue.body.dueTotal > 0);
  const card = queue.body.cards[0];

  const rated = await agent
    .post(`/api/review/${card.id}`)
    .set("x-csrf-token", csrfToken)
    .send({ rating: 2 })
    .expect(200);
  assert.equal(rated.body.interval_days, 1);
  assert.ok(rated.body.due_at > Date.now());

  const dashboard = await agent.get("/api/dashboard").expect(200);
  assert.ok(dashboard.body.stats.reviewedToday >= 1);
});

test("seeded quiz bank contains at least 30 questions", async () => {
  const list = await agent.get("/api/quizzes").expect(200);
  const total = list.body.quizzes.reduce(
    (sum, quiz) => sum + quiz.question_count,
    0,
  );
  assert.ok(total >= 30, `expected at least 30 seeded questions, got ${total}`);
  assert.ok(list.body.quizzes.length >= 3, "expected the three seeded checkpoints");
  for (const quiz of list.body.quizzes) {
    assert.ok(
      quiz.question_count >= 10,
      `${quiz.title} should have at least 10 questions`,
    );
  }
});

test("quiz attempts are scored and explained", async () => {
  const list = await agent.get("/api/quizzes").expect(200);
  const quiz = list.body.quizzes[0];
  assert.ok(quiz);

  const attempt = await agent
    .post(`/api/quizzes/${quiz.id}/attempts`)
    .set("x-csrf-token", csrfToken)
    .send({})
    .expect(201);
  assert.equal(attempt.body.questions.length, quiz.question_count);

  const answers = attempt.body.questions.map((question, index) => ({
    questionId: question.id,
    selectedIndex: index === 0 ? 0 : null,
  }));

  const result = await agent
    .post(`/api/quizzes/attempts/${attempt.body.attemptId}/submit`)
    .set("x-csrf-token", csrfToken)
    .send({ answers })
    .expect(200);

  assert.equal(result.body.attempt.total, quiz.question_count);
  assert.ok(result.body.questions.every((question) => typeof question.correct === "boolean"));
  assert.ok(result.body.questions.some((question) => question.explanation !== undefined));

  const fetched = await agent
    .get(`/api/quizzes/attempts/${attempt.body.attemptId}`)
    .expect(200);
  assert.equal(fetched.body.attempt.id, result.body.attempt.id);
});

test("lab progress can be updated", async () => {
  const list = await agent.get("/api/labs").expect(200);
  assert.ok(list.body.labs.length >= 10, "expected at least ten seeded labs");
  const lab = list.body.labs[0];
  assert.ok(lab);
  assert.ok(Array.isArray(lab.objectives));
  assert.ok(lab.cli && typeof lab.cli === "object");
  assert.ok(lab.verification && typeof lab.verification === "object");
  assert.ok(["cisco", "mikrotik", "both"].includes(lab.vendor));
  assert.ok(Number.isInteger(lab.estimated_minutes));
  for (const seeded of list.body.labs) {
    const commands = ["cisco", "mikrotik"].flatMap((vendor) =>
      (seeded.cli[vendor] || []).flatMap((group) => group.commands || []),
    );
    assert.ok(commands.length > 0, `${seeded.title} should ship CLI commands`);
  }

  const ciscoOnly = await agent.get("/api/labs?vendor=cisco").expect(200);
  assert.ok(ciscoOnly.body.labs.length > 0);
  assert.ok(
    ciscoOnly.body.labs.every((item) =>
      ["cisco", "both"].includes(item.vendor),
    ),
  );
  const mikrotikOnly = await agent.get("/api/labs?vendor=mikrotik").expect(200);
  assert.ok(mikrotikOnly.body.labs.length > 0);
  assert.ok(
    mikrotikOnly.body.labs.every((item) =>
      ["mikrotik", "both"].includes(item.vendor),
    ),
  );
  await agent.get("/api/labs?vendor=juniper").expect(400);

  const updated = await agent
    .put(`/api/labs/${lab.id}/progress`)
    .set("x-csrf-token", csrfToken)
    .send({ status: "in_progress", notes: "Configured R1 and R2." })
    .expect(200);
  assert.equal(updated.body.status, "in_progress");

  const detail = await agent.get(`/api/labs/${lab.id}`).expect(200);
  assert.equal(detail.body.progress.status, "in_progress");
  assert.match(detail.body.progress.notes, /R1/);
  assert.ok(detail.body.lab.cli.cisco || detail.body.lab.cli.mikrotik);
});

test("library search finds seeded text and serves pages", async () => {
  const list = await agent.get("/api/library").expect(200);
  assert.ok(list.body.documents.length >= 1);
  const doc = list.body.documents[0];

  const search = await agent
    .get("/api/library/search?q=subnet")
    .expect(200);
  assert.ok(search.body.results.length >= 1);

  const detail = await agent.get(`/api/library/${doc.id}`).expect(200);
  assert.ok(detail.body.page.text.length > 0);

  const page = await agent
    .get(`/api/library/${doc.id}/pages/1`)
    .expect(200);
  assert.equal(page.body.pageNo, 1);

  await agent.get(`/api/library/${doc.id}/file`).expect(200);
});

test("notes support create, update, list, and delete", async () => {
  const created = await agent
    .post("/api/notes")
    .set("x-csrf-token", csrfToken)
    .send({ title: "OSPF states", topic: "routing", body: "Down, Init, 2-Way, ExStart, Exchange, Loading, Full" })
    .expect(201);
  const noteId = created.body.note.id;

  const updated = await agent
    .patch(`/api/notes/${noteId}`)
    .set("x-csrf-token", csrfToken)
    .send({ body: "Updated body" })
    .expect(200);
  assert.equal(updated.body.note.body, "Updated body");

  const list = await agent.get("/api/notes").expect(200);
  assert.ok(list.body.notes.some((note) => note.id === noteId));

  await agent
    .delete(`/api/notes/${noteId}`)
    .set("x-csrf-token", csrfToken)
    .expect(200);

  const after = await agent.get("/api/notes").expect(200);
  assert.ok(!after.body.notes.some((note) => note.id === noteId));
});

test("admin can review content and change visibility", async () => {
  const overview = await agent.get("/api/admin/overview").expect(200);
  assert.ok(overview.body.users >= 1);
  assert.ok(overview.body.cards >= 26);

  const content = await agent.get("/api/admin/content").expect(200);
  const deck = content.body.decks.find((item) => item.name === "Networking Foundations");
  assert.ok(deck);

  await agent
    .patch(`/api/admin/content/decks/${deck.id}`)
    .set("x-csrf-token", csrfToken)
    .send({ visibility: "admin" })
    .expect(200);

  const users = await agent.get("/api/admin/users").expect(200);
  assert.ok(users.body.users.length >= 1);

  // Restore the seeded deck to public for the access-control check below.
  await agent
    .patch(`/api/admin/content/decks/${deck.id}`)
    .set("x-csrf-token", csrfToken)
    .send({ visibility: "public" })
    .expect(200);
});

test("normal users cannot see admin-only content", async () => {
  const content = await agent.get("/api/admin/content").expect(200);
  const deck = content.body.decks.find((item) => item.name === "Networking Foundations");
  await agent
    .patch(`/api/admin/content/decks/${deck.id}`)
    .set("x-csrf-token", csrfToken)
    .send({ visibility: "admin" })
    .expect(200);

  const userAgent = request.agent(app);
  const session = await devLogin(userAgent, "student@local.test", "Student");
  assert.equal(session.user.role, "user");

  const list = await userAgent.get("/api/decks").expect(200);
  assert.ok(!list.body.decks.some((item) => item.id === deck.id));
  assert.ok(!list.body.decks.some((item) => item.visibility === "admin"));

  await userAgent.get("/api/admin/overview").expect(403);

  await agent
    .patch(`/api/admin/content/decks/${deck.id}`)
    .set("x-csrf-token", csrfToken)
    .send({ visibility: "public" })
    .expect(200);
});

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForImport(importId) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const list = await agent.get("/api/admin/imports").expect(200);
    const job = list.body.imports.find((item) => item.id === importId);
    if (job && ["completed", "failed"].includes(job.status)) return job;
    await wait(100);
  }
  throw new Error("Import did not settle in time");
}

test("structured JSON imports are queued, processed, and admin-only", async () => {
  const payload = {
    decks: [
      {
        name: "Imported Test Deck",
        description: "from a test bundle",
        cards: [
          { front: "Imported question one?", back: "Imported answer one." },
          { front: "Imported question two?", back: "Imported answer two." },
        ],
      },
    ],
    quizzes: [
      {
        title: "Imported Test Quiz",
        questions: [
          {
            prompt: "Which one is imported?",
            choices: ["This one", "Not this one"],
            correctIndex: 0,
            explanation: "The test bundle says so.",
          },
        ],
      },
    ],
    labs: [
      {
        title: "Imported Test Lab",
        topic: "Testing",
        vendor: "mikrotik",
        estimatedMinutes: 45,
        objectives: ["Prove the importer works"],
        steps: ["Upload a JSON bundle"],
        cli: {
          mikrotik: [
            {
              label: "RouterOS setup",
              commands: ["/ip address print", "/ip route print"],
            },
          ],
        },
        verification: {
          mikrotik: ["/ping 10.0.0.1 count=4"],
        },
      },
    ],
  };

  const queued = await agent
    .post("/api/admin/import")
    .set("x-csrf-token", csrfToken)
    .field("kind", "json")
    .field("visibility", "admin")
    .field("title", "Test bundle")
    .attach("file", Buffer.from(JSON.stringify(payload)), "bundle.json")
    .expect(202);

  const job = await waitForImport(queued.body.importId);
  assert.equal(job.status, "completed", job.message);
  assert.equal(job.result.decks, 1);
  assert.equal(job.result.cards, 2);
  assert.equal(job.result.quizzes, 1);
  assert.equal(job.result.questions, 1);
  assert.equal(job.result.labs, 1);

  const importedLabs = await agent.get("/api/labs").expect(200);
  const importedLab = importedLabs.body.labs.find(
    (item) => item.title === "Imported Test Lab",
  );
  assert.ok(importedLab, "imported lab is listed for the admin");
  assert.equal(importedLab.vendor, "mikrotik");
  assert.equal(importedLab.estimated_minutes, 45);
  assert.equal(importedLab.cli.mikrotik[0].commands.length, 2);
  assert.deepEqual(importedLab.verification.mikrotik, [
    "/ping 10.0.0.1 count=4",
  ]);

  const content = await agent.get("/api/admin/content").expect(200);
  const importedDeck = content.body.decks.find((item) => item.name === "Imported Test Deck");
  assert.ok(importedDeck);
  assert.equal(importedDeck.visibility, "admin");

  const studentAgent = request.agent(app);
  await devLogin(studentAgent, "student@local.test", "Student");
  const studentDecks = await studentAgent.get("/api/decks").expect(200);
  assert.ok(!studentDecks.body.decks.some((item) => item.name === "Imported Test Deck"));
});

test("auto-draft generates admin-only draft cards from a document", async () => {
  const content = await agent.get("/api/admin/content").expect(200);
  const document = content.body.documents.find((item) =>
    /Subnetting/i.test(item.title),
  );
  assert.ok(document, "seeded document exists");

  const drafted = await agent
    .post("/api/admin/auto-draft")
    .set("x-csrf-token", csrfToken)
    .send({ documentId: document.id, limit: 10 })
    .expect(201);

  assert.ok(drafted.body.cards >= 1);
  assert.ok(drafted.body.deckId);

  const after = await agent.get("/api/admin/content").expect(200);
  const deck = after.body.decks.find((item) => item.id === drafted.body.deckId);
  assert.ok(deck);
  assert.equal(deck.visibility, "admin");
  assert.equal(deck.source, "auto-draft");
  assert.ok(deck.draft_count >= 1);
});

test("learning paths expose Markdown lessons and per-user completion", async () => {
  const list = await agent.get("/api/paths").expect(200);
  assert.equal(list.body.paths.length, 3);
  const ccna = list.body.paths.find((item) => item.slug === "ccna");
  assert.ok(ccna);
  assert.equal(ccna.completedCount, 0);
  assert.equal(ccna.percent, 0);
  assert.ok(ccna.lessonCount >= 8);
  assert.ok(ccna.nextLesson);

  const detail = await agent.get("/api/paths/ccna").expect(200);
  assert.equal(detail.body.path.lessons.length, ccna.lessonCount);
  assert.ok(detail.body.path.totalMinutes > 0);
  assert.ok(detail.body.path.lessons.every((lesson) => !lesson.completed));

  const lesson = await agent
    .get("/api/paths/ccna/lessons/how-networks-move-data")
    .expect(200);
  assert.match(lesson.body.lesson.html, /<h2/);
  assert.ok(lesson.body.lesson.raw.length > 100);
  assert.ok(Array.isArray(lesson.body.lesson.headings));
  assert.ok(lesson.body.lesson.headings.length > 0);
  assert.equal(lesson.body.lesson.completed, false);

  const indonesianPath = await agent
    .get("/api/paths/ccna")
    .set("Accept-Language", "id-ID")
    .expect(200);
  assert.equal(
    indonesianPath.body.path.title,
    "Cisco CCNA: Menghubungkan, Merutekan, dan Mengamankan Jaringan",
  );
  const indonesianLesson = await agent
    .get("/api/paths/ccna/lessons/how-networks-move-data")
    .set("Accept-Language", "id")
    .expect(200);
  assert.match(indonesianLesson.body.lesson.html, /Cara Jaringan Mengirimkan Data/);
  assert.match(indonesianLesson.body.lesson.html, /Dua komputer yang terhubung/);

  const completed = await agent
    .post("/api/paths/ccna/lessons/how-networks-move-data/progress")
    .set("x-csrf-token", csrfToken)
    .send({ completed: true })
    .expect(200);
  assert.equal(completed.body.completed, true);
  assert.equal(completed.body.completedCount, 1);
  assert.ok(completed.body.percent > 0);

  const revisited = await agent
    .get("/api/paths/ccna/lessons/how-networks-move-data")
    .expect(200);
  assert.equal(revisited.body.lesson.completed, true);
  assert.ok(revisited.body.percent > 0);

  const undone = await agent
    .post("/api/paths/ccna/lessons/how-networks-move-data/progress")
    .set("x-csrf-token", csrfToken)
    .send({ completed: false })
    .expect(200);
  assert.equal(undone.body.completed, false);
  assert.equal(undone.body.completedCount, 0);
  assert.equal(undone.body.percent, 0);

  await agent.get("/api/paths/does-not-exist").expect(404);
  await agent.get("/api/paths/ccna/lessons/nope").expect(404);
});

test("lesson progress is isolated per user", async () => {
  const studentAgent = request.agent(app);
  await devLogin(studentAgent, "paths-student@local.test", "Paths Student");

  await agent
    .post("/api/paths/ccna/lessons/ipv4-addressing/progress")
    .set("x-csrf-token", csrfToken)
    .send({ completed: true })
    .expect(200);

  const adminView = await studentAgent.get("/api/paths/ccna").expect(200);
  assert.equal(adminView.body.path.completedCount, 0);
  assert.equal(adminView.body.path.percent, 0);

  const studentLesson = await studentAgent
    .get("/api/paths/ccna/lessons/ipv4-addressing")
    .expect(200);
  assert.equal(studentLesson.body.lesson.completed, false);

  await agent
    .post("/api/paths/ccna/lessons/ipv4-addressing/progress")
    .set("x-csrf-token", csrfToken)
    .send({ completed: false })
    .expect(200);
});

test("projects track checklist progress", async () => {
  const list = await agent.get("/api/projects").expect(200);
  assert.equal(list.body.projects.length, 4);
  const summary = list.body.projects.find(
    (item) => item.slug === "branch-office-build",
  );
  assert.ok(summary);
  assert.ok(summary.taskCount >= 1);
  assert.equal(summary.checkedCount, 0);
  assert.equal(summary.percent, 0);
  assert.equal(summary.completed, false);

  const detail = await agent
    .get("/api/projects/branch-office-build")
    .expect(200);
  assert.match(detail.body.project.html, /md-task/);
  assert.ok(detail.body.project.raw.length > 100);
  assert.ok(detail.body.project.taskCount >= 1);

  const total = detail.body.project.taskCount;
  const all = Array.from({ length: total }, (_, index) => index);
  const saved = await agent
    .post("/api/projects/branch-office-build/progress")
    .set("x-csrf-token", csrfToken)
    .send({ checked: all })
    .expect(200);
  assert.deepEqual(saved.body.checked, all);
  assert.equal(saved.body.percent, 100);
  assert.equal(saved.body.completed, true);

  const partial = await agent
    .post("/api/projects/branch-office-build/progress")
    .set("x-csrf-token", csrfToken)
    .send({ checked: [0, 0, 1, -4, 9999] })
    .expect(200);
  assert.deepEqual(partial.body.checked, [0, 1]);
  assert.equal(partial.body.completed, false);

  const cleared = await agent
    .post("/api/projects/branch-office-build/progress")
    .set("x-csrf-token", csrfToken)
    .send({ checked: [] })
    .expect(200);
  assert.equal(cleared.body.percent, 0);
  assert.equal(cleared.body.completed, false);

  await agent.get("/api/projects/not-a-project").expect(404);
});

test("scenarios log attempts and keep a solved outcome", async () => {
  const list = await agent.get("/api/scenarios").expect(200);
  assert.equal(list.body.scenarios.length, 4);
  const scenario = list.body.scenarios.find(
    (item) => item.slug === "native-vlan-mismatch",
  );
  assert.ok(scenario);
  assert.equal(scenario.attempts, 0);
  assert.equal(scenario.solved, false);

  const detail = await agent
    .get("/api/scenarios/native-vlan-mismatch")
    .expect(200);
  assert.match(detail.body.scenario.html, /<h2/);
  assert.ok(detail.body.scenario.raw.length > 100);

  const first = await agent
    .post("/api/scenarios/native-vlan-mismatch/progress")
    .set("x-csrf-token", csrfToken)
    .send({ solved: false })
    .expect(200);
  assert.equal(first.body.solved, false);
  assert.equal(first.body.attempts, 1);

  const solved = await agent
    .post("/api/scenarios/native-vlan-mismatch/progress")
    .set("x-csrf-token", csrfToken)
    .send({ solved: true })
    .expect(200);
  assert.equal(solved.body.solved, true);
  assert.equal(solved.body.attempts, 2);

  const later = await agent
    .post("/api/scenarios/native-vlan-mismatch/progress")
    .set("x-csrf-token", csrfToken)
    .send({ solved: false })
    .expect(200);
  assert.equal(later.body.solved, true, "a later attempt must not un-solve");
  assert.equal(later.body.attempts, 3);

  await agent.get("/api/scenarios/not-a-scenario").expect(404);
});

test("practice exams are timed and carry 30 questions", async () => {
  const list = await agent.get("/api/quizzes").expect(200);
  const exams = list.body.quizzes.filter((quiz) => quiz.mode === "exam");
  assert.ok(exams.length >= 2, "expected CCNA and MTCNA practice exams");
  for (const exam of exams) {
    assert.equal(exam.question_count, 30, `${exam.title} should have 30 questions`);
    assert.ok(exam.timed_minutes >= 30, `${exam.title} should be timed`);
    assert.equal(exam.visibility, "public");
  }

  const exam = exams[0];
  const started = await agent
    .post(`/api/quizzes/${exam.id}/attempts`)
    .set("x-csrf-token", csrfToken)
    .send({})
    .expect(201);
  assert.equal(started.body.quiz.mode, "exam");
  assert.equal(started.body.quiz.timedMinutes, exam.timed_minutes);
  assert.equal(started.body.questions.length, 30);
  assert.ok(started.body.startedAt > 0);
  assert.equal(
    started.body.deadlineAt - started.body.startedAt,
    exam.timed_minutes * 60 * 1000,
  );
  assert.ok(
    started.body.questions.every(
      (question) =>
        !Object.prototype.hasOwnProperty.call(question, "correctIndex"),
    ),
    "the running exam must not reveal correct answers",
  );

  const answers = started.body.questions.map((question) => ({
    questionId: question.id,
    selectedIndex: 0,
  }));
  const result = await agent
    .post(`/api/quizzes/attempts/${started.body.attemptId}/submit`)
    .set("x-csrf-token", csrfToken)
    .send({ answers })
    .expect(200);
  assert.equal(result.body.attempt.total, 30);
  assert.equal(result.body.attempt.timedMinutes, exam.timed_minutes);
  assert.equal(result.body.attempt.overtime, false);
  assert.equal(result.body.attempt.completed_at, result.body.attempt.completedAt);
  assert.ok(result.body.attempt.completed_at > 0);
});

test("exam submissions past the deadline are flagged as overtime", async () => {
  const list = await agent.get("/api/quizzes").expect(200);
  const exam = list.body.quizzes.find((quiz) => quiz.mode === "exam");
  assert.ok(exam);

  const started = await agent
    .post(`/api/quizzes/${exam.id}/attempts`)
    .set("x-csrf-token", csrfToken)
    .send({})
    .expect(201);

  const staleStart =
    Date.now() - (exam.timed_minutes + 5) * 60 * 1000;
  db.prepare("UPDATE quiz_attempts SET started_at = ? WHERE id = ?").run(
    staleStart,
    started.body.attemptId,
  );

  const result = await agent
    .post(`/api/quizzes/attempts/${started.body.attemptId}/submit`)
    .set("x-csrf-token", csrfToken)
    .send({ answers: [] })
    .expect(200);
  assert.equal(result.body.attempt.overtime, true);
  assert.equal(result.body.attempt.timedMinutes, exam.timed_minutes);

  const fetched = await agent
    .get(`/api/quizzes/attempts/${started.body.attemptId}`)
    .expect(200);
  assert.equal(fetched.body.attempt.overtime, true);
});

test("app shell loads catalogue design and interactive walkthrough assets", async () => {
  const client = request.agent(app);
  await devLogin(client, "admin@local.test", "Local Admin");
  const shell = await client.get("/app").expect(200);

  assert.match(shell.text, /\/netlingu-catalog\.css/);
  assert.match(shell.text, /\/js\/app-walkthrough\.js/);
  await client.get("/netlingu-catalog.css").expect(200);
  await client.get("/js/app-walkthrough.js").expect(200);

  const libraryView = fs.readFileSync(
    path.join(__dirname, "../public/js/views/library.js"),
    "utf8",
  );
  assert.match(libraryView, /data-reader-walkthrough/);
  assert.match(libraryView, /Reader walkthrough/);

  const explainer = fs.readFileSync(
    path.join(__dirname, "../public/js/lesson-explainer.js"),
    "utf8",
  );
  assert.match(explainer, /lesson-explainer/);
  assert.match(explainer, /data-explainer-step/);
});

test("public landing, pricing, and legal pages render", async () => {
  const landing = await request(app).get("/").expect(200);
  assertAppearanceControl(landing.text);
  assert.match(landing.text, /Guided learning paths/);
  assert.match(landing.text, /Timed practice exams/);
  assert.match(landing.text, /learning paths/);
  assert.doesNotMatch(landing.text, /class="stats-band"/);
  assert.equal((landing.text.match(/data-feature-card/g) || []).length, 10);
  assert.equal((landing.text.match(/data-feature-slide/g) || []).length, 4);
  assert.match(landing.text, /data-feature-toggle/);
  assert.match(landing.text, /href="\/privacy"/);

  await request(app).get("/js/landing-features.js").expect(200);

  const pricing = await request(app).get("/pricing").expect(200);
  assertAppearanceControl(pricing.text);
  assert.match(pricing.text, /Study Pass/);
  assert.match(pricing.text, /Start studying free/);
  assert.match(pricing.text, /No payment details are collected/);

  for (const [path, heading] of [
    ["/privacy", "Privacy policy"],
    ["/terms", "Terms of use"],
    ["/refunds", "Refund policy"],
  ]) {
    const page = await request(app).get(path).expect(200);
    assertAppearanceControl(page.text);
    assert.match(page.text, new RegExp(heading));
    assert.match(page.text, /support@netlingu\.app/);
  }

  for (const path of ["/login", "/register"]) {
    const page = await request(app).get(path).expect(200);
    assertAppearanceControl(page.text);
  }

  const missing = await request(app).get("/not-a-route").expect(404);
  assertAppearanceControl(missing.text);
});

test("static assets and health checks do not consume the global rate limit", () => {
  const config = { env: "development" };
  const req = (method, path) => ({ method, path });
  assert.equal(shouldSkipRateLimit(req("GET", "/styles.css"), config), true);
  assert.equal(shouldSkipRateLimit(req("GET", "/js/main.js"), config), true);
  assert.equal(shouldSkipRateLimit(req("GET", "/theme-apple.css"), config), true);
  assert.equal(shouldSkipRateLimit(req("GET", "/favicon.png"), config), true);
  assert.equal(shouldSkipRateLimit(req("GET", "/health"), config), true);
  assert.equal(shouldSkipRateLimit(req("POST", "/styles.css"), config), false);
  assert.equal(shouldSkipRateLimit(req("GET", "/app/paths/ccna"), config), false);
  assert.equal(shouldSkipRateLimit(req("GET", "/api/dashboard"), config), false);
  assert.equal(shouldSkipRateLimit(req("GET", "/styles.css"), { env: "test" }), true);
});
