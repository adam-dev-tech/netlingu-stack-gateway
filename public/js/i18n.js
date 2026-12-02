(() => {
  const LANGUAGE_KEY = "nsg.language";
  const textSources = new WeakMap();
  const attributeSources = new WeakMap();
  let locale = "en";
  let strings = {};
  let observer;

  function readLocale() {
    try {
      const saved = window.localStorage.getItem(LANGUAGE_KEY);
      if (saved === "en" || saved === "id") return saved;
    } catch {
      // Cookie fallback keeps the preference available without local storage.
    }
    const cookie = document.cookie
      .split("; ")
      .find((part) => part.startsWith("nsg_language="));
    const saved = cookie ? cookie.slice("nsg_language=".length) : "";
    return saved === "en" || saved === "id" ? saved : "en";
  }

  function translateTextNode(node) {
    const state = textSources.get(node);
    const current = node.nodeValue || "";
    const rendered = state && current === state.rendered ? state.source : current;
    const leading = rendered.match(/^\s*/)?.[0] || "";
    const rest = rendered.slice(leading.length);
    const trailing = rest.match(/\s*$/)?.[0] || "";
    const source = rest.slice(0, rest.length - trailing.length);
    if (!source) return;
    const lookup = source.replace(/\s+/g, " ").trim();
    const translated = locale === "id" ? strings[lookup] || source : source;
    const next = `${leading}${translated}${trailing}`;
    if (next !== current) node.nodeValue = next;
    textSources.set(node, { source, rendered: next });
  }

  function translateAttributes(element) {
    for (const attribute of ["aria-label", "aria-description", "title", "placeholder", "alt"]) {
      if (!element.hasAttribute(attribute)) continue;
      let states = attributeSources.get(element);
      if (!states) {
        states = new Map();
        attributeSources.set(element, states);
      }
      const current = element.getAttribute(attribute) || "";
      const state = states.get(attribute);
      const source = state && current === state.rendered ? state.source : current;
      const translated = locale === "id" ? strings[source] || source : source;
      if (translated !== current) element.setAttribute(attribute, translated);
      states.set(attribute, { source, rendered: translated });
    }
  }

  function apply(root) {
    if (!root) return;
    const visit = (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const parent = node.parentElement;
        if (parent && !parent.closest("script, style, code, pre, textarea, input, select")) {
          translateTextNode(node);
        }
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_NODE) return;
      if (node.nodeType === Node.ELEMENT_NODE) translateAttributes(node);
      for (const child of node.childNodes) visit(child);
    };
    visit(root);
  }

  function syncLanguageOptions() {
    for (const button of document.querySelectorAll("[data-language-option]")) {
      button.setAttribute(
        "aria-pressed",
        button.dataset.languageOption === locale ? "true" : "false",
      );
    }
  }

  function setLocale(nextLocale) {
    if (nextLocale !== "en" && nextLocale !== "id") return;
    locale = nextLocale;
    document.documentElement.lang = locale;
    syncLanguageOptions();
    try {
      window.localStorage.setItem(LANGUAGE_KEY, locale);
    } catch {
      // Cookie persistence still works when local storage is unavailable.
    }
    document.cookie = `nsg_language=${locale}; Max-Age=31536000; Path=/; SameSite=Lax`;
    apply(document);
    window.dispatchEvent(new CustomEvent("nsg:languagechange", { detail: { locale } }));
  }

  const ready = fetch("/locales/id.json", { credentials: "same-origin" })
    .then((response) => {
      if (!response.ok) throw new Error(`Could not load Indonesian translations (${response.status})`);
      return response.json();
    })
    .then((catalog) => {
      strings = catalog.ui || {};
      locale = readLocale();
      document.documentElement.lang = locale;
      for (const button of document.querySelectorAll("[data-language-option]")) {
        button.addEventListener("click", () => {
          setLocale(button.dataset.languageOption);
        });
      }
      syncLanguageOptions();
      apply(document);
      observer = new MutationObserver((records) => {
        for (const record of records) {
          if (record.type === "childList") {
            for (const node of record.addedNodes) apply(node);
          } else if (record.type === "characterData") {
            apply(record.target);
          } else if (record.type === "attributes") {
            apply(record.target);
          }
        }
      });
      observer.observe(document.documentElement, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["aria-label", "aria-description", "title", "placeholder", "alt"],
      });
      return locale;
    })
    .catch((error) => {
      console.error(error);
      return "en";
    });

  window.NetlinguI18n = { apply, get locale() { return locale; }, ready, setLocale };
})();
