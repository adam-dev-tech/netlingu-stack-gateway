import {
  html,
  raw,
  pageHead,
  emptyState,
  visibilityBadge,
  setTitle,
  toast,
  confirmAction,
  formatRelative,
  formatBytes,
} from "../ui.js";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "import", label: "Import" },
  { id: "content", label: "Content" },
  { id: "users", label: "Users" },
];

const VISIBILITIES = ["public", "private", "admin"];

function visibilitySelect(type, id, current) {
  return html`
    <select data-visibility data-type="${type}" data-id="${id}" aria-label="Visibility">
      ${VISIBILITIES.map(
        (value) => html`<option value="${value}" ${value === current ? "selected" : ""}>${value}</option>`,
      )}
    </select>
  `;
}

function contentTable(title, type, rows, columns) {
  return html`
    <section class="panel" aria-labelledby="content-${type}">
      <div class="panel-head">
        <div>
          <h2 id="content-${type}">${title}</h2>
          <p>${rows.length} item${rows.length === 1 ? "" : "s"}</p>
        </div>
      </div>
      ${rows.length
        ? html`
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    ${columns.map((column) => html`<th>${column.label}</th>`)}
                    <th>Visibility</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${rows.map(
                    (row) => html`
                      <tr>
                        ${columns.map((column) => html`<td>${column.value(row)}</td>`)}
                        <td>${visibilitySelect(type, row.id, row.visibility)}</td>
                        <td>
                          <div class="row">
                            ${type === "documents"
                              ? html`<button class="btn btn-small btn-ghost" type="button" data-draft="${row.id}">Auto-draft</button>`
                              : ""}
                            <button class="btn btn-small btn-danger" type="button" data-delete-content data-type="${type}" data-id="${row.id}">Delete</button>
                          </div>
                        </td>
                      </tr>
                    `,
                  )}
                </tbody>
              </table>
            </div>
          `
        : emptyState("Nothing here yet", `${title} imported or created by an admin will appear here.`)}
    </section>
  `;
}

