const path = require("node:path");
const express = require("express");

const { attachGuest } = require("../auth");
const {
  documentScope,
  canViewDocument,
} = require("../access");
const {
  HttpError,
  integer,
  toFtsQuery,
} = require("../util");

function documentMeta(row) {
  return {
    id: Number(row.id),
    title: row.title,
    filename: row.filename,
    mime_type: row.mime_type,
    size_bytes: Number(row.size_bytes),
    page_count: Number(row.page_count),
    visibility: row.visibility,
    source: row.source,
    created_at: Number(row.created_at),
  };
}

module.exports = function libraryRoutes({ db, config }) {
  const router = express.Router();
  router.use(attachGuest);

  router.get("/", (req, res) => {
    const scope = documentScope(req.user, "doc");
    const rows = db
      .prepare(
        `SELECT doc.*
         FROM documents doc
         WHERE ${scope.sql}
         ORDER BY CASE doc.visibility WHEN 'public' THEN 0 WHEN 'private' THEN 1 ELSE 2 END,
                  doc.title COLLATE NOCASE`,
      )
      .all(...scope.params);
    res.json({ documents: rows.map(documentMeta) });
  });

  router.get("/search", (req, res) => {
    const query = toFtsQuery(req.query.q);
    if (!query) return res.json({ results: [], query: "" });
    const scope = documentScope(req.user, "doc");
    const rows = db
      .prepare(
        `SELECT doc.id AS document_id, doc.title, document_fts.page_no,
                snippet(document_fts, 1, '[[', ']]', '…', 14) AS snippet
         FROM document_fts
         JOIN documents doc ON doc.id = document_fts.document_id
         WHERE document_fts MATCH ? AND ${scope.sql}
         ORDER BY rank
         LIMIT 40`,
      )
      .all(query, ...scope.params);
    res.json({
      query: String(req.query.q || "").slice(0, 200),
      results: rows.map((row) => ({
        documentId: Number(row.document_id),
        title: row.title,
        pageNo: Number(row.page_no),
        snippet: row.snippet,
      })),
    });
  });

  router.get("/:id", (req, res) => {
    const doc = db.prepare("SELECT * FROM documents WHERE id = ?").get(req.params.id);
    if (!doc || !canViewDocument(req.user, doc)) {
      throw new HttpError(404, "Document not found");
    }
    const page = db
      .prepare(
        "SELECT page_no, text FROM document_pages WHERE document_id = ? ORDER BY page_no LIMIT 1",
      )
      .get(doc.id);
    res.json({
      document: documentMeta(doc),
      page: page
        ? { pageNo: Number(page.page_no), text: page.text }
        : null,
    });
  });

  router.get("/:id/pages/:pageNo", (req, res) => {
    const doc = db.prepare("SELECT * FROM documents WHERE id = ?").get(req.params.id);
    if (!doc || !canViewDocument(req.user, doc)) {
      throw new HttpError(404, "Document not found");
    }
    const pageNo = integer(req.params.pageNo, {
      min: 1,
      max: Math.max(1, Number(doc.page_count)),
      field: "page",
    });
    const page = db
      .prepare(
        "SELECT page_no, text FROM document_pages WHERE document_id = ? AND page_no = ?",
      )
      .get(doc.id, pageNo);
    if (!page) throw new HttpError(404, "Page not found");
    res.json({ pageNo: Number(page.page_no), text: page.text });
  });

  router.get("/:id/file", (req, res) => {
    const doc = db.prepare("SELECT * FROM documents WHERE id = ?").get(req.params.id);
    if (!doc || !canViewDocument(req.user, doc)) {
      throw new HttpError(404, "Document not found");
    }
    const absolute = path.resolve(config.dataDir, doc.stored_path);
    if (!absolute.startsWith(`${config.dataDir}${path.sep}`)) {
      throw new HttpError(404, "Document not found");
    }
    const download = req.query.download === "1";
    res.sendFile(absolute, {
      headers: {
        "Content-Type": doc.mime_type,
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${doc.filename.replace(/["\\]/g, "")}"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  });

  return router;
};
