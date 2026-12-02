import {
  html,
  raw,
  pageHead,
  emptyState,
  tagRow,
  setTitle,
  toast,
  formatRelative,
} from "../ui.js";
import {
  bindLessonExplainer,
  lessonExplanation,
  renderLessonExplainer,
} from "../lesson-explainer.js";

const LESSON_VISUAL_MODULES = {
  "ccna/how-networks-move-data": ["encapsulation", "handshake"],
  "ccna/ipv4-addressing": ["subnetting"],
  "ccna/subnetting-that-sticks": ["subnetting"],
  "ccna/switching-and-vlans": ["vlan"],
  "ccna/trunks-and-spanning-tree": ["vlan"],
  "ccna/routing-static-and-ospf": ["ospf"],
};

export function visualModulesForLesson(pathSlug, lessonSlug) {
  return LESSON_VISUAL_MODULES[`${pathSlug}/${lessonSlug}`] || [];
}

function percentBar(percent) {
  return html`
    <div class="progress-track" aria-hidden="true">
      <div class="progress-fill" data-progress="${Math.max(0, percent)}"></div>
    </div>
  `;
}

function metaRow(pathItem) {
  return html`
    <div class="row wrap path-meta">
      ${pathItem.cert ? html`<span class="badge badge-public">${pathItem.cert}</span>` : ""}
      ${pathItem.level ? html`<span class="tag">${pathItem.level}</span>` : ""}
      <span class="tag">${pathItem.lessonCount} lessons</span>
      ${pathItem.estimatedHours
        ? html`<span class="tag">~${pathItem.estimatedHours}h</span>`
        : ""}
    </div>
  `;
}

export async function list(container, ctx) {
  setTitle("LEARN", "Learning paths");
  const { paths } = await ctx.api("/api/paths");

  const grid = paths.length
    ? html`
        <div class="path-grid">
          ${paths.map(
            (pathItem) => html`
              <article class="path-card">
                <div class="path-card-top">
                  <div>
                    <p class="mono muted small mb-0">${pathItem.cert || "PATH"}</p>
                    <h3><a href="/app/paths/${pathItem.slug}" data-link>${pathItem.title}</a></h3>
                  </div>
                  <span class="path-percent mono">${pathItem.percent}%</span>
                </div>
                <p>${pathItem.summary}</p>
                ${percentBar(pathItem.percent)}
                <div class="row-between path-card-foot">
                  <span class="small muted">
                    ${pathItem.completedCount}/${pathItem.lessonCount} complete
                  </span>
                  ${pathItem.nextLesson
                    ? html`<a class="btn btn-small btn-primary" href="/app/paths/${pathItem.slug}/${pathItem.nextLesson.slug}" data-link>
                        Continue
                      </a>`
                    : html`<span class="badge badge-ok">Complete</span>`}
                </div>
                ${tagRow(pathItem.tags.join(","))}
              </article>
            `,
          )}
        </div>
      `
    : emptyState(
        "No learning paths yet",
        "Ask an administrator to publish a path, or add Markdown lessons to the content directory.",
      );

  container.innerHTML = html`
    ${pageHead(
      "Learning paths",
      "Structured Markdown lessons, ordered from first principles to working configuration.",
      "",
      "LEARN",
    )}
    <div class="mt-24">${grid}</div>
  `;
}

