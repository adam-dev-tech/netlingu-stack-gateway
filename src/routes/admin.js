const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const multer = require("multer");

const { requireAuth, requireAdmin, randomToken } = require("../auth");
const { processImport, autoDraft, VISIBILITIES } = require("../import");
const {
  HttpError,
  text,
  optionalText,
  oneOf,
  integer,
  safeFilename,
} = require("../util");

const CONTENT_TABLES = {
  decks: "decks",
  quizzes: "quizzes",
  labs: "labs",
  documents: "documents",
};

const IMPORT_KINDS = ["pdf", "apkg", "json"];

function importShape(row) {
  return {
    id: Number(row.id),
    kind: row.kind,
    filename: row.filename,
    title: row.title,
    visibility: row.visibility,
    status: row.status,
    message: row.message,
    result: row.result_json ? JSON.parse(row.result_json) : null,
    created_at: Number(row.created_at),
    completed_at: row.completed_at == null ? null : Number(row.completed_at),
  };
}

module.exports = function adminRoutes({ db, config }) {
  const router = express.Router();
  router.use(requireAuth, requireAdmin);

  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, config.uploadDir),
      filename: (_req, file, cb) =>
        cb(
          null,
          `${Date.now()}-${randomToken(8)}-${safeFilename(file.originalname)}`,
        ),
    }),
    limits: { fileSize: config.uploadLimitBytes },
    fileFilter: (_req, file, cb) => {
      if (!/\.(pdf|apkg|json)$/i.test(file.originalname)) {
        return cb(new Error("Only .pdf, .apkg, and .json files are accepted"));
      }
      cb(null, true);
    },
  });

  router.get("/overview", (_req, res) => {
    const count = (table) =>
      Number(db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n);
    res.json({
      users: count("users"),
      decks: count("decks"),
      cards: count("cards"),
      drafts: Number(
        db.prepare("SELECT count(*) AS n FROM cards WHERE status = 'draft'").get().n,
      ),
      quizzes: count("quizzes"),
      questions: count("quiz_questions"),
      labs: count("labs"),
      documents: count("documents"),
      notes: count("notes"),
      importsActive: Number(
        db
          .prepare(
            "SELECT count(*) AS n FROM imports WHERE status IN ('queued', 'running')",
          )
          .get().n,
      ),
    });
  });

  router.get("/users", (_req, res) => {
    const rows = db
      .prepare(
        `SELECT u.id, u.email, u.name, u.role, u.created_at, u.last_login_at,
                (SELECT count(*) FROM quiz_attempts a WHERE a.user_id = u.id AND a.completed_at IS NOT NULL) AS quiz_attempts,
                (SELECT count(*) FROM card_progress p WHERE p.user_id = u.id) AS reviewed_cards,
                (SELECT count(*) FROM notes n WHERE n.user_id = u.id) AS notes
         FROM users u
         ORDER BY u.created_at DESC`,
      )
      .all();
    res.json({
      users: rows.map((user) => ({
        ...user,
        id: Number(user.id),
        created_at: Number(user.created_at),
        last_login_at:
          user.last_login_at == null ? null : Number(user.last_login_at),
        quiz_attempts: Number(user.quiz_attempts),
        reviewed_cards: Number(user.reviewed_cards),
        notes: Number(user.notes),
      })),
    });
  });

  router.patch("/users/:id", (req, res) => {
    const target = db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(req.params.id);
    if (!target) throw new HttpError(404, "User not found");
    const role = oneOf(req.body?.role, ["user", "admin"], "role");
    if (target.role === "admin" && role === "user") {
      const admins = Number(
        db.prepare("SELECT count(*) AS n FROM users WHERE role = 'admin'").get().n,
      );
      if (admins <= 1) {
        throw new HttpError(400, "The last admin cannot be demoted");
      }
    }
    db.prepare("UPDATE users SET role = ? WHERE id = ?").run(role, target.id);
    res.json({ ok: true, role });
  });

  router.get("/imports", (_req, res) => {
    const rows = db
      .prepare("SELECT * FROM imports ORDER BY id DESC LIMIT 50")
      .all();
    res.json({ imports: rows.map(importShape) });
  });

  router.post("/import", upload.single("file"), (req, res) => {
    if (!req.file) throw new HttpError(400, "A file is required");
    const kind = oneOf(req.body?.kind, IMPORT_KINDS, "kind");
    const extension = path.extname(req.file.originalname).toLowerCase();
    const expected = { pdf: ".pdf", apkg: ".apkg", json: ".json" }[kind];
    if (extension !== expected) {
      fs.rmSync(req.file.path, { force: true });
      throw new HttpError(400, `A ${kind} import requires a ${expected} file`);
    }
    const visibility = oneOf(
      req.body?.visibility || "admin",
      VISIBILITIES,
      "visibility",
    );
    const title = optionalText(req.body?.title, {
      max: 200,
      field: "title",
    });
    const result = db
      .prepare(
        `INSERT INTO imports
         (kind, filename, stored_name, title, visibility, status, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, 'queued', ?, ?)`,
      )
      .run(
        kind,
        req.file.originalname,
        req.file.filename,
        title,
        visibility,
        req.user.id,
        Date.now(),
      );
    const importId = Number(result.lastInsertRowid);
    setImmediate(() => {
      processImport(db, config, importId).catch((error) => {
        console.error("Import job failed:", error);
      });
    });
    res.status(202).json({ importId });
  });

  router.get("/content", (_req, res) => {
    const decks = db
      .prepare(
        `SELECT d.id, d.name, d.visibility, d.source, d.created_at,
                (SELECT count(*) FROM cards c WHERE c.deck_id = d.id) AS card_count,
                (SELECT count(*) FROM cards c WHERE c.deck_id = d.id AND c.status = 'draft') AS draft_count
         FROM decks d ORDER BY d.created_at DESC`,
      )
      .all();
    const quizzes = db
      .prepare(
        `SELECT q.id, q.title, q.visibility, q.source, q.created_at,
                (SELECT count(*) FROM quiz_questions qq WHERE qq.quiz_id = q.id) AS question_count
         FROM quizzes q ORDER BY q.created_at DESC`,
      )
      .all();
    const labs = db
      .prepare(
        `SELECT l.id, l.title, l.topic, l.difficulty, l.visibility, l.source, l.created_at
         FROM labs l ORDER BY l.created_at DESC`,
      )
      .all();
    const documents = db
      .prepare(
        `SELECT doc.id, doc.title, doc.filename, doc.visibility, doc.source,
                doc.page_count, doc.size_bytes, doc.created_at
         FROM documents doc ORDER BY doc.created_at DESC`,
      )
      .all();
    res.json({
      decks: decks.map((row) => ({
        ...row,
        id: Number(row.id),
        card_count: Number(row.card_count),
        draft_count: Number(row.draft_count),
        created_at: Number(row.created_at),
      })),
      quizzes: quizzes.map((row) => ({
        ...row,
        id: Number(row.id),
        question_count: Number(row.question_count),
        created_at: Number(row.created_at),
      })),
      labs: labs.map((row) => ({
        ...row,
        id: Number(row.id),
        created_at: Number(row.created_at),
      })),
      documents: documents.map((row) => ({
        ...row,
        id: Number(row.id),
        page_count: Number(row.page_count),
        size_bytes: Number(row.size_bytes),
        created_at: Number(row.created_at),
      })),
    });
  });

  router.patch("/content/:type/:id", (req, res) => {
    const table = CONTENT_TABLES[req.params.type];
    if (!table) throw new HttpError(404, "Unknown content type");
    const row = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(req.params.id);
    if (!row) throw new HttpError(404, "Content not found");
    const visibility = oneOf(req.body?.visibility, VISIBILITIES, "visibility");
    db.prepare(`UPDATE ${table} SET visibility = ? WHERE id = ?`).run(
      visibility,
      row.id,
    );
    res.json({ ok: true, visibility });
  });

  router.delete("/content/:type/:id", (req, res) => {
    const type = req.params.type;
    const table = CONTENT_TABLES[type];
    if (!table) throw new HttpError(404, "Unknown content type");
    const row = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(req.params.id);
    if (!row) throw new HttpError(404, "Content not found");
    if (type === "documents") {
      db.prepare("DELETE FROM document_fts WHERE document_id = ?").run(row.id);
      const absolute = path.resolve(config.dataDir, row.stored_path);
      if (absolute.startsWith(`${config.dataDir}${path.sep}`)) {
        fs.rmSync(absolute, { force: true });
      }
    }
    db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(row.id);
    res.json({ ok: true });
  });

  router.post("/auto-draft", (req, res) => {
    const documentId = integer(req.body?.documentId, {
      min: 1,
      field: "documentId",
    });
    const limit = integer(req.body?.limit ?? 40, {
      min: 1,
      max: 200,
      field: "limit",
    });
    const deckName = optionalText(req.body?.deckName, {
      max: 120,
      field: "deckName",
    });
    const result = autoDraft(db, documentId, deckName, limit, req.user.id);
    res.status(201).json(result);
  });

  return router;
};
