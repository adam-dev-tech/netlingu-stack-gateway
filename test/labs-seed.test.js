const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const { createDatabase } = require("../src/db");

function seedLegacyDatabase(directory) {
  const db = new DatabaseSync(path.join(directory, "netlingu.db"));
  db.exec(`
    CREATE TABLE settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE labs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      topic TEXT NOT NULL DEFAULT '',
      difficulty TEXT NOT NULL DEFAULT 'beginner',
      description TEXT NOT NULL DEFAULT '',
      objectives TEXT NOT NULL DEFAULT '[]',
      steps TEXT NOT NULL DEFAULT '[]',
      visibility TEXT NOT NULL DEFAULT 'public',
      source TEXT NOT NULL DEFAULT 'manual',
      created_at INTEGER NOT NULL
    );
  `);
  db.prepare(
    "INSERT INTO settings (key, value) VALUES ('seed_version', '2')",
  ).run();
  db.prepare(
    `INSERT INTO labs (title, topic, difficulty, description, objectives, steps, visibility, source, created_at)
     VALUES (?, 'Routing', 'beginner', 'Legacy description', '[]', '[]', 'public', 'seed', ?)`,
  ).run("Static routing between two routers", Date.now());
  db.close();
}

test("lab schema upgrades in place and seeds the vendor CLI curriculum", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "nsg-lab-migrate-"));
  try {
    seedLegacyDatabase(directory);
    let db = createDatabase(directory);
    const columns = new Set(
      db.prepare("PRAGMA table_info(labs)").all().map((row) => row.name),
    );
    for (const column of [
      "vendor",
      "estimated_minutes",
      "cli",
      "verification",
    ]) {
      assert.ok(columns.has(column), `expected labs.${column}`);
    }

    const labs = db
      .prepare(
        "SELECT title, vendor, estimated_minutes, cli, verification FROM labs ORDER BY id",
      )
      .all();
    assert.ok(labs.length >= 10, "migration adds the missing curriculum labs");
    const migrated = labs.find(
      (lab) => lab.title === "Static routing between two routers",
    );
    assert.equal(migrated.vendor, "both");
    assert.ok(migrated.estimated_minutes > 0);
    assert.ok(JSON.parse(migrated.cli).cisco.length > 0);
    assert.ok(JSON.parse(migrated.verification).mikrotik.length > 0);
    assert.equal(
      db.prepare("SELECT value FROM settings WHERE key = 'seed_version'").get()
        .value,
      "4",
    );
    db.close();

    db = createDatabase(directory);
    assert.equal(
      db.prepare("SELECT count(*) AS n FROM labs").get().n,
      labs.length,
      "re-running the migration does not duplicate labs",
    );
    db.close();
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
