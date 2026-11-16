const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { DatabaseSync } = require("node:sqlite");
const AdmZip = require("adm-zip");

const { safeFilename, stripHtml } = require("./util");

const execFileAsync = promisify(execFile);
const VISIBILITIES = ["public", "private", "admin"];

function uniqueStoredName(originalName) {
  return `${Date.now()}-${safeFilename(originalName)}`;
}

function normalizePageText(text) {
  return String(text || "")
    .replace(/\u0000/g, "")
    .replace(/\r/g, "")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

async function extractPdfPages(filePath) {
  let stdout;
  try {
    const result = await execFileAsync(
      "pdftotext",
      ["-layout", "-enc", "UTF-8", filePath, "-"],
      { maxBuffer: 200 * 1024 * 1024 },
    );
    stdout = result.stdout;
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error("pdftotext is not installed on the server");
    }
    const detail = String(error.stderr || error.message || "").trim();
    throw new Error(`PDF text extraction failed${detail ? `: ${detail}` : ""}`);
  }
  const pages = String(stdout).split("\f");
  if (pages.length > 1 && pages[pages.length - 1].trim() === "") pages.pop();
  return pages.map(normalizePageText);
}

function insertFtsRow(db, title, text, documentId, pageNo) {
  db.prepare(
    "INSERT INTO document_fts (title, text, document_id, page_no) VALUES (?, ?, ?, ?)",
  ).run(title, text, documentId, pageNo);
}

