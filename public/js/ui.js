const ESCAPE_MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value) {
  return String(value == null ? "" : value).replace(
    /[&<>"']/g,
    (character) => ESCAPE_MAP[character],
  );
}

class RawHtml {
  constructor(value) {
    this.value = String(value);
  }

  toString() {
    return this.value;
  }
}

export function raw(value) {
  return new RawHtml(value);
}

function renderValue(value) {
  if (value === null || value === undefined || value === false) return "";
  if (value instanceof RawHtml) return value.value;
  if (Array.isArray(value)) return value.map(renderValue).join("");
  return escapeHtml(value);
}

export function html(strings, ...values) {
  let output = strings[0];
  for (let index = 0; index < values.length; index += 1) {
    output += renderValue(values[index]) + strings[index + 1];
  }
  // Return a safe fragment so nested html`` calls compose instead of being
  // escaped as text by the parent template.
  return new RawHtml(output);
}

export function highlight(snippet) {
  const escaped = escapeHtml(snippet || "");
  return raw(
    escaped.replace(/\[\[/g, "<mark>").replace(/\]\]/g, "</mark>"),
  );
}

let relativeFormatter;
let relativeFormatterLocale;

function currentLocale() {
  return window.NetlinguI18n?.locale === "id" ? "id-ID" : "en-US";
}

export function formatRelative(timestamp) {
  if (!timestamp) return "Not recorded";
  const date = new Date(Number(timestamp));
  const diff = date.getTime() - Date.now();
  const absolute = Math.abs(diff);
  if (absolute < 45 * 1000) return "just now";
  const locale = currentLocale();
  if (!relativeFormatter || relativeFormatterLocale !== locale) {
    relativeFormatter = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    relativeFormatterLocale = locale;
  }
  if (absolute < 60 * 60 * 1000) {
    return relativeFormatter.format(Math.round(diff / (60 * 1000)), "minute");
  }
  if (absolute < 24 * 60 * 60 * 1000) {
    return relativeFormatter.format(
      Math.round(diff / (60 * 60 * 1000)),
      "hour",
    );
  }
  if (absolute < 30 * 24 * 60 * 60 * 1000) {
    return relativeFormatter.format(
      Math.round(diff / (24 * 60 * 60 * 1000)),
      "day",
    );
  }
  return date.toLocaleDateString(currentLocale(), {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatDate(timestamp) {
  if (!timestamp) return "Not recorded";
  return new Date(Number(timestamp)).toLocaleString(currentLocale(), {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatBytes(bytes) {
  const value = Number(bytes || 0);
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export function initials(name) {
  return String(name || "")
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function visibilityBadge(visibility) {
  const labels = { public: "Public", private: "Private", admin: "Admin only" };
  return raw(
    html`<span class="badge badge-${visibility}">${labels[visibility] || visibility}</span>`,
  );
}

export function statusBadge(status) {
  const labels = {
    not_started: "Not started",
    in_progress: "In progress",
    completed: "Completed",
  };
  const classes = {
    not_started: "badge",
    in_progress: "badge badge-warn",
    completed: "badge badge-ok",
  };
  return raw(
    html`<span class="${classes[status] || "badge"}">${labels[status] || status}</span>`,
  );
}

export function difficultyBadge(difficulty) {
  const labels = {
    beginner: "Beginner",
    intermediate: "Intermediate",
    advanced: "Advanced",
  };
  return raw(
    html`<span class="badge">${labels[difficulty] || difficulty}</span>`,
  );
}

export function tagRow(tags) {
  const list = String(tags || "")
    .split(/[,\s]+/)
    .map((tag) => tag.trim())
    .filter(Boolean);
  if (list.length === 0) return raw("");
  return raw(
    html`<span class="tag-row">${list.map(
      (tag) => html`<span class="tag">${tag}</span>`,
    )}</span>`,
  );
}

export function emptyState(title, message, action = "") {
  return raw(html`
    <div class="empty">
      <strong>${title}</strong>
      <p>${message}</p>
      ${action}
    </div>
  `);
}

export function applyDynamicStyles(root = document) {
  root.querySelectorAll("[data-progress]").forEach((element) => {
    const value = Number(element.dataset.progress || 0);
    element.style.width = `${Math.max(0, Math.min(100, value))}%`;
  });
  root.querySelectorAll("[data-scale]").forEach((element) => {
    const value = Number(element.dataset.scale || 0);
    const clamped = Math.max(0, Math.min(1, value));
    element.style.transform = `scaleX(${clamped})`;
  });
}

export function setTitle(kicker, title) {
  const kickerElement = document.getElementById("page-kicker");
  const titleElement = document.getElementById("page-title");
  if (kickerElement) kickerElement.textContent = kicker;
  if (titleElement) titleElement.textContent = title;
  document.title = `${title} · Netlingu`;
}

export function toast(message, type = "info", timeout = 4200) {
  const container = document.getElementById("toasts");
  if (!container) return;
  const element = document.createElement("div");
  element.className = `toast${type === "error" ? " is-error" : type === "success" ? " is-success" : ""}`;
  element.setAttribute("role", type === "error" ? "alert" : "status");
  element.textContent = message;
  container.appendChild(element);
  window.setTimeout(() => {
    element.style.opacity = "0";
    window.setTimeout(() => element.remove(), 180);
  }, timeout);
}

export function confirmAction(message) {
  return window.confirm(message);
}

export function showError(container, error, retry) {
  const message =
    error && error.message ? error.message : "Something went wrong.";
  container.innerHTML = html`
    <div class="notice notice-bad" role="alert">
      <strong>Could not load this view.</strong>
      <p class="mb-0 mt-0">${message}</p>
      ${retry ? html`<button class="btn btn-small mt-16" data-retry type="button">Try again</button>` : ""}
    </div>
  `;
  if (retry) {
    container.querySelector("[data-retry]")?.addEventListener("click", retry);
  }
}

export function loading(label = "Loading…") {
  return raw(html`
    <div class="loading-panel">
      <span class="spinner" aria-hidden="true"></span>
      <span>${label}</span>
    </div>
  `);
}

export function pageHead(title, description, actions = "", kicker = "STUDY LAB") {
  return raw(html`
    <header class="page-head">
      <div>
        <p class="mono muted small mb-0">${kicker}</p>
        <h1>${title}</h1>
        ${description ? html`<p>${description}</p>` : ""}
      </div>
      ${actions ? html`<div class="page-actions">${actions}</div>` : ""}
    </header>
  `);
}
