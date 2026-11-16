const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { createContent } = require("../src/content");

test("Indonesian content overlays localized files and falls back to English", () => {
  const contentDir = fs.mkdtempSync(path.join(os.tmpdir(), "nsg-content-"));
  const englishPath = path.join(contentDir, "paths", "ccna");
  const indonesianPath = path.join(
    contentDir,
    "locales",
    "id",
    "paths",
    "ccna",
  );
  const projectDir = path.join(contentDir, "projects");
  const indonesianProjectDir = path.join(
    contentDir,
    "locales",
    "id",
    "projects",
  );
  const scenarioDir = path.join(contentDir, "scenarios");
  const indonesianScenarioDir = path.join(
    contentDir,
    "locales",
    "id",
    "scenarios",
  );
  fs.mkdirSync(path.join(englishPath, "lessons"), { recursive: true });
  fs.mkdirSync(path.join(indonesianPath, "lessons"), { recursive: true });
  fs.mkdirSync(projectDir, { recursive: true });
  fs.mkdirSync(indonesianProjectDir, { recursive: true });
  fs.mkdirSync(scenarioDir, { recursive: true });
  fs.mkdirSync(indonesianScenarioDir, { recursive: true });

  const manifest = {
    slug: "ccna",
    title: "English path",
    lessons: [
      { slug: "translated", title: "English lesson" },
      { slug: "fallback", title: "Fallback lesson" },
    ],
  };
  fs.writeFileSync(
    path.join(englishPath, "path.json"),
    JSON.stringify(manifest),
  );
  fs.writeFileSync(
    path.join(indonesianPath, "path.json"),
    JSON.stringify({ ...manifest, title: "Jalur berbahasa Indonesia" }),
  );
  fs.writeFileSync(
    path.join(englishPath, "lessons", "translated.md"),
    "# English body\n\nEnglish paragraph.",
  );
  fs.writeFileSync(
    path.join(indonesianPath, "lessons", "translated.md"),
    "# Materi terjemahan\n\nParagraf bahasa Indonesia.",
  );
  fs.writeFileSync(
    path.join(englishPath, "lessons", "fallback.md"),
    "# English fallback\n\nFallback paragraph.",
  );
  fs.writeFileSync(
    path.join(projectDir, "demo.md"),
    "---\ntitle: English project\n---\n\nEnglish project details.",
  );
  fs.writeFileSync(
    path.join(indonesianProjectDir, "demo.md"),
    "---\ntitle: Proyek berbahasa Indonesia\n---\n\nDetail proyek berbahasa Indonesia.",
  );
  fs.writeFileSync(
    path.join(scenarioDir, "demo.md"),
    "---\ntitle: English scenario\n---\n\nEnglish scenario evidence.",
  );
  fs.writeFileSync(
    path.join(indonesianScenarioDir, "demo.md"),
    "---\ntitle: Skenario berbahasa Indonesia\n---\n\nBukti skenario berbahasa Indonesia.",
  );

  try {
    const content = createContent({ contentDir });
    const english = content.forLocale("en");
    const indonesian = content.forLocale("id-ID, en;q=0.8");

    assert.equal(english.getPath("ccna").title, "English path");
    assert.equal(indonesian.getPath("ccna").title, "Jalur berbahasa Indonesia");
    assert.match(
      indonesian.getLesson("ccna", "translated").lesson.html,
      /Paragraf bahasa Indonesia/,
    );
    assert.match(
      indonesian.getLesson("ccna", "fallback").lesson.html,
      /Fallback paragraph/,
    );
    assert.match(indonesian.getProject("demo").html, /Detail proyek berbahasa Indonesia/);
    assert.match(indonesian.getScenario("demo").html, /Bukti skenario berbahasa Indonesia/);
    assert.equal(content.forLocale("en-US").locale, "en");
  } finally {
    fs.rmSync(contentDir, { recursive: true, force: true });
  }
});