function importPdf(db, config, job, sourcePath) {
  const title =
    job.title ||
    path.basename(job.filename, path.extname(job.filename)).slice(0, 200) ||
    "Imported PDF";
  const pagesPromise = extractPdfPages(sourcePath);
  return pagesPromise.then((pages) => {
    const storedName = uniqueStoredName(job.filename.endsWith(".pdf") ? job.filename : `${job.filename}.pdf`);
    const storedPath = path.join("library", storedName);
    const destination = path.join(config.libraryDir, storedName);
    fs.copyFileSync(sourcePath, destination);
    const stats = fs.statSync(destination);
    const timestamp = Date.now();

    db.exec("BEGIN");
    try {
      const result = db
        .prepare(
          `INSERT INTO documents
           (title, filename, stored_path, mime_type, size_bytes, page_count, visibility, uploaded_by, source, created_at)
           VALUES (?, ?, ?, 'application/pdf', ?, ?, ?, ?, 'upload', ?)`,
        )
        .run(
          title,
          job.filename,
          storedPath,
          stats.size,
          pages.length,
          job.visibility,
          job.created_by || null,
          timestamp,
        );
      const documentId = Number(result.lastInsertRowid);
      const insertPage = db.prepare(
        "INSERT INTO document_pages (document_id, page_no, text) VALUES (?, ?, ?)",
      );
      pages.forEach((text, index) => {
        insertPage.run(documentId, index + 1, text);
        insertFtsRow(db, title, text, documentId, index + 1);
      });
      db.exec("COMMIT");
      const textChars = pages.reduce((sum, page) => sum + page.length, 0);
      return {
        documentId,
        pages: pages.length,
        textChars,
        message:
          textChars < 100
            ? `${pages.length} pages stored, but almost no text was extracted. This may be a scanned PDF.`
            : `${pages.length} pages imported and indexed.`,
      };
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  });
}

function readAnkiDatabase(dbPath) {
  return new DatabaseSync(dbPath, { readOnly: true });
}

async function importApkg(db, config, job, sourcePath) {
  const zip = new AdmZip(sourcePath);
  const entry =
    zip.getEntry("collection.anki2") || zip.getEntry("collection.anki21");
  if (!entry) {
    throw new Error(
      "This .apkg has no collection.anki2/anki21 database (collection.anki21b is not supported yet)",
    );
  }

  const tempPath = path.join(
    config.uploadDir,
    `anki-${Date.now()}-${Math.random().toString(16).slice(2)}.db`,
  );
  fs.writeFileSync(tempPath, entry.getData());

  let ankiDb;
  try {
    ankiDb = readAnkiDatabase(tempPath);
    ankiDb.prepare("SELECT count(*) AS n FROM notes").get();
  } catch {
    try {
      ankiDb?.close();
    } catch {
      // ignore
    }
    let decompressed;
    try {
      const { decompress } = await import("fzstd");
      decompressed = Buffer.from(decompress(fs.readFileSync(tempPath)));
    } catch {
      fs.rmSync(tempPath, { force: true });
      throw new Error(
        "This .apkg uses an unsupported compressed database. Export from Anki with 'Support older Anki versions' enabled and try again.",
      );
    }
    fs.writeFileSync(tempPath, decompressed);
    ankiDb = readAnkiDatabase(tempPath);
  }

  try {
    let deckNames = {};
    try {
      const col = ankiDb.prepare("SELECT decks FROM col LIMIT 1").get();
      if (col && col.decks) deckNames = JSON.parse(col.decks);
    } catch {
      deckNames = {};
    }

    let rows;
    try {
      rows = ankiDb
        .prepare(
          `SELECT n.flds AS flds, n.tags AS tags, MIN(c.did) AS did
           FROM notes n LEFT JOIN cards c ON c.nid = n.id
           GROUP BY n.id
           ORDER BY n.id`,
        )
        .all();
    } catch {
      rows = ankiDb.prepare("SELECT flds, tags, NULL AS did FROM notes").all();
    }

    const groups = new Map();
    let skipped = 0;
    for (const row of rows) {
      if (groups.size >= 5000) break;
      const fields = String(row.flds || "").split("\x1f");
      const front = stripHtml(fields[0] || "").slice(0, 2000);
      const back = stripHtml(fields[1] || "").slice(0, 10000);
      if (!front) {
        skipped += 1;
        continue;
      }
      const rawDeck = row.did != null ? deckNames[String(row.did)] : null;
      const deckName =
        (rawDeck && rawDeck.name) ||
        job.title ||
        path.basename(job.filename, path.extname(job.filename));
      if (!groups.has(deckName)) groups.set(deckName, []);
      const tags = String(row.tags || "")
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 20)
        .join(",");
      groups.get(deckName).push({ front, back, tags });
    }

    const timestamp = Date.now();
    let deckCount = 0;
    let cardCount = 0;
    db.exec("BEGIN");
    try {
      for (const [name, cards] of groups) {
        if (cards.length === 0) continue;
        const deckResult = db
          .prepare(
            "INSERT INTO decks (owner_id, name, description, visibility, source, created_at) VALUES (NULL, ?, ?, ?, 'anki', ?)",
          )
          .run(
            String(name).slice(0, 120),
            `Imported from ${job.filename}`,
            job.visibility,
            timestamp,
          );
        const deckId = Number(deckResult.lastInsertRowid);
        const insertCard = db.prepare(
          "INSERT INTO cards (deck_id, front, back, tags, status, created_by, created_at) VALUES (?, ?, ?, ?, 'published', ?, ?)",
        );
        for (const card of cards) {
          insertCard.run(
            deckId,
            card.front,
            card.back,
            card.tags,
            job.created_by || null,
            timestamp,
          );
          cardCount += 1;
        }
        deckCount += 1;
      }
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }

    if (cardCount === 0) {
      throw new Error("No usable notes were found in this .apkg file");
    }

    return {
      decks: deckCount,
      cards: cardCount,
      skipped,
      message: `${cardCount} cards imported into ${deckCount} deck(s).`,
    };
  } finally {
    try {
      ankiDb.close();
    } catch {
      // ignore
    }
    fs.rmSync(tempPath, { force: true });
  }
}

function readJsonFile(filePath) {
  let raw;
  try {
    raw = fs.readFileSync(filePath, "utf8");
  } catch {
    throw new Error("Could not read the uploaded JSON file");
  }
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new Error("The uploaded file is not valid JSON");
  }
  if (!payload || typeof payload !== "object") {
    throw new Error("JSON content must be an object or array");
  }
  return payload;
}