export async function render(container, ctx, params, query) {
  setTitle("ADMIN", "Admin");
  let activeTab = TABS.some((tab) => tab.id === query.get("tab"))
    ? query.get("tab")
    : "overview";
  let pollTimer = null;

  container.innerHTML = html`
    ${pageHead(
      "Admin",
      "Import material, review drafts, control visibility, and manage accounts.",
      "",
      "OPERATE",
    )}
    <nav class="admin-tabs" aria-label="Admin sections">
      ${TABS.map(
        (tab) => html`
          <a
            class="admin-tab${tab.id === activeTab ? " is-active" : ""}"
            href="/admin?tab=${tab.id}"
            data-admin-tab="${tab.id}"
          >${tab.label}</a>
        `,
      )}
    </nav>
    <div id="admin-body">
      <div class="loading-panel"><span class="spinner" aria-hidden="true"></span><span>Loading admin…</span></div>
    </div>
  `;

  const body = container.querySelector("#admin-body");

  container.querySelectorAll("[data-admin-tab]").forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      activeTab = link.dataset.adminTab;
      container.querySelectorAll("[data-admin-tab]").forEach((tab) => {
        tab.classList.toggle("is-active", tab.dataset.adminTab === activeTab);
      });
      window.history.replaceState({}, "", `/admin?tab=${activeTab}`);
      loadTab();
    });
  });

  function stopPolling() {
    if (pollTimer) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  async function loadTab() {
    stopPolling();
    body.innerHTML = html`
      <div class="loading-panel loading-panel-compact">
        <span class="spinner" aria-hidden="true"></span><span>Loading…</span>
      </div>
    `;
    try {
      if (activeTab === "overview") await loadOverview();
      else if (activeTab === "import") await loadImport();
      else if (activeTab === "content") await loadContent();
      else await loadUsers();
    } catch (error) {
      body.innerHTML = html`
        <div class="notice notice-bad" role="alert">
          <strong>Could not load this section.</strong>
          <p class="mb-0">${error.message}</p>
        </div>
      `;
    }
  }

  async function loadOverview() {
    const stats = await ctx.api("/api/admin/overview");
    body.innerHTML = html`
      <section class="stat-grid" aria-label="Platform statistics">
        ${[
          ["Users", stats.users, "accounts"],
          ["Decks", stats.decks, `${stats.cards} cards`],
          ["Drafts", stats.drafts, "need review"],
          ["Quizzes", stats.quizzes, `${stats.questions} questions`],
          ["Labs", stats.labs, "tracked labs"],
          ["Documents", stats.documents, "in the library"],
          ["Imports running", stats.importsActive, "queued or running"],
          ["Notes", stats.notes, "written by users"],
        ]
          .map(
            ([label, value, sub]) => html`
              <article class="stat-card${label === "Drafts" && value > 0 ? " is-accent" : ""}">
                <span class="stat-label">${label}</span>
                <span class="stat-value">${value}</span>
                <span class="stat-sub">${sub}</span>
              </article>
            `,
          )}
      </section>

      <section class="panel">
        <div class="panel-head">
          <div>
            <h2>Content policy</h2>
            <p>Imported CCNA, MTCNA, and Anki material defaults to admin-only.</p>
          </div>
          <span class="badge badge-admin">admin-gated</span>
        </div>
        <p class="muted small mb-0">
          Nothing imported becomes visible to public users until you change its visibility
          to <strong>public</strong> on the Content tab. Draft cards never enter a public
          review queue until they are published.
        </p>
        <div class="row mt-24">
          <button class="btn btn-primary" type="button" data-goto="import">Import a file</button>
          <button class="btn btn-ghost" type="button" data-goto="content">Review content</button>
          <button class="btn btn-ghost" type="button" data-goto="users">Manage users</button>
        </div>
      </section>
    `;
    body.querySelectorAll("[data-goto]").forEach((button) => {
      button.addEventListener("click", () => {
        activeTab = button.dataset.goto;
        container.querySelectorAll("[data-admin-tab]").forEach((tab) => {
          tab.classList.toggle("is-active", tab.dataset.adminTab === activeTab);
        });
        loadTab();
      });
    });
  }

  async function loadImport() {
    const { imports } = await ctx.api("/api/admin/imports");
    body.innerHTML = html`
      <section class="panel" aria-labelledby="import-title">
        <div class="panel-head">
          <div>
            <h2 id="import-title">Import material</h2>
            <p>PDF (indexed + searchable), Anki .apkg (legacy collection format), or structured .json.</p>
          </div>
        </div>
        <form class="import-form" id="import-form">
          <label class="field">
            <span>File</span>
            <input type="file" name="file" accept=".pdf,.apkg,.json" required>
          </label>
          <label class="field">
            <span>Type</span>
            <select name="kind">
              <option value="pdf">PDF document</option>
              <option value="apkg">Anki deck (.apkg)</option>
              <option value="json">Structured JSON</option>
            </select>
          </label>
          <label class="field">
            <span>Title (optional)</span>
            <input type="text" name="title" maxlength="200" placeholder="Defaults to the filename">
          </label>
          <label class="field">
            <span>Visibility</span>
            <select name="visibility">
              <option value="admin" selected>Admin only (recommended)</option>
              <option value="private">Private</option>
              <option value="public">Public</option>
            </select>
          </label>
          <div class="form-actions span-2">
            <button class="btn btn-primary" type="submit">Upload and import</button>
            <span class="muted small">Max ${formatBytes(100 * 1024 * 1024)} per file.</span>
          </div>
        </form>
        <p class="notice notice-warn mt-24">
          JSON shape: <code class="mono">{ "decks": [{ "name": "...", "cards": [{ "front": "...", "back": "..." }] }],
          "quizzes": [{ "title": "...", "questions": [{ "prompt": "...", "choices": ["a","b"], "correctIndex": 0 }] }],
          "labs": [{ "title": "...", "objectives": [], "steps": [] }] }</code>
        </p>
      </section>

      <section class="panel mt-24" aria-labelledby="imports-title">
        <div class="panel-head">
          <div>
            <h2 id="imports-title">Recent imports</h2>
            <p>The list refreshes while a job is running.</p>
          </div>
        </div>
        <div id="imports-list">
          ${importsTable(imports)}
        </div>
      </section>
    `;

    body.querySelector("#import-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      try {
        const formData = new FormData(form);
        await ctx.api("/api/admin/import", { method: "POST", body: formData });
        toast("Import queued.", "success");
        form.reset();
        await refreshImports();
      } catch (error) {
        toast(error.message, "error");
      } finally {
        button.disabled = false;
      }
    });

    stopPolling();
    pollTimer = window.setInterval(async () => {
      if (!document.body.contains(body)) {
        stopPolling();
        return;
      }
      try {
        const data = await ctx.api("/api/admin/imports");
        const host = body.querySelector("#imports-list");
        if (host) host.innerHTML = importsTable(data.imports);
        if (!data.imports.some((job) => ["queued", "running"].includes(job.status))) {
          stopPolling();
        }
      } catch {
        stopPolling();
      }
    }, 2000);
  }

  async function refreshImports() {
    const data = await ctx.api("/api/admin/imports");
    const host = body.querySelector("#imports-list");
    if (host) host.innerHTML = importsTable(data.imports);
  }

  function importsTable(imports) {
    if (!imports.length) {
      return emptyState("No imports yet", "Upload a PDF, .apkg, or JSON file to begin.");
    }
    return html`
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>File</th>
              <th>Kind</th>
              <th>Status</th>
              <th>Message</th>
              <th>When</th>
            </tr>
          </thead>
          <tbody>
            ${imports.map(
              (job) => html`
                <tr>
                  <td>
                    <strong>${job.title || job.filename}</strong>
                    <div class="muted small">${job.filename}</div>
                  </td>
                  <td><span class="tag">${job.kind}</span></td>
                  <td>
                    <span class="badge ${
                      job.status === "completed"
                        ? "badge-ok"
                        : job.status === "failed"
                          ? "badge-bad"
                          : "badge-warn"
                    }">${job.status}</span>
                    <div class="muted small">${job.visibility}</div>
                  </td>
                  <td class="muted small">${job.message || "No status message"}</td>
                  <td class="muted small">${formatRelative(job.created_at)}</td>
                </tr>
              `,
            )}
          </tbody>
        </table>
      </div>
    `;
  }

  async function loadContent() {
    const data = await ctx.api("/api/admin/content");
    body.innerHTML = html`
      <div class="admin-section">
        ${contentTable("Decks", "decks", data.decks, [
          {
            label: "Name",
            value: (row) => html`<strong>${row.name}</strong><div class="muted small">${row.card_count} cards${row.draft_count ? ` · ${row.draft_count} drafts` : ""}</div>`,
          },
          { label: "Source", value: (row) => html`<span class="tag">${row.source}</span>` },
        ])}
        ${contentTable("Quizzes", "quizzes", data.quizzes, [
          {
            label: "Title",
            value: (row) => html`<strong>${row.title}</strong><div class="muted small">${row.question_count} questions</div>`,
          },
          { label: "Source", value: (row) => html`<span class="tag">${row.source}</span>` },
        ])}
        ${contentTable("Labs", "labs", data.labs, [
          {
            label: "Title",
            value: (row) => html`<strong>${row.title}</strong><div class="muted small">${row.topic || "no topic"} · ${row.difficulty}</div>`,
          },
          { label: "Source", value: (row) => html`<span class="tag">${row.source}</span>` },
        ])}
        ${contentTable("Documents", "documents", data.documents, [
          {
            label: "Title",
            value: (row) => html`<strong>${row.title}</strong><div class="muted small">${row.filename}</div>`,
          },
          {
            label: "Size",
            value: (row) => html`<span class="mono small">${row.page_count}p · ${formatBytes(row.size_bytes)}</span>`,
          },
        ])}
      </div>
    `;

    body.querySelectorAll("[data-visibility]").forEach((select) => {
      select.addEventListener("change", async () => {
        const { type, id } = select.dataset;
        select.disabled = true;
        try {
          await ctx.api(`/api/admin/content/${type}/${id}`, {
            method: "PATCH",
            body: { visibility: select.value },
          });
          toast(`Visibility set to ${select.value}.`, "success");
        } catch (error) {
          toast(error.message, "error");
        } finally {
          select.disabled = false;
        }
      });
    });

    body.querySelectorAll("[data-delete-content]").forEach((button) => {
      button.addEventListener("click", async () => {
        const { type, id } = button.dataset;
        if (!confirmAction(`Delete this ${type.slice(0, -1)} permanently?`)) return;
        button.disabled = true;
        try {
          await ctx.api(`/api/admin/content/${type}/${id}`, { method: "DELETE" });
          toast("Content deleted.", "success");
          await loadContent();
        } catch (error) {
          toast(error.message, "error");
          button.disabled = false;
        }
      });
    });

    body.querySelectorAll("[data-draft]").forEach((button) => {
      button.addEventListener("click", async () => {
        const documentId = Number(button.dataset.draft);
        const raw = window.prompt("How many draft cards should be generated? (1–200)", "40");
        if (raw === null) return;
        const limit = Number.parseInt(raw, 10);
        if (!Number.isFinite(limit)) return;
        button.disabled = true;
        try {
          const result = await ctx.api("/api/admin/auto-draft", {
            method: "POST",
            body: { documentId, limit },
          });
          toast(`Drafted ${result.cards} cards into “${result.name}”.`, "success");
          await loadContent();
        } catch (error) {
          toast(error.message, "error");
          button.disabled = false;
        }
      });
    });
  }

  async function loadUsers() {
    const { users } = await ctx.api("/api/admin/users");
    body.innerHTML = html`
      <section class="panel" aria-labelledby="users-title">
        <div class="panel-head">
          <div>
            <h2 id="users-title">Users</h2>
            <p>${users.length} account${users.length === 1 ? "" : "s"}</p>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>User</th>
                <th>Role</th>
                <th>Reviews</th>
                <th>Quizzes</th>
                <th>Notes</th>
                <th>Last login</th>
              </tr>
            </thead>
            <tbody>
              ${users.map(
                (user) => html`
                  <tr>
                    <td>
                      <strong>${user.name}</strong>
                      <div class="muted small">${user.email}</div>
                    </td>
                    <td>
                      <select data-user-role data-id="${user.id}" aria-label="Role for ${user.email}">
                        <option value="user" ${user.role === "user" ? "selected" : ""}>user</option>
                        <option value="admin" ${user.role === "admin" ? "selected" : ""}>admin</option>
                      </select>
                    </td>
                    <td class="mono small">${user.reviewed_cards}</td>
                    <td class="mono small">${user.quiz_attempts}</td>
                    <td class="mono small">${user.notes}</td>
                    <td class="muted small">${user.last_login_at ? formatRelative(user.last_login_at) : "never"}</td>
                  </tr>
                `,
              )}
            </tbody>
          </table>
        </div>
      </section>
    `;

    body.querySelectorAll("[data-user-role]").forEach((select) => {
      select.addEventListener("change", async () => {
        select.disabled = true;
        try {
          await ctx.api(`/api/admin/users/${select.dataset.id}`, {
            method: "PATCH",
            body: { role: select.value },
          });
          toast("Role updated.", "success");
        } catch (error) {
          toast(error.message, "error");
          select.value = select.value === "admin" ? "user" : "admin";
        } finally {
          select.disabled = false;
        }
      });
    });
  }

  await loadTab();

  return stopPolling;
}
