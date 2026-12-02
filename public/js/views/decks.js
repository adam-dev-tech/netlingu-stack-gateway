import {
  html,
  raw,
  pageHead,
  emptyState,
  visibilityBadge,
  statusBadge,
  tagRow,
  setTitle,
  toast,
  confirmAction,
  formatRelative,
} from "../ui.js";

export async function list(container, ctx) {
  setTitle("DECKS", "Decks");
  const { decks } = await ctx.api("/api/decks");

  const grid = decks.length
    ? html`
        <div class="deck-grid">
          ${decks.map(
            (deck) => html`
              <article class="deck-card">
                <div class="row-between">
                  <h3><a href="/app/decks/${deck.id}" data-link>${deck.name}</a></h3>
                  ${visibilityBadge(deck.visibility)}
                </div>
                <p>${deck.description || "No description yet."}</p>
                <div class="deck-meta">
                  <span class="deck-count">${deck.card_count} card${deck.card_count === 1 ? "" : "s"}</span>
                  ${deck.due_count > 0 ? html`<span class="badge badge-public">${deck.due_count} due</span>` : html`<span class="badge">clear</span>`}
                </div>
                <div class="row">
                  <a class="btn btn-small btn-ghost" href="/app/decks/${deck.id}" data-link>Open</a>
                  ${deck.due_count > 0 ? html`<a class="btn btn-small btn-primary" href="/app/review" data-link>Review</a>` : ""}
                  ${deck.can_manage ? html`<span class="tag">editable</span>` : ""}
                </div>
              </article>
            `,
          )}
        </div>
      `
    : emptyState(
        "No decks yet",
        ctx.user.guest
          ? "Decks published by the site owner appear here."
          : "Create a private deck and add your first card, or wait for an admin to publish one.",
      );

  container.innerHTML = html`
    ${pageHead(
      "Decks",
      "Spaced-repetition decks across the material you are studying.",
      ctx.user.guest
        ? ""
        : html`<button class="btn btn-primary" type="button" id="toggle-new-deck">New deck</button>`,
    )}

    ${ctx.user.guest
      ? ""
      : html`
    <section class="panel ${decks.length ? "mb-0" : "mt-24"}" aria-labelledby="new-deck-title">
      <details id="new-deck-panel">
        <summary class="row-between cursor-pointer">
          <span>
            <strong id="new-deck-title">Create a deck</strong>
            <span class="muted small"> · private to your account</span>
          </span>
          <span class="tag">+</span>
        </summary>
        <form class="form-grid mt-16" id="new-deck-form">
          <label class="field span-2">
            <span>Deck name</span>
            <input type="text" name="name" maxlength="120" required placeholder="e.g. OSPF commands">
          </label>
          <label class="field span-2">
            <span>Description</span>
            <textarea name="description" maxlength="1000" rows="2" placeholder="What is this deck for?"></textarea>
          </label>
          <div class="form-actions span-2">
            <button class="btn btn-primary" type="submit">Create deck</button>
          </div>
        </form>
      </details>
    </section>
    `}

    <div class="mt-24">${grid}</div>
  `;

  const panel = container.querySelector("#new-deck-panel");
  container.querySelector("#toggle-new-deck")?.addEventListener("click", () => {
    panel.open = !panel.open;
    if (panel.open) panel.querySelector('input[name="name"]')?.focus();
  });

  container.querySelector("#new-deck-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const result = await ctx.api("/api/decks", {
        method: "POST",
        body: {
          name: String(data.get("name") || ""),
          description: String(data.get("description") || ""),
        },
      });
      toast("Deck created.", "success");
      ctx.navigate(`/app/decks/${result.id}`);
    } catch (error) {
      toast(error.message, "error");
      button.disabled = false;
    }
  });
}

