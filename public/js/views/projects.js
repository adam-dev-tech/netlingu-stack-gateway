import {
  html,
  raw,
  pageHead,
  emptyState,
  tagRow,
  setTitle,
  toast,
} from "../ui.js";

function difficultyLabel(value) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : "Project";
}

function percentBar(percent) {
  return html`
    <div class="progress-track" aria-hidden="true">
      <div class="progress-fill" data-progress="${percent}"></div>
    </div>
  `;
}

export async function list(container, ctx) {
  setTitle("PROJECTS", "Projects");
  const { projects } = await ctx.api("/api/projects");

  container.innerHTML = html`
    ${pageHead(
      "Build projects",
      ctx.user.guest
        ? "Open-ended builds with a checklist, verification evidence, and completion saved in this browser."
        : "Open-ended builds with a checklist, verification evidence, and completion that stays with your account.",
      "",
      "PROJECTS",
    )}
    <div class="mt-24">
      ${projects.length
        ? html`
            <div class="project-grid">
              ${projects.map(
                (project) => html`
                  <article class="project-card">
                    <div class="row-between">
                      <span class="badge">${difficultyLabel(project.difficulty)}</span>
                      <span class="mono muted small">${project.minutes} MIN</span>
                    </div>
                    <h3><a href="/app/projects/${project.slug}" data-link>${project.title}</a></h3>
                    <p>${project.summary}</p>
                    ${percentBar(project.percent)}
                    <div class="row-between mt-8">
                      <span class="small muted">
                        ${project.checkedCount}/${project.taskCount} checklist items
                      </span>
                      ${project.completed
                        ? html`<span class="badge badge-ok">Complete</span>`
                        : html`<span class="mono small muted">${project.percent}%</span>`}
                    </div>
                    ${tagRow(project.tags.join(","))}
                    <div class="row mt-auto">
                      <a class="btn btn-small btn-primary" href="/app/projects/${project.slug}" data-link>
                        ${project.checkedCount ? "Continue" : "Start project"}
                      </a>
                    </div>
                  </article>
                `,
              )}
            </div>
          `
        : emptyState(
            "No projects yet",
            "Projects appear when Markdown project briefs exist in the content directory.",
          )}
    </div>
  `;
}

export async function detail(container, ctx, slug) {
  setTitle("PROJECT", "Build project");
  const { project } = await ctx.api(`/api/projects/${slug}`);
  setTitle("PROJECT", project.title);

  container.innerHTML = html`
    ${pageHead(
      project.title,
      project.summary,
      html`<a class="btn btn-ghost" href="/app/projects" data-link>All projects</a>`,
      "BUILD PROJECT",
    )}

    <div class="lesson-layout mt-24">
      <article class="lesson-article">
        <div class="row wrap mb-16">
          <span class="badge">${difficultyLabel(project.difficulty)}</span>
          <span class="tag">${project.minutes} min</span>
          ${tagRow(project.tags.join(","))}
          <span class="mono small muted" id="project-percent">${project.percent}%</span>
        </div>
        <div class="markdown-body" data-markdown-view>${raw(project.html)}</div>
      </article>

      <aside class="lesson-side">
        <div class="lesson-side-card project-side-card">
          <p class="mono muted small mb-0">CHECKLIST</p>
          <div class="progress-track mt-8">
            <div class="progress-fill" data-progress="${project.percent}"></div>
          </div>
          <p class="small muted mb-0 mt-8" id="project-count">
            ${project.checked.length} of ${project.taskCount} items checked
          </p>
          <button class="btn btn-small btn-ghost mt-16" type="button" id="reset-project">
            Clear checklist
          </button>
        </div>
      </aside>
    </div>
  `;

  const boxes = [...container.querySelectorAll("input.md-task-box")];
  let checked = new Set(project.checked.map(Number));

  boxes.forEach((box, index) => {
    box.disabled = false;
    box.checked = checked.has(index);
    box.dataset.taskIndex = String(index);
    box.closest("li")?.classList.toggle("is-checked", box.checked);
    box.addEventListener("change", async () => {
      if (box.checked) checked.add(index);
      else checked.delete(index);
      box.closest("li")?.classList.toggle("is-checked", box.checked);
      await save(false);
    });
  });

  async function save(showToast) {
    try {
      const result = await ctx.api(`/api/projects/${slug}/progress`, {
        method: "POST",
        body: { checked: [...checked] },
      });
      const fill = container.querySelector(".project-side-card .progress-fill");
      if (fill) {
        fill.dataset.progress = String(result.percent);
        fill.style.width = `${result.percent}%`;
      }
      const count = container.querySelector("#project-count");
      if (count) {
        count.textContent = `${result.checked.length} of ${result.taskCount} items checked`;
      }
      const percentLabel = container.querySelector("#project-percent");
      if (percentLabel) percentLabel.textContent = `${result.percent}%`;
      if (result.completed && showToast) {
        toast("Project complete. Nice work.", "success");
      }
    } catch (error) {
      toast(error.message, "error");
    }
  }

  container.querySelector("#reset-project")?.addEventListener("click", async () => {
    checked = new Set();
    boxes.forEach((box) => {
      box.checked = false;
      box.closest("li")?.classList.remove("is-checked");
    });
    await save(false);
    toast("Checklist cleared.", "info");
  });

  if (project.completed) {
    toast("You have completed this project.", "success");
  }
}
