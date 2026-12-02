const express = require("express");

const { requireAccount } = require("../auth");
const { HttpError, text, optionalText } = require("../util");

function noteShape(row) {
  return {
    id: Number(row.id),
    title: row.title,
    body: row.body,
    topic: row.topic,
    created_at: Number(row.created_at),
    updated_at: Number(row.updated_at),
  };
}

module.exports = function noteRoutes({ db }) {
  const router = express.Router();
  router.use(requireAccount);

  router.get("/", (req, res) => {
    const rows = db
      .prepare(
        "SELECT * FROM notes WHERE user_id = ? ORDER BY updated_at DESC, id DESC",
      )
      .all(req.user.id);
    res.json({ notes: rows.map(noteShape) });
  });

  router.post("/", (req, res) => {
    const title = text(req.body?.title, {
      min: 1,
      max: 200,
      field: "title",
    });
    const body = optionalText(req.body?.body, { max: 50000, field: "body" });
    const topic = optionalText(req.body?.topic, { max: 100, field: "topic" });
    const timestamp = Date.now();
    const result = db
      .prepare(
        "INSERT INTO notes (user_id, title, body, topic, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(req.user.id, title, body, topic, timestamp, timestamp);
    const note = db
      .prepare("SELECT * FROM notes WHERE id = ?")
      .get(Number(result.lastInsertRowid));
    res.status(201).json({ note: noteShape(note) });
  });

  router.patch("/:id", (req, res) => {
    const note = db
      .prepare("SELECT * FROM notes WHERE id = ? AND user_id = ?")
      .get(req.params.id, req.user.id);
    if (!note) throw new HttpError(404, "Note not found");
    const title =
      req.body?.title === undefined
        ? note.title
        : text(req.body.title, { min: 1, max: 200, field: "title" });
    const body =
      req.body?.body === undefined
        ? note.body
        : optionalText(req.body.body, { max: 50000, field: "body" });
    const topic =
      req.body?.topic === undefined
        ? note.topic
        : optionalText(req.body.topic, { max: 100, field: "topic" });
    db.prepare(
      "UPDATE notes SET title = ?, body = ?, topic = ?, updated_at = ? WHERE id = ?",
    ).run(title, body, topic, Date.now(), note.id);
    res.json({ note: noteShape(db.prepare("SELECT * FROM notes WHERE id = ?").get(note.id)) });
  });

  router.delete("/:id", (req, res) => {
    const note = db
      .prepare("SELECT id FROM notes WHERE id = ? AND user_id = ?")
      .get(req.params.id, req.user.id);
    if (!note) throw new HttpError(404, "Note not found");
    db.prepare("DELETE FROM notes WHERE id = ?").run(note.id);
    res.json({ ok: true });
  });

  return router;
};
