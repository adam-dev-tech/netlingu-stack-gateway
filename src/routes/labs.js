const express = require("express");

const { attachGuest, requireAccount } = require("../auth");
const { labScope, canViewLab, parseJsonArray } = require("../access");
const { HttpError, oneOf, optionalText } = require("../util");

const STATUSES = ["not_started", "in_progress", "completed"];
const VENDORS = ["cisco", "mikrotik", "both"];

function parseJsonObject(value) {
  try {
    const parsed = JSON.parse(value || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function serializeLab(lab) {
  return {
    ...lab,
    id: Number(lab.id),
    estimated_minutes: Number(lab.estimated_minutes || 0),
    objectives: parseJsonArray(lab.objectives),
    steps: parseJsonArray(lab.steps),
    cli: parseJsonObject(lab.cli),
    verification: parseJsonObject(lab.verification),
  };
}

module.exports = function labRoutes({ db }) {
  const router = express.Router();
  router.use(attachGuest);

  router.get("/", (req, res) => {
    const scope = labScope(req.user, "l");
    const params = [req.user.id, ...scope.params];
    let vendorClause = "";
    if (req.query.vendor !== undefined && req.query.vendor !== "") {
      const vendor = oneOf(req.query.vendor, VENDORS, "vendor");
      if (vendor !== "both") {
        vendorClause = " AND (l.vendor = ? OR l.vendor = 'both')";
        params.push(vendor);
      }
    }
    const rows = db
      .prepare(
        `SELECT l.id, l.title, l.topic, l.difficulty, l.description,
                l.objectives, l.steps, l.vendor, l.estimated_minutes, l.cli,
                l.verification, l.visibility, l.source, l.created_at,
                lp.status, lp.notes, lp.updated_at
         FROM labs l
         LEFT JOIN lab_progress lp ON lp.lab_id = l.id AND lp.user_id = ?
         WHERE ${scope.sql}${vendorClause}
         ORDER BY CASE l.difficulty WHEN 'beginner' THEN 0 WHEN 'intermediate' THEN 1 ELSE 2 END,
                  l.title COLLATE NOCASE`,
      )
      .all(...params);
    res.json({
      labs: rows.map((lab) => ({
        ...serializeLab(lab),
        status: lab.status || "not_started",
        notes: lab.notes || "",
        updated_at: lab.updated_at == null ? null : Number(lab.updated_at),
      })),
    });
  });

  router.get("/:id", (req, res) => {
    const lab = db.prepare("SELECT * FROM labs WHERE id = ?").get(req.params.id);
    if (!lab || !canViewLab(req.user, lab)) {
      throw new HttpError(404, "Lab not found");
    }
    const progress = db
      .prepare(
        "SELECT status, notes, updated_at FROM lab_progress WHERE user_id = ? AND lab_id = ?",
      )
      .get(req.user.id, lab.id);
    res.json({
      lab: serializeLab(lab),
      progress: progress
        ? {
            status: progress.status,
            notes: progress.notes,
            updated_at: Number(progress.updated_at),
          }
        : { status: "not_started", notes: "", updated_at: null },
    });
  });

  router.put("/:id/progress", requireAccount, (req, res) => {
    const lab = db.prepare("SELECT * FROM labs WHERE id = ?").get(req.params.id);
    if (!lab || !canViewLab(req.user, lab)) {
      throw new HttpError(404, "Lab not found");
    }
    const status = oneOf(req.body?.status, STATUSES, "status");
    const notes = optionalText(req.body?.notes, { max: 5000, field: "notes" });
    const timestamp = Date.now();
    db.prepare(
      `INSERT INTO lab_progress (user_id, lab_id, status, notes, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, lab_id) DO UPDATE SET
         status = excluded.status,
         notes = excluded.notes,
         updated_at = excluded.updated_at`,
    ).run(req.user.id, lab.id, status, notes, timestamp);
    res.json({ ok: true, status, notes, updated_at: timestamp });
  });

  return router;
};