function pickVisibility(value, fallback) {
  return VISIBILITIES.includes(value) ? value : fallback;
}

function sanitizeLabCli(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const cli = {};
  for (const vendor of ["cisco", "mikrotik"]) {
    const groups = Array.isArray(source[vendor]) ? source[vendor] : [];
    cli[vendor] = groups
      .slice(0, 12)
      .map((group) => {
        if (!group || typeof group !== "object") return null;
        const commands = Array.isArray(group.commands)
          ? group.commands
              .map((command) => String(command).slice(0, 500))
              .filter((command) => command.trim())
              .slice(0, 40)
          : [];
        if (!commands.length) return null;
        return {
          label: String(group.label || "").slice(0, 120),
          commands,
        };
      })
      .filter(Boolean);
  }
  return cli;
}

function sanitizeLabVerification(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const verification = {};
  for (const vendor of ["cisco", "mikrotik"]) {
    verification[vendor] = Array.isArray(source[vendor])
      ? source[vendor]
          .map((command) => String(command).slice(0, 500))
          .filter((command) => command.trim())
          .slice(0, 20)
      : [];
  }
  return verification;
}

function importJson(db, config, job, sourcePath) {
  const payload = readJsonFile(sourcePath);
  const timestamp = Date.now();
  const fallbackVisibility = pickVisibility(job.visibility, "admin");
  const result = { decks: 0, cards: 0, quizzes: 0, questions: 0, labs: 0 };
  let totalCards = 0;
  let totalQuestions = 0;

  db.exec("BEGIN");
  try {
    if (Array.isArray(payload.cards)) {
      payload.decks = [
        {
          name: job.title || "Imported deck",
          description: `Imported from ${job.filename}`,
          visibility: fallbackVisibility,
          cards: payload.cards,
        },
      ];
      delete payload.cards;
    }

    for (const deck of Array.isArray(payload.decks) ? payload.decks : []) {
      if (!deck || typeof deck.name !== "string" || !deck.name.trim()) continue;
      if (totalCards >= 5000) break;
      const deckResult = db
        .prepare(
          "INSERT INTO decks (owner_id, name, description, visibility, source, created_at) VALUES (?, ?, ?, ?, 'json', ?)",
        )
        .run(
          job.created_by || null,
          deck.name.trim().slice(0, 120),
          String(deck.description || "").slice(0, 1000),
          pickVisibility(deck.visibility, fallbackVisibility),
          timestamp,
        );
      const deckId = Number(deckResult.lastInsertRowid);
      result.decks += 1;
      const insertCard = db.prepare(
        "INSERT INTO cards (deck_id, front, back, tags, status, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      );
      for (const card of Array.isArray(deck.cards) ? deck.cards : []) {
        if (totalCards >= 5000) break;
        if (!card || typeof card.front !== "string" || !card.front.trim()) continue;
        insertCard.run(
          deckId,
          card.front.trim().slice(0, 2000),
          String(card.back || "").trim().slice(0, 10000),
          String(card.tags || "").trim().slice(0, 500),
          card.status === "draft" ? "draft" : "published",
          job.created_by || null,
          timestamp,
        );
        result.cards += 1;
        totalCards += 1;
      }
    }

    for (const quiz of Array.isArray(payload.quizzes) ? payload.quizzes : []) {
      if (!quiz || typeof quiz.title !== "string" || !quiz.title.trim()) continue;
      if (totalQuestions >= 2000) break;
      const quizResult = db
        .prepare(
          "INSERT INTO quizzes (owner_id, title, description, visibility, source, created_at) VALUES (?, ?, ?, ?, 'json', ?)",
        )
        .run(
          job.created_by || null,
          quiz.title.trim().slice(0, 160),
          String(quiz.description || "").slice(0, 1000),
          pickVisibility(quiz.visibility, fallbackVisibility),
          timestamp,
        );
      const quizId = Number(quizResult.lastInsertRowid);
      result.quizzes += 1;
      const insertQuestion = db.prepare(
        "INSERT INTO quiz_questions (quiz_id, prompt, choices, correct_index, explanation, tags, order_index) VALUES (?, ?, ?, ?, ?, ?, ?)",
      );
      let index = 0;
      for (const question of Array.isArray(quiz.questions) ? quiz.questions : []) {
        if (totalQuestions >= 2000) break;
        if (!question || typeof question.prompt !== "string" || !question.prompt.trim()) continue;
        const choices = Array.isArray(question.choices)
          ? question.choices
              .map((choice) => String(choice).trim())
              .filter(Boolean)
              .slice(0, 8)
          : [];
        if (choices.length < 2) continue;
        let correctIndex = Number(question.correctIndex ?? question.correct_index ?? 0);
        if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= choices.length) {
          correctIndex = 0;
        }
        insertQuestion.run(
          quizId,
          question.prompt.trim().slice(0, 2000),
          JSON.stringify(choices),
          correctIndex,
          String(question.explanation || "").slice(0, 2000),
          String(question.tags || "").slice(0, 500),
          index,
        );
        index += 1;
        result.questions += 1;
        totalQuestions += 1;
      }
    }

    for (const lab of Array.isArray(payload.labs) ? payload.labs : []) {
      if (!lab || typeof lab.title !== "string" || !lab.title.trim()) continue;
      const objectives = Array.isArray(lab.objectives)
        ? lab.objectives.map((item) => String(item)).slice(0, 30)
        : [];
      const steps = Array.isArray(lab.steps)
        ? lab.steps.map((item) => String(item)).slice(0, 50)
        : [];
      const minutes = Number(lab.estimatedMinutes ?? lab.estimated_minutes);
      db.prepare(
        `INSERT INTO labs
         (title, topic, difficulty, description, objectives, steps,
          vendor, estimated_minutes, cli, verification, visibility, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'json', ?)`,
      ).run(
        lab.title.trim().slice(0, 160),
        String(lab.topic || "").slice(0, 100),
        ["beginner", "intermediate", "advanced"].includes(lab.difficulty)
          ? lab.difficulty
          : "beginner",
        String(lab.description || "").slice(0, 4000),
        JSON.stringify(objectives),
        JSON.stringify(steps),
        ["cisco", "mikrotik", "both"].includes(lab.vendor) ? lab.vendor : "both",
        Number.isInteger(minutes) ? Math.max(5, Math.min(480, minutes)) : 30,
        JSON.stringify(sanitizeLabCli(lab.cli)),
        JSON.stringify(sanitizeLabVerification(lab.verification)),
        pickVisibility(lab.visibility, fallbackVisibility),
        timestamp,
      );
      result.labs += 1;
    }

    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  if (
    result.decks === 0 &&
    result.quizzes === 0 &&
    result.labs === 0
  ) {
    throw new Error(
      "No supported content found. Expected a decks, quizzes, or labs array.",
    );
  }

  return {
    ...result,
    message: `Imported ${result.decks} deck(s), ${result.cards} card(s), ${result.quizzes} quiz(es), ${result.questions} question(s), and ${result.labs} lab(s).`,
  };
}

async function processImport(db, config, importId) {
  const job = db.prepare("SELECT * FROM imports WHERE id = ?").get(importId);
  if (!job || job.status !== "queued") return null;
  db.prepare("UPDATE imports SET status = 'running' WHERE id = ?").run(importId);
  const sourcePath = path.join(config.uploadDir, path.basename(job.stored_name));

  try {
    if (!fs.existsSync(sourcePath)) {
      throw new Error("Uploaded file is missing");
    }
    let result;
    if (job.kind === "pdf") {
      result = await importPdf(db, config, job, sourcePath);
    } else if (job.kind === "apkg") {
      result = await importApkg(db, config, job, sourcePath);
    } else if (job.kind === "json") {
      result = importJson(db, config, job, sourcePath);
    } else {
      throw new Error("Unsupported import type");
    }

    db.prepare(
      "UPDATE imports SET status = 'completed', message = ?, result_json = ?, completed_at = ? WHERE id = ?",
    ).run(result.message, JSON.stringify(result), Date.now(), importId);
    if (job.kind !== "pdf") fs.rmSync(sourcePath, { force: true });
    return result;
  } catch (error) {
    db.prepare(
      "UPDATE imports SET status = 'failed', message = ?, completed_at = ? WHERE id = ?",
    ).run(String(error.message || error).slice(0, 1000), Date.now(), importId);
    return null;
  }
}

function draftCardsFromText(text, limit) {
  const normalized = String(text || "")
    .replace(/\s+/g, " ")
    .replace(/([.!?])\s+(?=[A-Z0-9])/g, "$1\n")
    .split("\n")
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 50 && sentence.length <= 260);

  const candidates = [];
  const seen = new Set();
  const patterns = [
    /^([A-Z][A-Za-z0-9][A-Za-z0-9 /()\-]{1,58}?)\s+(?:is|are)\s+(?:a|an|the)?\s*(.{20,200})$/,
    /^([A-Z][A-Za-z0-9 /()\-]{1,58}?)\s+(?:refers to|means)\s+(.{20,200})$/,
    /^([A-Z][A-Za-z0-9 /()\-]{1,58}?)\s*:\s*(.{20,200})$/,
  ];

  for (const sentence of normalized) {
    for (const pattern of patterns) {
      const match = sentence.match(pattern);
      if (!match) continue;
      const term = match[1].replace(/\s+/g, " ").trim();
      const definition = match[2].replace(/\s+/g, " ").trim();
      if (term.split(" ").length > 6) continue;
      if (definition.split(" ").length < 4) continue;
      const front = `What is ${term}?`;
      const key = front.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push({
        front,
        back: definition.endsWith(".") ? definition : `${definition}.`,
      });
      break;
    }
    if (candidates.length >= limit) break;
  }
  return candidates;
}

