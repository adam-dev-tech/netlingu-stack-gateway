import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const source = fs.readFileSync(
  new URL("../public/js/appearance.js", import.meta.url),
  "utf8",
);

function bootAppearance({ stored = null, systemDark = false, storageEnabled = true } = {}) {
  const mediaListeners = [];
  const controls = ["light", "dark", "auto"].map((appearanceOption) => ({
    dataset: { appearanceOption },
    attributes: {},
    addEventListener(_type, listener) {
      this.listener = listener;
    },
    click() {
      this.listener();
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    getAttribute(name) {
      return this.attributes[name];
    },
  }));
  const control = controls.find(({ dataset }) => dataset.appearanceOption === "auto");
  const storage = {
    value: stored,
    getItem() {
      if (!storageEnabled) throw new Error("storage unavailable");
      return this.value;
    },
    setItem(_key, value) {
      if (!storageEnabled) throw new Error("storage unavailable");
      this.value = value;
    },
  };
  const media = {
    matches: systemDark,
    addEventListener(_type, listener) {
      mediaListeners.push(listener);
    },
  };
  const document = {
    documentElement: { dataset: {} },
    readyState: "complete",
    querySelector(selector) {
      return selector === 'meta[name="color-scheme"]' ? this.colorScheme : null;
    },
    querySelectorAll(selector) {
      return selector === "[data-appearance-option]" ? controls : [];
    },
    colorScheme: { content: "light dark" },
  };
  const window = {
    localStorage: storage,
    matchMedia: () => media,
  };

  vm.runInNewContext(source, { document, window });
  return {
    control,
    controls,
    document,
    media,
    mediaListeners,
    storage,
    changeControl(value) {
      controls.find(({ dataset }) => dataset.appearanceOption === value).click();
    },
    changeSystem(matches) {
      media.matches = matches;
      mediaListeners.forEach((listener) => listener({ matches }));
    },
  };
}

test("Auto follows system appearance changes", () => {
  const app = bootAppearance({ systemDark: true });
  assert.equal(app.document.documentElement.dataset.theme, "dark");
  assert.equal(app.document.documentElement.dataset.appearance, "auto");
  assert.equal(app.control.getAttribute("aria-pressed"), "true");
  assert.equal(app.document.colorScheme.content, "dark");

  app.changeSystem(false);
  assert.equal(app.document.documentElement.dataset.theme, "light");
  assert.equal(app.document.documentElement.dataset.appearance, "auto");
});

test("explicit appearance is persisted and unaffected by system changes", () => {
  const app = bootAppearance({ systemDark: false });
  app.changeControl("dark");
  assert.equal(app.storage.value, "dark");
  assert.equal(app.document.documentElement.dataset.theme, "dark");
  assert.equal(
    app.controls.find(({ dataset }) => dataset.appearanceOption === "dark")
      .getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(app.control.getAttribute("aria-pressed"), "false");

  app.changeSystem(false);
  assert.equal(app.document.documentElement.dataset.theme, "dark");
  const nextPage = bootAppearance({ stored: app.storage.value, systemDark: false });
  assert.equal(nextPage.document.documentElement.dataset.theme, "dark");
  assert.equal(
    nextPage.controls.find(({ dataset }) => dataset.appearanceOption === "dark")
      .getAttribute("aria-pressed"),
    "true",
  );
});

test("appearance still applies when local storage is unavailable", () => {
  const app = bootAppearance({ storageEnabled: false });
  app.changeControl("light");
  assert.equal(app.document.documentElement.dataset.theme, "light");
  assert.equal(app.document.documentElement.dataset.appearance, "light");
  assert.equal(
    app.controls.find(({ dataset }) => dataset.appearanceOption === "light")
      .getAttribute("aria-pressed"),
    "true",
  );
});
