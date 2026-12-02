const assetVersion = new URL(import.meta.url).searchParams.get("v") || "dev";
const { api, setCsrfToken } = await import(`./api.js?v=${assetVersion}`);
const { applyDynamicStyles, toast } = await import(`./ui.js?v=${assetVersion}`);
await window.NetlinguI18n?.ready;

const viewElement = document.getElementById("view");
const sidebar = document.getElementById("sidebar");
const shell = document.querySelector(".app-shell");
const scrim = document.getElementById("sidebar-scrim");
const menuButton = document.getElementById("menu-btn");
const dueBadge = document.getElementById("nav-due");
const mobileMedia = window.matchMedia("(max-width: 960px)");
const COLLAPSE_KEY = "nsg.sidebar.collapsed";

let sidebarCollapsed = false;
try {
  sidebarCollapsed = window.localStorage.getItem(COLLAPSE_KEY) === "1";
} catch {
  sidebarCollapsed = false;
}

const loadView = (path) => import(`${path}?v=${assetVersion}`);

const ROUTES = [
  {
    pattern: /^\/app\/?$/,
    nav: "dashboard",
    load: () => loadView("./views/dashboard.js"),
    view: "render",
  },
  {
    pattern: /^\/app\/review\/?$/,
    nav: "review",
    load: () => loadView("./views/review.js"),
    view: "render",
  },
  {
    pattern: /^\/app\/decks\/?$/,
    nav: "decks",
    load: () => loadView("./views/decks.js"),
    view: "list",
  },
  {
    pattern: /^\/app\/decks\/(\d+)\/?$/,
    nav: "decks",
    load: () => loadView("./views/decks.js"),
    view: "detail",
  },
  {
    pattern: /^\/app\/quizzes\/?$/,
    nav: "quizzes",
    load: () => loadView("./views/quizzes.js"),
    view: "list",
  },
  {
    pattern: /^\/app\/quizzes\/(\d+)\/?$/,
    nav: "quizzes",
    load: () => loadView("./views/quizzes.js"),
    view: "detail",
  },
  {
    pattern: /^\/app\/paths\/?$/,
    nav: "paths",
    load: () => loadView("./views/paths.js"),
    view: "list",
  },
  {
    pattern: /^\/app\/paths\/([a-z0-9-]+)\/?$/,
    nav: "paths",
    load: () => loadView("./views/paths.js"),
    view: "detail",
  },
  {
    pattern: /^\/app\/paths\/([a-z0-9-]+)\/([a-z0-9-]+)\/?$/,
    nav: "paths",
    load: () => loadView("./views/paths.js"),
    view: "lesson",
  },
  {
    pattern: /^\/app\/visuals\/?$/,
    nav: "visuals",
    load: () => loadView("./views/visuals.js"),
    view: "render",
  },
  {
    pattern: /^\/app\/exams\/?$/,
    nav: "exams",
    load: () => loadView("./views/exams.js"),
    view: "list",
  },
  {
    pattern: /^\/app\/exams\/(\d+)\/?$/,
    nav: "exams",
    load: () => loadView("./views/exams.js"),
    view: "detail",
  },
  {
    pattern: /^\/app\/projects\/?$/,
    nav: "projects",
    load: () => loadView("./views/projects.js"),
    view: "list",
  },
  {
    pattern: /^\/app\/projects\/([a-z0-9-]+)\/?$/,
    nav: "projects",
    load: () => loadView("./views/projects.js"),
    view: "detail",
  },
  {
    pattern: /^\/app\/scenarios\/?$/,
    nav: "scenarios",
    load: () => loadView("./views/scenarios.js"),
    view: "list",
  },
  {
    pattern: /^\/app\/scenarios\/([a-z0-9-]+)\/?$/,
    nav: "scenarios",
    load: () => loadView("./views/scenarios.js"),
    view: "detail",
  },
  {
    pattern: /^\/app\/tools\/?$/,
    nav: "tools",
    load: () => loadView("./views/tools.js"),
    view: "render",
  },
  {
    pattern: /^\/app\/sandbox\/?$/,
    nav: "sandbox",
    load: () => loadView("./views/sandbox.js"),
    view: "render",
  },
  {
    pattern: /^\/app\/labs\/?$/,
    nav: "labs",
    load: () => loadView("./views/labs.js"),
    view: "render",
  },
  {
    pattern: /^\/app\/simulator\/?$/,
    nav: "simulator",
    load: () => loadView("./views/simulator.js"),
    view: "render",
  },
  {
    pattern: /^\/app\/library\/?$/,
    nav: "library",
    load: () => loadView("./views/library.js"),
    view: "render",
  },
  {
    pattern: /^\/app\/notes\/?$/,
    nav: "notes",
    load: () => loadView("./views/notes.js"),
    view: "render",
  },
  {
    pattern: /^\/admin\/?$/,
    nav: "admin",
    role: "admin",
    load: () => loadView("./views/admin.js"),
    view: "render",
  },
];

