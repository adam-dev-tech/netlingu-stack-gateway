import {
  html,
  raw,
  pageHead,
  emptyState,
  visibilityBadge,
  setTitle,
  toast,
  formatBytes,
  highlight,
} from "../ui.js";

function readerView(document, page) {
  return html`
    <section class="panel mt-24" id="reader" aria-labelledby="reader-title">
      <div class="panel-head">
        <div>
          <h2 id="reader-title">${document.title}</h2>
          <p>${document.page_count} page${document.page_count === 1 ? "" : "s"} · ${formatBytes(document.size_bytes)} · ${document.filename}</p>
        </div>
        <div class="row">
          <a class="btn btn-small btn-ghost" href="/api/library/${document.id}/file" target="_blank" rel="noopener">Open file</a>
          <a class="btn btn-small btn-ghost" href="/api/library/${document.id}/file?download=1">Download</a>
          <button class="btn btn-small btn-ghost" type="button" id="close-reader">Close</button>
        </div>
      </div>

      <div class="reader">
        <div class="reader-walkthrough" data-reader-walkthrough>
          <div class="reader-walkthrough-head">
            <span>
              <span class="mono small muted">Reader walkthrough</span>
              <strong>Follow the material page by page</strong>
            </span>
            <span class="reader-walkthrough-count" data-reader-count>
              Page ${page ? page.pageNo : 1} of ${document.page_count}
            </span>
          </div>
          <progress
            class="reader-walkthrough-progress"
            data-reader-progress
            max="${document.page_count}"
            value="${page ? page.pageNo : 1}"
            aria-label="Document reading progress"
          ></progress>
        </div>
        <div class="reader-page">
          <pre id="reader-text">${page ? page.text || "(This page has no extractable text.)" : "(No text extracted.)"}</pre>
        </div>
        <aside class="reader-side">
          <div class="page-nav">
            <button class="btn btn-small btn-ghost" type="button" id="prev-page">← Prev</button>
            <button class="btn btn-small btn-ghost" type="button" id="next-page">Next →</button>
          </div>
          <label class="field">
            <span>Page</span>
            <input type="number" min="1" max="${document.page_count}" id="page-input" value="${page ? page.pageNo : 1}">
          </label>
          <p class="muted small mb-0" id="page-indicator">
            Page ${page ? page.pageNo : 0} of ${document.page_count}
          </p>
          <p class="muted small mb-0">
            Text is extracted for search. Use “Open file” for the original layout.
          </p>
        </aside>
      </div>
    </section>
  `;
}