export async function detail(container, ctx, slug) {
  setTitle("PATH", "Learning path");
  const { path: pathItem } = await ctx.api(`/api/paths/${slug}`);
  setTitle("PATH", pathItem.title);

  const lessons = pathItem.lessons.length
    ? html`
        <ol class="lesson-list" role="list">
          ${pathItem.lessons.map(
            (lesson, index) => html`
              <li class="lesson-row ${lesson.completed ? "is-done" : ""}">
                <span class="lesson-index mono">${String(index + 1).padStart(2, "0")}</span>
                <div class="lesson-row-body">
                  <h3>
                    <a href="/app/paths/${pathItem.slug}/${lesson.slug}" data-link>${lesson.title}</a>
                  </h3>
                  <p>${lesson.summary}</p>
                  <div class="row">
                    <span class="tag">${lesson.minutes} min</span>
                    ${tagRow(lesson.tags.join(","))}
                  </div>
                </div>
                <span class="lesson-state ${lesson.completed ? "is-done" : ""}">
                  ${lesson.completed ? "Completed" : "Open"}
                </span>
              </li>
            `,
          )}
        </ol>
      `
    : emptyState("No lessons in this path", "Add Markdown files to the path manifest.");

  container.innerHTML = html`
    ${pageHead(
      pathItem.title,
      pathItem.summary,
      html`<a class="btn btn-ghost" href="/app/paths" data-link>All paths</a>`,
      "LEARNING PATH",
    )}

    <section class="panel mt-24">
      <div class="row-between">
        <div class="row wrap">
          ${metaRow({
            cert: pathItem.cert,
            level: pathItem.level,
            lessonCount: pathItem.lessons.length,
            estimatedHours: pathItem.estimatedHours,
          })}
        </div>
        <strong class="mono">${pathItem.percent}%</strong>
      </div>
      ${percentBar(pathItem.percent)}
      <p class="small muted mt-16 mb-0">
        ${pathItem.completedCount} of ${pathItem.lessons.length} lessons complete ·
        ${pathItem.totalMinutes} minutes of reading
      </p>
      ${pathItem.nextLesson
        ? html`<div class="row mt-16">
            <a class="btn btn-primary" href="/app/paths/${pathItem.slug}/${pathItem.nextLesson.slug}" data-link>
              Continue: ${pathItem.nextLesson.title}
            </a>
          </div>`
        : html`<p class="badge badge-ok mt-16">Path complete</p>`}
    </section>

    <section class="mt-24">
      <div class="section-head">
        <h2>Lessons</h2>
        <p class="muted small mb-0">${pathItem.lessons.length} lessons in order</p>
      </div>
      ${lessons}
    </section>
  `;
}

function renderToc(headings) {
  const items = headings.filter((heading) => heading.level <= 3);
  if (!items.length) return "";
  return html`
    <nav class="lesson-toc" aria-label="On this page">
      <p class="mono muted small">ON THIS PAGE</p>
      <ul role="list">
        ${items.map(
          (heading) => html`
            <li class="toc-level-${heading.level}">
              <a href="#${heading.id}" data-toc="${heading.id}">${heading.text}</a>
            </li>
          `,
        )}
      </ul>
    </nav>
  `;
}

function lessonNav(pathSlug, previous, next) {
  return html`
    <nav class="lesson-pager" aria-label="Lesson navigation">
      ${previous
        ? html`<a class="pager-card" href="/app/paths/${pathSlug}/${previous.slug}" data-link>
            <span class="mono muted small">PREVIOUS</span>
            <strong>${previous.title}</strong>
          </a>`
        : html`<span class="pager-card is-empty"></span>`}
      ${next
        ? html`<a class="pager-card is-next" href="/app/paths/${pathSlug}/${next.slug}" data-link>
            <span class="mono muted small">NEXT</span>
            <strong>${next.title}</strong>
          </a>`
        : html`<span class="pager-card is-empty"></span>`}
    </nav>
  `;
}