function autoDraft(db, documentId, deckName, limit, userId) {
  const document = db
    .prepare("SELECT * FROM documents WHERE id = ?")
    .get(documentId);
  if (!document) throw new Error("Document not found");
  const pages = db
    .prepare("SELECT text FROM document_pages WHERE document_id = ? ORDER BY page_no")
    .all(documentId);
  const text = pages.map((page) => page.text).join("\n");
  const cards = draftCardsFromText(text, limit);
  if (cards.length === 0) {
    throw new Error(
      "No definition-style sentences were found. Try a document with explanatory prose.",
    );
  }
  const timestamp = Date.now();
  const name = (deckName || `Auto-draft — ${document.title}`).slice(0, 120);
  db.exec("BEGIN");
  try {
    const deckResult = db
      .prepare(
        "INSERT INTO decks (owner_id, name, description, visibility, source, created_at) VALUES (?, ?, ?, 'admin', 'auto-draft', ?)",
      )
      .run(
        userId || null,
        name,
        `Draft cards generated from ${document.title}. Review and publish before sharing.`,
        timestamp,
      );
    const deckId = Number(deckResult.lastInsertRowid);
    const insertCard = db.prepare(
      "INSERT INTO cards (deck_id, front, back, tags, status, created_by, created_at) VALUES (?, ?, ?, ?, 'draft', ?, ?)",
    );
    for (const card of cards) {
      insertCard.run(
        deckId,
        card.front,
        card.back,
        "auto-draft,needs-review",
        userId || null,
        timestamp,
      );
    }
    db.exec("COMMIT");
    return { deckId, cards: cards.length, name };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

module.exports = {
  processImport,
  autoDraft,
  extractPdfPages,
  draftCardsFromText,
  importJson,
  VISIBILITIES,
};
