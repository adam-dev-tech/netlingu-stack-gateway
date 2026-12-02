import {
  html,
  raw,
  pageHead,
  emptyState,
  setTitle,
  toast,
  confirmAction,
  formatRelative,
} from "../ui.js";

function noteItem(note, activeId) {
  return html`
    <button
      class="note-item${note.id === activeId ? " is-active" : ""}"
      type="button"
      data-note="${note.id}"
    >
      <strong>${note.title}</strong>
      <span>${note.topic ? `${note.topic} · ` : ""}${formatRelative(note.updated_at)}</span>
    </button>
  `;
}

export async function render(container, ctx) {
  setTitle("NOTES", "Notes");
  const { notes } = await ctx.api("/api/notes");
  let activeId = notes.length ? notes[0].id : null;
  let dirty = false;

  function editorFor(note) {
    return html`
      <section class="note-editor" aria-labelledby="note-editor-title">
        <div class="panel-head">
          <div>
            <h2 id="note-editor-title">${note ? "Edit note" : "New note"}</h2>
            <p>${note ? `Last updated ${formatRelative(note.updated_at)}` : (ctx.user.guest ? "Private to this browser." : "Private to your account.")}</p>
          </div>
          ${note
            ? html`<button class="btn btn-small btn-danger" type="button" id="delete-note">Delete</button>`
            : ""}
        </div>
        <form id="note-form" class="form-grid">
          <label class="field span-2">
            <span>Title</span>
            <input type="text" name="title" maxlength="200" required value="${note ? note.title : ""}" placeholder="e.g. OSPF neighbour states">
          </label>
          <label class="field">
            <span>Topic</span>
            <input type="text" name="topic" maxlength="100" value="${note ? note.topic : ""}" placeholder="routing">
          </label>
          <div class="span-2"></div>
          <label class="field span-2">
            <span>Body</span>
            <textarea name="body" maxlength="50000" rows="16" placeholder="Commands, mnemonics, lab observations…">${note ? note.body : ""}</textarea>
          </label>
          <div class="form-actions span-2">
            <button class="btn btn-primary" type="submit">${note ? "Save changes" : "Create note"}</button>
            ${note ? html`<span class="muted small" id="dirty-hint"></span>` : ""}
          </div>
        </form>
      </section>
    `;
  }

  function renderLayout() {
    const active = notes.find((note) => note.id === activeId) || null;
    container.innerHTML = html`
      ${pageHead(
        "Notes",
        "A private notebook for commands, mnemonics, and what the labs taught you.",
        html`<button class="btn btn-primary" type="button" id="new-note">New note</button>`,
        "NOTEBOOK",
      )}

      ${notes.length
        ? html`
            <div class="notes-layout">
              <div class="note-list" role="list" aria-label="Saved notes">
                ${notes.map((note) => noteItem(note, activeId))}
              </div>
              <div id="note-editor-host">${editorFor(active)}</div>
            </div>
          `
        : html`
            <div class="notes-layout">
              <div class="note-list" role="list" aria-label="Saved notes">
                ${emptyState("No notes yet", "Create your first note to start your notebook.")}
              </div>
              <div id="note-editor-host">${editorFor(null)}</div>
            </div>
          `}
    `;
    bind();
  }

  function bind() {
    container.querySelector("#new-note")?.addEventListener("click", () => {
      activeId = null;
      container.querySelector("#note-editor-host").innerHTML = editorFor(null);
      bindEditor(null);
      container.querySelector('input[name="title"]')?.focus();
    });

    container.querySelectorAll("[data-note]").forEach((button) => {
      button.addEventListener("click", () => {
        activeId = Number(button.dataset.note);
        renderLayout();
      });
    });

    bindEditor(notes.find((note) => note.id === activeId) || null);
  }

  function bindEditor(note) {
    const form = container.querySelector("#note-form");
    if (!form) return;
    form.addEventListener("input", () => {
      dirty = true;
      const hint = form.querySelector("#dirty-hint");
      if (hint) hint.textContent = "Unsaved changes";
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const data = new FormData(form);
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      const payload = {
        title: String(data.get("title") || ""),
        topic: String(data.get("topic") || ""),
        body: String(data.get("body") || ""),
      };
      try {
        if (note) {
          const result = await ctx.api(`/api/notes/${note.id}`, {
            method: "PATCH",
            body: payload,
          });
          const index = notes.findIndex((item) => item.id === note.id);
          if (index >= 0) notes[index] = result.note;
          toast("Note saved.", "success");
        } else {
          const result = await ctx.api("/api/notes", { method: "POST", body: payload });
          notes.unshift(result.note);
          activeId = result.note.id;
          toast("Note created.", "success");
        }
        dirty = false;
        renderLayout();
      } catch (error) {
        toast(error.message, "error");
        button.disabled = false;
      }
    });

    container.querySelector("#delete-note")?.addEventListener("click", async () => {
      if (!note || !confirmAction(`Delete “${note.title}”?`)) return;
      try {
        await ctx.api(`/api/notes/${note.id}`, { method: "DELETE" });
        const index = notes.findIndex((item) => item.id === note.id);
        if (index >= 0) notes.splice(index, 1);
        activeId = notes.length ? notes[0].id : null;
        toast("Note deleted.", "success");
        renderLayout();
      } catch (error) {
        toast(error.message, "error");
      }
    });
  }

  renderLayout();

  return () => {
    if (dirty) {
      // Nothing to flush automatically; the editor simply unmounts on navigation.
      dirty = false;
    }
  };
}