export async function lesson(container, ctx, pathSlug, lessonSlug) {
  setTitle("LESSON", "Reading");
  const data = await ctx.api(`/api/paths/${pathSlug}/lessons/${lessonSlug}`);
  setTitle("LESSON", data.lesson.title);
  const explanationSteps = lessonExplanation(pathSlug, data.lesson);
  const visualModules = visualModulesForLesson(pathSlug, lessonSlug);

  container.innerHTML = html`
    ${pageHead(
      data.lesson.title,
      data.lesson.summary,
      html`
        <a class="btn btn-ghost" href="/app/paths/${pathSlug}" data-link>Path overview</a>
        <button class="btn btn-ghost" type="button" id="toggle-raw">Raw Markdown</button>
      `,
      `${data.path.title} · LESSON ${data.lesson.order} OF ${data.path.lessonCount}`,
    )}

    <div class="lesson-layout mt-24">
      <article class="lesson-article" id="lesson-body">
        <div class="row wrap mb-16">
          <span class="tag">${data.lesson.minutes} min</span>
          ${tagRow(data.lesson.tags.join(","))}
          ${data.lesson.completed
            ? html`<span class="badge badge-ok">Completed</span>`
            : html`<span class="badge">In progress</span>`}
          <span class="mono small muted">${data.percent}% of path</span>
        </div>
        ${renderLessonExplainer(explanationSteps)}
        <div class="markdown-body" data-markdown-view>${raw(data.lesson.html)}</div>
        <pre class="markdown-raw" data-raw-view hidden><code>${data.lesson.raw}</code></pre>
        ${visualModules.length
          ? html`
              <section class="lesson-visuals" aria-labelledby="lesson-visuals-heading">
                <div class="section-head">
                  <h2 id="lesson-visuals-heading">Visual walkthroughs</h2>
                  <p class="small muted mb-0">Step through the diagrams alongside this lesson.</p>
                </div>
                <div class="lesson-visuals-list">
                  ${visualModules.map(
                    (moduleId) => html`<div data-lesson-visual="${moduleId}"></div>`,
                  )}
                </div>
              </section>
            `
          : ""}

        <div class="lesson-complete">
          <div>
            <strong>${data.lesson.completed ? "You marked this lesson complete." : "Finished this lesson?"}</strong>
            <p class="small muted mb-0">
              ${ctx.user.guest
                ? "Completion is saved in this browser and counts toward the path."
                : "Completion is saved to your account and counts toward the path."}
            </p>
          </div>
          <button class="btn ${data.lesson.completed ? "btn-ghost" : "btn-primary"}" type="button" id="toggle-complete">
            ${data.lesson.completed ? "Mark incomplete" : "Mark complete"}
          </button>
        </div>
      </article>

      <aside class="lesson-side">
        ${renderToc(data.lesson.headings)}
        <div class="lesson-side-card">
          <p class="mono muted small mb-0">PATH PROGRESS</p>
          <div class="progress-track mt-8">
            <div class="progress-fill" data-progress="${data.percent}"></div>
          </div>
          <p class="small muted mb-0 mt-8">${data.percent}% complete</p>
        </div>
      </aside>
    </div>

    ${lessonNav(pathSlug, data.previous, data.next)}
  `;

  bindLessonExplainer(container, explanationSteps);
  if (visualModules.length) {
    const { mountVisualModule } = await import("./visuals.js");
    container.querySelectorAll("[data-lesson-visual]").forEach((mount) => {
      mountVisualModule(mount, mount.dataset.lessonVisual, { embedded: true });
    });
  }

  const markdownView = container.querySelector("[data-markdown-view]");
  const rawView = container.querySelector("[data-raw-view]");
  const rawButton = container.querySelector("#toggle-raw");
  let showingRaw = false;
  rawButton?.addEventListener("click", () => {
    showingRaw = !showingRaw;
    markdownView.hidden = showingRaw;
    rawView.hidden = !showingRaw;
    rawButton.textContent = showingRaw ? "Rendered view" : "Raw Markdown";
  });

  const completeButton = container.querySelector("#toggle-complete");
  let completed = data.lesson.completed;
  completeButton?.addEventListener("click", async () => {
    completeButton.disabled = true;
    try {
      const result = await ctx.api(
        `/api/paths/${pathSlug}/lessons/${lessonSlug}/progress`,
        { method: "POST", body: { completed: !completed } },
      );
      completed = result.completed;
      completeButton.textContent = completed ? "Mark incomplete" : "Mark complete";
      completeButton.classList.toggle("btn-primary", !completed);
      completeButton.classList.toggle("btn-ghost", completed);
      const percent = container.querySelector(".lesson-side .progress-fill");
      if (percent) percent.dataset.progress = String(result.percent);
      const percentText = container.querySelector(".lesson-side-card .small");
      if (percentText) percentText.textContent = `${result.percent}% complete`;
      if (percent) percent.style.width = `${result.percent}%`;
      toast(completed ? "Lesson marked complete." : "Lesson marked incomplete.", "success");
    } catch (error) {
      toast(error.message, "error");
    } finally {
      completeButton.disabled = false;
    }
  });

  container.querySelectorAll("[data-toc]").forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      const target = document.getElementById(link.dataset.toc);
      target?.scrollIntoView({ behavior: "smooth", block: "start" });
      target?.setAttribute("tabindex", "-1");
      target?.focus({ preventScroll: true });
    });
  });
}
