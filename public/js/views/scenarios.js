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
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : "Scenario";
}

export async function list(container, ctx) {
  setTitle("SCENARIOS", "Break-fix scenarios");
  const { scenarios } = await ctx.api("/api/scenarios");

  container.innerHTML = html`
    ${pageHead(
      "Break-fix scenarios",
      "Read the evidence, work out the cause, then reveal the reasoning. Each attempt is tracked separately from the solution.",
      "",
      "SCENARIOS",
    )}
    <div class="mt-24">
      ${scenarios.length
        ? html`
            <div class="scenario-grid">
              ${scenarios.map(
                (scenario) => html`
                  <article class="scenario-card ${scenario.solved ? "is-solved" : ""}">
                    <div class="row-between">
                      <span class="badge">${difficultyLabel(scenario.difficulty)}</span>
                      ${scenario.solved
                        ? html`<span class="badge badge-ok">Solved</span>`
                        : html`<span class="mono muted small">${scenario.minutes} MIN</span>`}
                    </div>
                    <h3><a href="/app/scenarios/${scenario.slug}" data-link>${scenario.title}</a></h3>
                    <p>${scenario.summary}</p>
                    ${tagRow(scenario.tags.join(","))}
                    <div class="row-between mt-auto">
                      <span class="small muted">
                        ${scenario.attempts} attempt${scenario.attempts === 1 ? "" : "s"}
                      </span>
                      <a class="btn btn-small btn-primary" href="/app/scenarios/${scenario.slug}" data-link>
                        ${scenario.solved ? "Revisit" : "Investigate"}
                      </a>
                    </div>
                  </article>
                `,
              )}
            </div>
          `
        : emptyState(
            "No scenarios yet",
            "Break-fix scenarios appear when Markdown briefs exist in the content directory.",
          )}
    </div>
  `;
}

export async function detail(container, ctx, slug) {
  setTitle("SCENARIO", "Break-fix scenario");
  const { scenario } = await ctx.api(`/api/scenarios/${slug}`);
  setTitle("SCENARIO", scenario.title);

  container.innerHTML = html`
    ${pageHead(
      scenario.title,
      scenario.summary,
      html`<a class="btn btn-ghost" href="/app/scenarios" data-link>All scenarios</a>`,
      "BREAK-FIX SCENARIO",
    )}

    <div class="lesson-layout mt-24">
      <article class="lesson-article">
        <div class="row wrap mb-16">
          <span class="badge">${difficultyLabel(scenario.difficulty)}</span>
          <span class="tag">${scenario.minutes} min</span>
          ${tagRow(scenario.tags.join(","))}
          ${scenario.solved
            ? html`<span class="badge badge-ok">Solved</span>`
            : html`<span class="badge">Unresolved</span>`}
        </div>
        <div class="markdown-body" data-markdown-view>${raw(scenario.html)}</div>
      </article>

      <aside class="lesson-side">
        <div class="lesson-side-card">
          <p class="mono muted small mb-0">YOUR ATTEMPTS</p>
          <p class="scenario-attempts mono" id="attempt-count">${scenario.attempts}</p>
          <p class="small muted mb-0">
            Attempts are recorded when you log a solve. Reading the scenario
            does not count as an attempt.
          </p>
        </div>
        <div class="lesson-side-card">
          <p class="mono muted small mb-0">LOG OUTCOME</p>
          <p class="small muted">
            Solved it before revealing the hint? Record it. Otherwise keep
            investigating.
          </p>
          <div class="stack">
            <button class="btn btn-primary btn-small" type="button" id="mark-solved" ${scenario.solved ? "disabled" : ""}>
              ${scenario.solved ? "Already solved" : "I solved it"}
            </button>
            <button class="btn btn-ghost btn-small" type="button" id="mark-attempt">
              Log an attempt
            </button>
          </div>
        </div>
      </aside>
    </div>
  `;

  const attemptCount = container.querySelector("#attempt-count");
  const solvedButton = container.querySelector("#mark-solved");

  async function record(solved) {
    try {
      const result = await ctx.api(`/api/scenarios/${slug}/progress`, {
        method: "POST",
        body: { solved },
      });
      if (attemptCount) attemptCount.textContent = String(result.attempts);
      if (result.solved && solvedButton) {
        solvedButton.disabled = true;
        solvedButton.textContent = "Already solved";
      }
      toast(
        result.solved ? "Scenario marked solved." : "Attempt logged.",
        result.solved ? "success" : "info",
      );
    } catch (error) {
      toast(error.message, "error");
    }
  }

  solvedButton?.addEventListener("click", () => record(true));
  container.querySelector("#mark-attempt")?.addEventListener("click", () => record(false));
}
