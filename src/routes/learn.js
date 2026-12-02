"use strict";

const express = require("express");

const { attachGuest, requireAccount } = require("../auth");
const { HttpError } = require("../util");

function percent(done, total) {
  return total ? Math.round((done / total) * 100) : 0;
}

function completedLessonSet(db, userId, pathSlug) {
  const rows = db
    .prepare(
      `SELECT lesson_slug FROM lesson_progress
       WHERE user_id = ? AND path_slug = ? AND completed_at IS NOT NULL`,
    )
    .all(userId, pathSlug);
  return new Set(rows.map((row) => row.lesson_slug));
}

function taskCount(html) {
  return (String(html).match(/class="md-task"/g) || []).length;
}

function contentFor(req, content) {
  return content.forLocale(req.get("accept-language"));
}

module.exports = function learnRoutes({ db, content }) {
  const router = express.Router();
  router.use(attachGuest);

  router.get("/paths", (req, res) => {
    const localizedContent = contentFor(req, content);
    const counts = new Map(
      db
        .prepare(
          `SELECT path_slug, count(*) AS done FROM lesson_progress
           WHERE user_id = ? AND completed_at IS NOT NULL GROUP BY path_slug`,
        )
        .all(req.user.id)
        .map((row) => [row.path_slug, Number(row.done)]),
    );

    res.json({
      paths: localizedContent.paths.map((pathItem) => {
        const done = counts.get(pathItem.slug) || 0;
        const completed = completedLessonSet(db, req.user.id, pathItem.slug);
        const next = pathItem.lessons.find(
          (lesson) => !completed.has(lesson.slug),
        );
        return {
          slug: pathItem.slug,
          title: pathItem.title,
          summary: pathItem.summary,
          level: pathItem.level,
          cert: pathItem.cert,
          estimatedHours: pathItem.estimatedHours,
          tags: pathItem.tags,
          lessonCount: pathItem.lessons.length,
          lessons: pathItem.lessons.map((lesson) => ({
            slug: lesson.slug,
            title: lesson.title,
          })),
          completedCount: done,
          percent: percent(done, pathItem.lessons.length),
          nextLesson: next ? { slug: next.slug, title: next.title } : null,
        };
      }),
    });
  });

  router.get("/paths/:slug", (req, res) => {
    const localizedContent = contentFor(req, content);
    const pathItem = localizedContent.getPath(req.params.slug);
    if (!pathItem) throw new HttpError(404, "Learning path not found");
    const completed = completedLessonSet(db, req.user.id, pathItem.slug);
    const lessons = pathItem.lessons.map((lesson) => ({
      slug: lesson.slug,
      title: lesson.title,
      summary: lesson.summary,
      minutes: lesson.minutes,
      tags: lesson.tags,
      completed: completed.has(lesson.slug),
    }));
    const nextLesson = lessons.find((lesson) => !lesson.completed) || null;
    res.json({
      path: {
        slug: pathItem.slug,
        title: pathItem.title,
        summary: pathItem.summary,
        level: pathItem.level,
        cert: pathItem.cert,
        estimatedHours: pathItem.estimatedHours,
        tags: pathItem.tags,
        lessons,
        completedCount: completed.size,
        percent: percent(completed.size, lessons.length),
        nextLesson,
        totalMinutes: pathItem.lessons.reduce(
          (total, lesson) => total + (lesson.minutes || 0),
          0,
        ),
      },
    });
  });

  router.get("/paths/:slug/lessons/:lesson", (req, res) => {
    const localizedContent = contentFor(req, content);
    const found = localizedContent.getLesson(req.params.slug, req.params.lesson);
    if (!found) throw new HttpError(404, "Lesson not found");
    const { path: pathItem, lesson, index, previous, next } = found;

    if (!req.user.guest) {
      db.prepare(
        `INSERT INTO lesson_progress
           (user_id, path_slug, lesson_slug, completed_at, viewed_at)
         VALUES (?, ?, ?, NULL, ?)
         ON CONFLICT(user_id, path_slug, lesson_slug)
         DO UPDATE SET viewed_at = excluded.viewed_at`,
      ).run(req.user.id, pathItem.slug, lesson.slug, Date.now());
    }

    const progress = db
      .prepare(
        `SELECT completed_at FROM lesson_progress
         WHERE user_id = ? AND path_slug = ? AND lesson_slug = ?`,
      )
      .get(req.user.id, pathItem.slug, lesson.slug);

    const completed = completedLessonSet(db, req.user.id, pathItem.slug);
    const total = pathItem.lessons.length;
    const done = pathItem.lessons.filter((item) => completed.has(item.slug)).length;

    res.json({
      path: {
        slug: pathItem.slug,
        title: pathItem.title,
        lessonCount: total,
      },
      lesson: {
        slug: lesson.slug,
        title: lesson.title,
        summary: lesson.summary,
        minutes: lesson.minutes,
        tags: lesson.tags,
        order: index + 1,
        html: lesson.html,
        headings: lesson.headings,
        raw: lesson.raw,
        completed: Boolean(progress && progress.completed_at),
      },
      previous: previous
        ? { slug: previous.slug, title: previous.title }
        : null,
      next: next ? { slug: next.slug, title: next.title } : null,
      percent: percent(done, total),
    });
  });

  router.post("/paths/:slug/lessons/:lesson/progress", requireAccount, (req, res) => {
    const localizedContent = contentFor(req, content);
    const found = localizedContent.getLesson(req.params.slug, req.params.lesson);
    if (!found) throw new HttpError(404, "Lesson not found");
    const completed = Boolean(req.body && req.body.completed);
    const timestamp = Date.now();

    db.prepare(
      `INSERT INTO lesson_progress
         (user_id, path_slug, lesson_slug, completed_at, viewed_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, path_slug, lesson_slug)
       DO UPDATE SET completed_at = excluded.completed_at,
                     viewed_at = excluded.viewed_at`,
    ).run(
      req.user.id,
      found.path.slug,
      found.lesson.slug,
      completed ? timestamp : null,
      timestamp,
    );

    const done = completedLessonSet(db, req.user.id, found.path.slug);
    res.json({
      completed,
      completedCount: done.size,
      percent: percent(done.size, found.path.lessons.length),
    });
  });

  router.get("/projects", (req, res) => {
    const localizedContent = contentFor(req, content);
    const rows = new Map(
      db
        .prepare(
          `SELECT project_slug, checked_json, completed_at
           FROM project_progress WHERE user_id = ?`,
        )
        .all(req.user.id)
        .map((row) => [row.project_slug, row]),
    );
    res.json({
      projects: localizedContent.projects.map((project) => {
        const progress = rows.get(project.slug);
        let checked = [];
        try {
          checked = progress ? JSON.parse(progress.checked_json) : [];
        } catch {
          checked = [];
        }
        const total = taskCount(project.html);
        return {
          slug: project.slug,
          title: project.title,
          summary: project.summary,
          difficulty: project.difficulty,
          minutes: project.minutes,
          tags: project.tags,
          taskCount: total,
          checkedCount: checked.length,
          percent: percent(checked.length, total),
          completed: Boolean(progress && progress.completed_at),
        };
      }),
    });
  });

  router.get("/projects/:slug", (req, res) => {
    const localizedContent = contentFor(req, content);
    const project = localizedContent.getProject(req.params.slug);
    if (!project) throw new HttpError(404, "Project not found");
    const progress = db
      .prepare(
        `SELECT checked_json, completed_at FROM project_progress
         WHERE user_id = ? AND project_slug = ?`,
      )
      .get(req.user.id, project.slug);
    let checked = [];
    if (progress) {
      try {
        checked = JSON.parse(progress.checked_json);
      } catch {
        checked = [];
      }
    }
    const total = taskCount(project.html);
    res.json({
      project: {
        slug: project.slug,
        title: project.title,
        summary: project.summary,
        difficulty: project.difficulty,
        minutes: project.minutes,
        tags: project.tags,
        html: project.html,
        headings: project.headings,
        raw: project.raw,
        taskCount: total,
        checked,
        percent: percent(checked.length, total),
        completed: Boolean(progress && progress.completed_at),
      },
    });
  });

  router.post("/projects/:slug/progress", requireAccount, (req, res) => {
    const localizedContent = contentFor(req, content);
    const project = localizedContent.getProject(req.params.slug);
    if (!project) throw new HttpError(404, "Project not found");
    const total = taskCount(project.html);
    const raw = Array.isArray(req.body && req.body.checked)
      ? req.body.checked
      : [];
    const checked = [
      ...new Set(
        raw
          .map((value) => Number(value))
          .filter(
            (value) =>
              Number.isInteger(value) && value >= 0 && value < total,
          ),
      ),
    ].sort((left, right) => left - right);

    const completed = total > 0 && checked.length >= total;
    const timestamp = Date.now();
    db.prepare(
      `INSERT INTO project_progress
         (user_id, project_slug, checked_json, completed_at, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, project_slug)
       DO UPDATE SET checked_json = excluded.checked_json,
                     completed_at = excluded.completed_at,
                     updated_at = excluded.updated_at`,
    ).run(
      req.user.id,
      project.slug,
      JSON.stringify(checked),
      completed ? timestamp : null,
      timestamp,
    );
    res.json({
      checked,
      taskCount: total,
      percent: percent(checked.length, total),
      completed,
    });
  });

  router.get("/scenarios", (req, res) => {
    const localizedContent = contentFor(req, content);
    const rows = new Map(
      db
        .prepare(
          `SELECT scenario_slug, solved_at, attempts FROM scenario_progress
           WHERE user_id = ?`,
        )
        .all(req.user.id)
        .map((row) => [row.scenario_slug, row]),
    );
    res.json({
      scenarios: localizedContent.scenarios.map((scenario) => {
        const progress = rows.get(scenario.slug);
        return {
          slug: scenario.slug,
          title: scenario.title,
          summary: scenario.summary,
          difficulty: scenario.difficulty,
          minutes: scenario.minutes,
          tags: scenario.tags,
          solved: Boolean(progress && progress.solved_at),
          attempts: progress ? Number(progress.attempts) : 0,
        };
      }),
    });
  });

  router.get("/scenarios/:slug", (req, res) => {
    const localizedContent = contentFor(req, content);
    const scenario = localizedContent.getScenario(req.params.slug);
    if (!scenario) throw new HttpError(404, "Scenario not found");
    const progress = db
      .prepare(
        `SELECT solved_at, attempts FROM scenario_progress
         WHERE user_id = ? AND scenario_slug = ?`,
      )
      .get(req.user.id, scenario.slug);
    res.json({
      scenario: {
        slug: scenario.slug,
        title: scenario.title,
        summary: scenario.summary,
        difficulty: scenario.difficulty,
        minutes: scenario.minutes,
        tags: scenario.tags,
        html: scenario.html,
        headings: scenario.headings,
        raw: scenario.raw,
        solved: Boolean(progress && progress.solved_at),
        attempts: progress ? Number(progress.attempts) : 0,
      },
    });
  });

  router.post("/scenarios/:slug/progress", requireAccount, (req, res) => {
    const localizedContent = contentFor(req, content);
    const scenario = localizedContent.getScenario(req.params.slug);
    if (!scenario) throw new HttpError(404, "Scenario not found");
    const solved = Boolean(req.body && req.body.solved);
    const timestamp = Date.now();
    db.prepare(
      `INSERT INTO scenario_progress
         (user_id, scenario_slug, attempts, solved_at, updated_at)
       VALUES (?, ?, 1, ?, ?)
       ON CONFLICT(user_id, scenario_slug)
       DO UPDATE SET attempts = attempts + 1,
                     solved_at = COALESCE(excluded.solved_at, scenario_progress.solved_at),
                     updated_at = excluded.updated_at`,
    ).run(req.user.id, scenario.slug, solved ? timestamp : null, timestamp);
    const progress = db
      .prepare(
        `SELECT solved_at, attempts FROM scenario_progress
         WHERE user_id = ? AND scenario_slug = ?`,
      )
      .get(req.user.id, scenario.slug);
    res.json({
      solved: Boolean(progress && progress.solved_at),
      attempts: Number(progress.attempts),
    });
  });

  return router;
};