let currentUser = null;
let currentCleanup = null;

function matchRoute(pathname) {
  for (const route of ROUTES) {
    const match = pathname.match(route.pattern);
    if (match) return { route, captures: match.slice(1) };
  }
  return null;
}

function setActiveNav(navId) {
  document.querySelectorAll(".nav-link[data-route]").forEach((link) => {
    link.classList.toggle("is-active", link.dataset.route === navId);
  });
  if (navId) linkFocus(navId);
}

function linkFocus(navId) {
  const active = document.querySelector(`.nav-link[data-route="${navId}"]`);
  if (active) active.setAttribute("aria-current", "page");
  document.querySelectorAll(".nav-link[aria-current]").forEach((link) => {
    if (link !== active) link.removeAttribute("aria-current");
  });
}

function syncMenuButton() {
  if (!menuButton) return;
  if (mobileMedia.matches) {
    const open = Boolean(sidebar?.classList.contains("is-open"));
    menuButton.setAttribute("aria-expanded", open ? "true" : "false");
    menuButton.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
    return;
  }
  menuButton.setAttribute("aria-expanded", sidebarCollapsed ? "false" : "true");
  menuButton.setAttribute("aria-label", sidebarCollapsed ? "Expand navigation" : "Collapse navigation");
}

function applyCollapsedState() {
  shell?.classList.toggle("is-collapsed", sidebarCollapsed);
  syncMenuButton();
}

function closeSidebar() {
  sidebar?.classList.remove("is-open");
  if (scrim) scrim.hidden = true;
  syncMenuButton();
}

function openSidebar() {
  sidebar?.classList.add("is-open");
  if (scrim) scrim.hidden = false;
  syncMenuButton();
}

function toggleCollapsed() {
  sidebarCollapsed = !sidebarCollapsed;
  try {
    window.localStorage.setItem(COLLAPSE_KEY, sidebarCollapsed ? "1" : "0");
  } catch {
    // Persistence is optional; the toggle still works without storage.
  }
  applyCollapsedState();
}

function runCleanup() {
  if (typeof currentCleanup === "function") {
    try {
      currentCleanup();
    } catch {
      // ignore cleanup failures
    }
  }
  currentCleanup = null;
}