export async function render(container, ctx, query) {
  setTitle("LIBRARY", "Study library");
  const { documents } = await ctx.api("/api/library");

  const cards = documents.length
    ? html`
        <div class="library-grid">
          ${documents.map(
            (document) => html`
              <article class="doc-card">
                <div class="row-between">
                  <span class="doc-icon mono">${(document.filename.split(".").pop() || "doc").slice(0, 4).toUpperCase()}</span>
                  ${visibilityBadge(document.visibility)}
                </div>
                <h3><a href="#" data-doc="${document.id}" role="button">${document.title}</a></h3>
                <p>${document.page_count} page${document.page_count === 1 ? "" : "s"} · ${formatBytes(document.size_bytes)}</p>
                <button class="btn btn-small btn-ghost" type="button" data-doc="${document.id}">Read</button>
              </article>
            `,
          )}
        </div>
      `
    : emptyState(
        "No documents yet",
        "An admin can import a PDF into the library. Imported material stays admin-only until published.",
      );

  container.innerHTML = html`
    ${pageHead(
      "Study library",
      "Search indexed text across every document you can access, then jump straight to the matching page.",
      "",
      "REFERENCE",
    )}

    <form class="searchbar" id="search-form" role="search">
      <label class="sr-only" for="library-search">Search the library</label>
      <input type="search" id="library-search" name="q" placeholder="Search text, e.g. OSPF cost or three-way handshake" autocomplete="off">
      <button class="btn btn-primary" type="submit">Search</button>
    </form>

    <div id="search-results" class="search-results"></div>
    <div id="document-list">${cards}</div>
    <div id="reader-host"></div>
  `;

  const resultsHost = container.querySelector("#search-results");
  const listHost = container.querySelector("#document-list");
  const readerHost = container.querySelector("#reader-host");
  const searchInput = container.querySelector("#library-search");
  let activeDoc = null;

  function bindDocButtons(root) {
    root.querySelectorAll("[data-doc]").forEach((element) => {
      element.addEventListener("click", (event) => {
        event.preventDefault();
        openDocument(Number(element.dataset.doc));
      });
    });
  }

  async function openDocument(documentId, pageNo) {
    try {
      let document;
      let page;
      if (pageNo) {
        const base = await ctx.api(`/api/library/${documentId}`);
        document = base.document;
        const pageData = await ctx.api(`/api/library/${documentId}/pages/${pageNo}`);
        page = pageData;
      } else {
        const data = await ctx.api(`/api/library/${documentId}`);
        document = data.document;
        page = data.page;
      }
      activeDoc = { document, pageNo: page ? page.pageNo : 1 };
      readerHost.innerHTML = readerView(document, page);
      bindReader();
      readerHost.querySelector("#reader")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      toast(error.message, "error");
    }
  }

  async function goToPage(pageNo) {
    if (!activeDoc) return;
    const target = Math.max(1, Math.min(activeDoc.document.page_count, pageNo));
    try {
      const page = await ctx.api(
        `/api/library/${activeDoc.document.id}/pages/${target}`,
      );
      activeDoc.pageNo = target;
      readerHost
        .querySelector("#reader-text")
        .replaceChildren(documentTextNode(page.text || "(This page has no extractable text.)"));
      readerHost.querySelector("#page-input").value = String(target);
      readerHost.querySelector("#page-indicator").textContent =
        `Page ${target} of ${activeDoc.document.page_count}`;
      readerHost.querySelector("#reader-text")?.setAttribute("tabindex", "-1");
      readerHost.querySelector("#reader-text")?.focus({ preventScroll: true });
      const count = readerHost.querySelector("[data-reader-count]");
      if (count) count.textContent = `Page ${target} of ${activeDoc.document.page_count}`;
      const progress = readerHost.querySelector("[data-reader-progress]");
      if (progress) progress.value = target;
    } catch (error) {
      toast(error.message, "error");
    }
  }

  function documentTextNode(text) {
    const node = document.createElement("span");
    node.textContent = text;
    return node;
  }

  function bindReader() {
    readerHost.querySelector("#close-reader")?.addEventListener("click", () => {
      readerHost.innerHTML = "";
      activeDoc = null;
    });
    readerHost.querySelector("#prev-page")?.addEventListener("click", () => {
      if (activeDoc) goToPage(activeDoc.pageNo - 1);
    });
    readerHost.querySelector("#next-page")?.addEventListener("click", () => {
      if (activeDoc) goToPage(activeDoc.pageNo + 1);
    });
    readerHost.querySelector("#page-input")?.addEventListener("change", (event) => {
      const value = Number.parseInt(event.target.value, 10);
      if (Number.isFinite(value)) goToPage(value);
    });
  }

  bindDocButtons(container);

  container.querySelector("#search-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const query = searchInput.value.trim();
    if (!query) {
      resultsHost.innerHTML = "";
      return;
    }
    resultsHost.innerHTML = html`
      <div class="loading-panel loading-panel-compact">
        <span class="spinner" aria-hidden="true"></span>
        <span>Searching…</span>
      </div>
    `;
    try {
      const data = await ctx.api(`/api/library/search?q=${encodeURIComponent(query)}`);
      if (data.results.length === 0) {
        resultsHost.innerHTML = html`<div class="notice">No matches for “${query}”.</div>`;
        return;
      }
      resultsHost.innerHTML = html`
        <div class="panel">
          <div class="panel-head">
            <div>
              <h2>Matches for “${query}”</h2>
              <p>${data.results.length} result${data.results.length === 1 ? "" : "s"} · click to open that page.</p>
            </div>
          </div>
          <div class="search-results mb-0">
            ${data.results.map(
              (result) => html`
                <a
                  class="search-result"
                  href="#"
                  data-doc="${result.documentId}"
                  data-page="${result.pageNo}"
                >
                  <strong>${result.title} · page ${result.pageNo}</strong>
                  <span>${highlight(result.snippet)}</span>
                </a>
              `,
            )}
          </div>
        </div>
      `;
      resultsHost.querySelectorAll("[data-doc]").forEach((element) => {
        element.addEventListener("click", (event) => {
          event.preventDefault();
          openDocument(Number(element.dataset.doc), Number(element.dataset.page));
        });
      });
    } catch (error) {
      resultsHost.innerHTML = html`
        <div class="notice notice-bad" role="alert">${error.message}</div>
      `;
    }
  });

  const docParam = query ? query.get("doc") : null;
  if (docParam) {
    openDocument(Number(docParam));
  }
}
