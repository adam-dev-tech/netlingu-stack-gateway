"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { renderMarkdown, stripFrontmatter } = require("./markdown");

const SLUG = /^[a-z0-9][a-z0-9-]*$/;

function readText(file) {
  return fs.readFileSync(file, "utf8");
}

function toList(value) {
  if (Array.isArray(value)) return value.map(String).map((item) => item.trim()).filter(Boolean);
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function safeJson(file) {
  try {
    return JSON.parse(readText(file));
  } catch (error) {
    throw new Error(`Invalid content JSON at ${file}: ${error.message}`);
  }
}

function assertSlug(value, context) {
  if (!SLUG.test(String(value || ""))) {
    throw new Error(`Invalid slug "${value}" in ${context}`);
  }
  return String(value);
}

function loadDocument(file, extra = {}) {
  const raw = readText(file);
  const { data, body } = stripFrontmatter(raw);
  const rendered = renderMarkdown(raw);
  return {
    ...extra,
    title: String(data.title || extra.title || ""),
    summary: String(data.summary || extra.summary || ""),
    difficulty: String(data.difficulty || extra.difficulty || ""),
    minutes: Number(data.minutes || extra.minutes || 0),
    tags: toList(data.tags || extra.tags),
    body,
    raw: body,
    html: rendered.html,
    headings: rendered.headings,
  };
}

function loadPaths(dir, fallbackDir = dir) {
  if (!fs.existsSync(dir) && !fs.existsSync(fallbackDir)) return [];
  const paths = [];
  const entries = new Set([
    ...(fs.existsSync(fallbackDir) ? fs.readdirSync(fallbackDir) : []),
    ...(fs.existsSync(dir) ? fs.readdirSync(dir) : []),
  ]);
  for (const name of entries) {
    const localizedPath = path.join(dir, name);
    const fallbackPath = path.join(fallbackDir, name);
    const localizedManifest = path.join(localizedPath, "path.json");
    const fallbackManifest = path.join(fallbackPath, "path.json");
    const manifestFile = fs.existsSync(localizedManifest)
      ? localizedManifest
      : fallbackManifest;
    if (!fs.existsSync(manifestFile)) continue;
    const manifest = safeJson(manifestFile);
    const slug = assertSlug(manifest.slug || name, manifestFile);
    const lessons = [];
    const localizedLessonDir = path.join(localizedPath, "lessons");
    const fallbackLessonDir = path.join(fallbackPath, "lessons");
    for (const lesson of manifest.lessons || []) {
      const lessonSlug = assertSlug(lesson.slug, `${manifestFile} lessons`);
      const fileName = lesson.file || `${lessonSlug}.md`;
      const localizedFile = path.join(localizedLessonDir, fileName);
      const fallbackFile = path.join(fallbackLessonDir, fileName);
      const file = fs.existsSync(localizedFile) ? localizedFile : fallbackFile;
      if (!fs.existsSync(file)) {
        throw new Error(`Missing lesson file ${file}`);
      }
      lessons.push(loadDocument(file, {
        slug: lessonSlug,
        title: lesson.title,
        summary: lesson.summary,
        minutes: lesson.minutes,
        tags: lesson.tags,
        pathSlug: slug,
        order: lessons.length + 1,
      }));
    }
    paths.push({
      slug,
      title: String(manifest.title || slug),
      summary: String(manifest.summary || ""),
      level: String(manifest.level || ""),
      cert: String(manifest.cert || ""),
      order: Number(manifest.order || 0),
      estimatedHours: Number(manifest.estimatedHours || 0),
      tags: toList(manifest.tags),
      lessons,
    });
  }
  paths.sort((left, right) => left.order - right.order || left.title.localeCompare(right.title));
  return paths;
}

function loadCollection(dir, fallbackDir = dir) {
  if (!fs.existsSync(dir) && !fs.existsSync(fallbackDir)) return [];
  const items = [];
  const names = new Set([
    ...(fs.existsSync(fallbackDir) ? fs.readdirSync(fallbackDir) : []),
    ...(fs.existsSync(dir) ? fs.readdirSync(dir) : []),
  ]);
  for (const name of names) {
    if (!name.endsWith(".md")) continue;
    const localizedFile = path.join(dir, name);
    const fallbackFile = path.join(fallbackDir, name);
    const file = fs.existsSync(localizedFile) ? localizedFile : fallbackFile;
    const slug = assertSlug(name.replace(/\.md$/, ""), file);
    items.push(loadDocument(file, { slug }));
  }
  items.sort((left, right) => left.minutes - right.minutes || left.title.localeCompare(right.title));
  return items;
}

function createContent(options = {}) {
  const contentDir =
    options.contentDir || path.join(__dirname, "..", "content");
  const localizedContent = new Map();

  function loadLocale(locale) {
    const localeDir = locale === "id"
      ? path.join(contentDir, "locales", "id")
      : contentDir;
    const paths = loadPaths(
      path.join(localeDir, "paths"),
      path.join(contentDir, "paths"),
    );
    const projects = loadCollection(
      path.join(localeDir, "projects"),
      path.join(contentDir, "projects"),
    );
    const scenarios = loadCollection(
      path.join(localeDir, "scenarios"),
      path.join(contentDir, "scenarios"),
    );

    const pathIndex = new Map(paths.map((item) => [item.slug, item]));
    const projectIndex = new Map(projects.map((item) => [item.slug, item]));
    const scenarioIndex = new Map(scenarios.map((item) => [item.slug, item]));

    const content = {
      contentDir,
      locale,
      paths,
      projects,
      scenarios,
      getPath(slug) {
        return pathIndex.get(String(slug)) || null;
      },
      getLesson(pathSlug, lessonSlug) {
        const parent = pathIndex.get(String(pathSlug));
        if (!parent) return null;
        const index = parent.lessons.findIndex(
          (lesson) => lesson.slug === String(lessonSlug),
        );
        if (index === -1) return null;
        return {
          path: parent,
          lesson: parent.lessons[index],
          index,
          previous: index > 0 ? parent.lessons[index - 1] : null,
          next: index < parent.lessons.length - 1 ? parent.lessons[index + 1] : null,
        };
      },
      getProject(slug) {
        return projectIndex.get(String(slug)) || null;
      },
      getScenario(slug) {
        return scenarioIndex.get(String(slug)) || null;
      },
      stats() {
        return {
          paths: paths.length,
          lessons: paths.reduce((total, item) => total + item.lessons.length, 0),
          projects: projects.length,
          scenarios: scenarios.length,
          minutes: paths.reduce(
            (total, item) =>
              total + item.lessons.reduce((sum, lesson) => sum + (lesson.minutes || 0), 0),
            0,
          ),
        };
      },
    };
    localizedContent.set(locale, content);
    return content;
  }

  const content = loadLocale("en");
  content.forLocale = (acceptLanguage) => {
    const requested = String(acceptLanguage || "")
      .split(",")
      .some((value) => /^\s*id(?:-|;|\s*$)/i.test(value));
    return requested
      ? localizedContent.get("id") || loadLocale("id")
      : content;
  };
  return content;
}

module.exports = { createContent };