function renderError(error) {
  const message =
    error && error.message ? error.message : "Something went wrong.";
  viewElement.innerHTML = `
    <div class="notice notice-bad" role="alert">
      <strong>Could not load this view.</strong>
      <p class="mb-0">${message.replace(/[<>&]/g, (character) => `&#${character.charCodeAt(0)};`)}</p>
      <div class="row mt-16">
        <button class="btn btn-small btn-ghost" type="button" data-retry>Try again</button>
        <a class="btn btn-small btn-ghost" href="/app" data-link>Dashboard</a>
      </div>
    </div>
  `;
  viewElement.querySelector("[data-retry]")?.addEventListener("click", () => {
    renderRoute({ force: true });
  });
}

async function renderRoute(options = {}) {
  const url = new URL(window.location.href);
  const matched = matchRoute(url.pathname);

  if (!matched) {
    if (url.pathname === "/app" || url.pathname === "/app/") {
      window.location.assign("/app");
      return;
    }
    setActiveNav("");
    viewElement.innerHTML = `
      <div class="empty">
        <strong>Page not found</strong>
        <p>That study-lab route does not exist.</p>
        <a class="btn btn-small btn-primary mt-16" href="/app" data-link>Back to dashboard</a>
      </div>
    `;
    return;
  }

  runCleanup();
  closeSidebar();
  if (matched.route.role && currentUser?.role !== matched.route.role) {
    setActiveNav("");
    viewElement.innerHTML = `
      <div class="empty">
        <strong>Admin access only</strong>
        <p>This area is limited to administrator accounts.</p>
        <a class="btn btn-small btn-primary mt-16" href="/app" data-link>Back to dashboard</a>
      </div>
    `;
    return;
  }
  setActiveNav(matched.route.nav);
  window.scrollTo(0, 0);

  viewElement.innerHTML = `
    <div class="loading-panel">
      <span class="spinner" aria-hidden="true"></span>
      <span>Loading study lab…</span>
    </div>
  `;

  try {
    const module = await matched.route.load();
    const fn = module[matched.route.view];
    if (typeof fn !== "function") {
      throw new Error(`View "${matched.route.view}" is not available.`);
    }
    const captures = matched.captures || [];
    const cleanup = await fn(viewElement, {
      api,
      user: currentUser,
      navigate,
      refreshDue,
    }, ...captures, url.searchParams);
    currentCleanup = cleanup;
    applyDynamicStyles(viewElement);
    window.NetlinguI18n?.apply(viewElement);
    viewElement.focus({ preventScroll: true });
  } catch (error) {
    console.error(error);
    renderError(error);
  }
}

function navigate(path, { replace = false } = {}) {
  const target = new URL(path, window.location.origin);
  if (target.origin !== window.location.origin) {
    window.location.assign(target.href);
    return;
  }
  if (replace) {
    window.history.replaceState({}, "", target.pathname + target.search);
  } else {
    window.history.pushState({}, "", target.pathname + target.search);
  }
  renderRoute();
}

async function refreshDue() {
  if (!dueBadge) return;
  try {
    const data = await api("/api/review/queue?limit=1");
    const total = Number(data.dueTotal || 0);
    if (total > 0) {
      dueBadge.textContent = total > 99 ? "99+" : String(total);
      dueBadge.hidden = false;
    } else {
      dueBadge.hidden = true;
    }
  } catch {
    dueBadge.hidden = true;
  }
}

document.addEventListener("click", (event) => {
  const anchor = event.target.closest("a[data-link]");
  if (!anchor) return;
  if (event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const url = new URL(anchor.href, window.location.href);
  if (url.origin !== window.location.origin) return;
  if (anchor.target && anchor.target !== "_self") return;
  if (url.pathname === window.location.pathname && !url.search) {
    event.preventDefault();
    renderRoute({ force: true });
    return;
  }
  event.preventDefault();
  navigate(url.pathname + url.search);
});

window.addEventListener("popstate", () => renderRoute());
window.addEventListener("nsg:languagechange", () => renderRoute({ force: true }));

menuButton?.addEventListener("click", () => {
  if (mobileMedia.matches) {
    if (sidebar?.classList.contains("is-open")) closeSidebar();
    else openSidebar();
    return;
  }
  toggleCollapsed();
});

mobileMedia.addEventListener("change", () => {
  closeSidebar();
  applyCollapsedState();
});

document.getElementById("sidebar-close")?.addEventListener("click", closeSidebar);
scrim?.addEventListener("click", closeSidebar);

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && sidebar?.classList.contains("is-open")) {
    closeSidebar();
    menuButton?.focus();
  }
});

window.addEventListener("beforeunload", runCleanup);

applyCollapsedState();

async function boot() {
  try {
    const me = await api("/api/me");
    currentUser = me.user;
    setCsrfToken(me.csrfToken);
  } catch (error) {
    if (error.status === 401) return;
    toast(error.message || "Could not start the study lab.", "error");
    return;
  }
  await renderRoute();
  refreshDue();
}

boot();