export async function detail(container, ctx, deckId) {
  setTitle("DECK", "Deck detail");
  const { deck, cards } = await ctx.api(`/api/decks/${deckId}/cards`);
  setTitle("DECK", deck.name);

  const canManage = deck.can_manage;
  const published = cards.filter((card) => card.status === "published").length;
  const drafts = cards.filter((card) => card.status === "draft").length;

  const cardRows = cards.length
    ? html`
        <div class="card-list" role="list">
          ${cards.map(
            (card) => html`
              <article class="card-row ${card.status === "draft" ? "draft-row" : ""}" data-card-id="${card.id}">
                <div>
                  <p class="front">${card.front}</p>
                  <p class="back">${card.back || "No answer text."}</p>
                  <div class="row mt-16">
                    ${tagRow(card.tags)}
                    ${card.status === "draft" ? html`<span class="badge badge-draft">draft</span>` : ""}
                    ${card.due_at ? html`<span class="tag">due ${formatRelative(card.due_at)}</span>` : html`<span class="tag">new</span>`}
                  </div>
                </div>
                ${canManage
                  ? html`
                      <div class="actions">
                        ${card.status === "draft"
                          ? html`<button class="btn btn-small btn-ghost" type="button" data-publish="${card.id}">Publish</button>`
                          : ""}
                        <button class="btn btn-small btn-ghost" type="button" data-edit="${card.id}">Edit</button>
                        <button class="btn btn-small btn-danger" type="button" data-delete="${card.id}" aria-label="Delete card">Delete</button>
                      </div>
                    `
                  : ""}
              </article>
            `,
          )}
        </div>
      `
    : emptyState(
        "No cards yet",
        canManage
          ? "Add a card below. Published cards enter the review queue immediately."
          : "This deck does not have any published cards yet.",
      );

  container.innerHTML = html`
    ${pageHead(
      deck.name,
      deck.description || "A deck in your study lab.",
      html`
        <a class="btn btn-ghost" href="/app/decks" data-link>All decks</a>
        ${deck.due_count === undefined ? "" : html`<a class="btn btn-primary" href="/app/review" data-link>Review</a>`}
        ${canManage ? html`<button class="btn btn-danger" type="button" id="delete-deck">Delete deck</button>` : ""}
      `,
      "DECK",
    )}

    <section class="stat-grid" aria-label="Deck statistics">
      <article class="stat-card is-accent">
        <span class="stat-label">Published</span>
        <span class="stat-value">${published}</span>
        <span class="stat-sub">cards in rotation</span>
      </article>
      <article class="stat-card">
        <span class="stat-label">Drafts</span>
        <span class="stat-value">${drafts}</span>
        <span class="stat-sub">waiting for review</span>
      </article>
      <article class="stat-card">
        <span class="stat-label">Visibility</span>
        <span class="stat-value deck-visibility">${visibilityBadge(deck.visibility)}</span>
        <span class="stat-sub">${deck.source}</span>
      </article>
    </section>

    ${canManage
      ? html`
          <section class="panel mb-0" aria-labelledby="add-card-title">
            <details id="add-card-panel">
              <summary class="row-between cursor-pointer">
                <span><strong id="add-card-title">Add a card</strong> <span class="muted small">· front and back</span></span>
                <span class="tag">+</span>
              </summary>
              <form class="form-grid mt-16" id="add-card-form">
                <label class="field span-2">
                  <span>Front / prompt</span>
                  <textarea name="front" rows="2" maxlength="2000" required placeholder="What is a default gateway?"></textarea>
                </label>
                <label class="field span-2">
                  <span>Back / answer</span>
                  <textarea name="back" rows="3" maxlength="10000" placeholder="The router address a host uses to reach other subnets."></textarea>
                </label>
                <label class="field">
                  <span>Tags</span>
                  <input type="text" name="tags" maxlength="500" placeholder="routing,ipv4">
                </label>
                ${ctx.user.role === "admin"
                  ? html`
                      <label class="field">
                        <span>Status</span>
                        <select name="status">
                          <option value="published">Published</option>
                          <option value="draft">Draft</option>
                        </select>
                      </label>
                    `
                  : ""}
                <div class="form-actions span-2">
                  <button class="btn btn-primary" type="submit">Add card</button>
                </div>
              </form>
            </details>
          </section>

          <section class="panel mt-24" aria-labelledby="deck-settings-title">
            <details>
              <summary class="cursor-pointer"><strong id="deck-settings-title">Deck settings</strong></summary>
              <form class="form-grid mt-16" id="deck-settings-form">
                <label class="field span-2">
                  <span>Name</span>
                  <input type="text" name="name" maxlength="120" required value="${deck.name}">
                </label>
                <label class="field span-2">
                  <span>Description</span>
                  <textarea name="description" maxlength="1000" rows="2">${deck.description || ""}</textarea>
                </label>
                ${ctx.user.role === "admin"
                  ? html`
                      <label class="field">
                        <span>Visibility</span>
                        <select name="visibility">
                          <option value="private" ${deck.visibility === "private" ? "selected" : ""}>Private</option>
                          <option value="public" ${deck.visibility === "public" ? "selected" : ""}>Public</option>
                          <option value="admin" ${deck.visibility === "admin" ? "selected" : ""}>Admin only</option>
                        </select>
                      </label>
                    `
                  : ""}
                <div class="form-actions span-2">
                  <button class="btn btn-primary" type="submit">Save deck</button>
                </div>
              </form>
            </details>
          </section>
        `
      : ""}

    <section class="panel mt-24" aria-labelledby="cards-title">
      <div class="panel-head">
        <div>
          <h2 id="cards-title">Cards</h2>
          <p>${cards.length} card${cards.length === 1 ? "" : "s"} in this deck.</p>
        </div>
      </div>
      ${cardRows}
    </section>

    <dialog class="panel dialog" id="card-dialog" aria-labelledby="card-dialog-title">
      <form id="card-edit-form">
        <div class="panel-head">
          <h2 id="card-dialog-title">Edit card</h2>
          <button class="icon-btn" type="button" data-close-dialog aria-label="Close">×</button>
        </div>
        <div class="form-grid">
          <label class="field span-2">
            <span>Front</span>
            <textarea name="front" rows="2" maxlength="2000" required></textarea>
          </label>
          <label class="field span-2">
            <span>Back</span>
            <textarea name="back" rows="4" maxlength="10000"></textarea>
          </label>
          <label class="field">
            <span>Tags</span>
            <input type="text" name="tags" maxlength="500">
          </label>
          <label class="field">
            <span>Status</span>
            <select name="status">
              <option value="published">Published</option>
              <option value="draft">Draft</option>
            </select>
          </label>
        </div>
        <div class="form-actions">
          <button class="btn btn-primary" type="submit">Save card</button>
          <button class="btn btn-ghost" type="button" data-close-dialog>Cancel</button>
        </div>
      </form>
    </dialog>
  `;

  const dialog = container.querySelector("#card-dialog");
  const editForm = container.querySelector("#card-edit-form");
  let editingId = null;

  container.querySelectorAll("[data-close-dialog]").forEach((button) => {
    button.addEventListener("click", () => dialog.close());
  });

  container.querySelector("#delete-deck")?.addEventListener("click", async () => {
    if (!confirmAction(`Delete “${deck.name}” and all of its cards?`)) return;
    try {
      await ctx.api(`/api/decks/${deck.id}`, { method: "DELETE" });
      toast("Deck deleted.", "success");
      ctx.refreshDue();
      ctx.navigate("/app/decks");
    } catch (error) {
      toast(error.message, "error");
    }
  });

  container.querySelector("#add-card-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await ctx.api(`/api/decks/${deck.id}/cards`, {
        method: "POST",
        body: {
          front: String(data.get("front") || ""),
          back: String(data.get("back") || ""),
          tags: String(data.get("tags") || ""),
          status: String(data.get("status") || "published"),
        },
      });
      toast("Card added.", "success");
      ctx.refreshDue();
      await detail(container, ctx, deck.id);
    } catch (error) {
      toast(error.message, "error");
      button.disabled = false;
    }
  });

  container.querySelector("#deck-settings-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const payload = {
        name: String(data.get("name") || ""),
        description: String(data.get("description") || ""),
      };
      if (data.get("visibility")) payload.visibility = String(data.get("visibility"));
      await ctx.api(`/api/decks/${deck.id}`, { method: "PATCH", body: payload });
      toast("Deck updated.", "success");
      await detail(container, ctx, deck.id);
    } catch (error) {
      toast(error.message, "error");
      button.disabled = false;
    }
  });

  container.querySelectorAll("[data-edit]").forEach((button) => {
    button.addEventListener("click", () => {
      const card = cards.find((item) => item.id === Number(button.dataset.edit));
      if (!card) return;
      editingId = card.id;
      editForm.elements.front.value = card.front;
      editForm.elements.back.value = card.back;
      editForm.elements.tags.value = card.tags;
      editForm.elements.status.value = card.status;
      dialog.showModal();
      editForm.elements.front.focus();
    });
  });

  editForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!editingId) return;
    const data = new FormData(editForm);
    const button = editForm.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await ctx.api(`/api/cards/${editingId}`, {
        method: "PATCH",
        body: {
          front: String(data.get("front") || ""),
          back: String(data.get("back") || ""),
          tags: String(data.get("tags") || ""),
          status: String(data.get("status") || "published"),
        },
      });
      dialog.close();
      toast("Card updated.", "success");
      ctx.refreshDue();
      await detail(container, ctx, deck.id);
    } catch (error) {
      toast(error.message, "error");
      button.disabled = false;
    }
  });

  container.querySelectorAll("[data-publish]").forEach((button) => {
    button.addEventListener("click", async () => {
      try {
        await ctx.api(`/api/cards/${button.dataset.publish}`, {
          method: "PATCH",
          body: { status: "published" },
        });
        toast("Card published.", "success");
        ctx.refreshDue();
        await detail(container, ctx, deck.id);
      } catch (error) {
        toast(error.message, "error");
      }
    });
  });

  container.querySelectorAll("[data-delete]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!confirmAction("Delete this card?")) return;
      try {
        await ctx.api(`/api/cards/${button.dataset.delete}`, { method: "DELETE" });
        toast("Card deleted.", "success");
        ctx.refreshDue();
        await detail(container, ctx, deck.id);
      } catch (error) {
        toast(error.message, "error");
      }
    });
  });
}
