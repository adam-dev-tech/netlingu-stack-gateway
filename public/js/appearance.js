(() => {
  const STORAGE_KEY = "netlingu.appearance";
  const OPTIONS = new Set(["light", "dark", "auto"]);
  const root = document.documentElement;
  const media = window.matchMedia?.("(prefers-color-scheme: dark)");
  let preference = "auto";

  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (OPTIONS.has(stored)) preference = stored;
  } catch {
    preference = "auto";
  }

  function applyAppearance() {
    const theme =
      preference === "auto"
        ? media?.matches
          ? "dark"
          : "light"
        : preference;
    root.dataset.theme = theme;
    root.dataset.appearance = preference;
    const colorScheme = document.querySelector('meta[name="color-scheme"]');
    if (colorScheme) colorScheme.content = theme;
    document.querySelectorAll("[data-appearance-option]").forEach((control) => {
      control.setAttribute(
        "aria-pressed",
        control.dataset.appearanceOption === preference ? "true" : "false",
      );
    });
  }

  function setPreference(value) {
    if (!OPTIONS.has(value)) return;
    preference = value;
    try {
      window.localStorage.setItem(STORAGE_KEY, preference);
    } catch {
      // The selected mode still applies for this page when storage is unavailable.
    }
    applyAppearance();
  }

  function bindControls() {
    document.querySelectorAll("[data-appearance-option]").forEach((control) => {
      control.addEventListener("click", () => {
        setPreference(control.dataset.appearanceOption);
      });
    });
    applyAppearance();
  }

  applyAppearance();
  if (media?.addEventListener) {
    media.addEventListener("change", () => {
      if (preference === "auto") applyAppearance();
    });
  } else {
    media?.addListener?.(() => {
      if (preference === "auto") applyAppearance();
    });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindControls, { once: true });
  } else {
    bindControls();
  }
})();
