import { html, raw, formatRelative, emptyState, pageHead, setTitle } from "../ui.js";

function statCard(label, value, sub, accent = false) {
  return html`
    <article class="stat-card${accent ? " is-accent" : ""}">
      <span class="stat-label">${label}</span>
      <span class="stat-value">${value}</span>
      <span class="stat-sub">${sub}</span>
    </article>
  `;
}

export async function render(container, ctx) {
  setTitle("OVERVIEW", "Dashboard");
  const [data, queue] = await Promise.all([
    ctx.api("/api/dashboard"),
    ctx.api("/api/review/queue?limit=3").catch(() => ({ cards: [], dueTotal: 0 })),
  ]);
  const stats = data.stats;
  const labPercent = stats.labsTotal
    ? Math.round((stats.labsCompleted / stats.labsTotal) * 100)
    : 0;

  const dueList = queue.cards.length
    ? html`
        <ul class="card-list" role="list">
          ${queue.cards.map(
            (card) => html`
              <li class="card-row">
                <div>
                  <p class="front">${card.front}</p>
                  <p class="back">${card.deck_name}</p>
                </div>
                <span class="tag">due</span>
              </li>
            `,
          )}
        </ul>
      `
    : emptyState(
        "Queue is clear",
        "No cards are due right now. Add cards to a deck or come back after your next review interval.",
        raw(
          html`<a class="btn btn-small mt-16" href="/app/decks" data-link>Browse decks</a>`,
        ),
      );

  const weakTopics = data.weakTopics.length
    ? html`
        <div class="stack">
          ${data.weakTopics.map(
            (topic) => html`
              <div>
                <div class="row-between">
                  <span class="tag">${topic.tag}</span>
                  <span class="mono small muted">${topic.accuracy}%</span>
                </div>
                <div class="progress-track mt-16" aria-hidden="true">
                  <div class="progress-fill" data-progress="${Math.max(2, topic.accuracy)}"></div>
                </div>
                <p class="small muted mt-4 mb-0">${topic.total} answers</p>
              </div>
            `,
          )}
        </div>
      `
    : emptyState(
        "Not enough quiz data",
        "Answer at least three checkpoints in a topic and weak areas will appear here.",
      );

  const activity = data.recent.length
    ? html`
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Activity</th>
                <th>Detail</th>
                <th>When</th>
              </tr>
            </thead>
            <tbody>
              ${data.recent.map(
                (item) => html`
                  <tr>
                    <td>
                      <span class="badge ${item.type === "quiz" ? "badge-private" : item.type === "lab" ? "badge-ok" : "badge-public"}">
                        ${item.type}
                      </span>
                    </td>
                    <td>${item.title}${item.type === "quiz" && item.score != null ? ` · ${item.score}%` : ""}</td>
                    <td class="muted">${formatRelative(item.t)}</td>
                  </tr>
                `,
              )}
            </tbody>
          </table>
        </div>
      `
    : emptyState(
        "Your activity will appear here",
        "Review a card, take a quiz, or update a lab to start building a study trail.",
      );

  container.innerHTML = html`
    ${pageHead(
      `Welcome back, ${ctx.user.name.split(/\s+/)[0]}.`,
      "Your queue, weak spots, and recent work in one place.",
      html`<a class="btn btn-primary" href="/app/review" data-link>Review due cards</a>`,
    )}

    <section class="stat-grid" aria-label="Study statistics">
      ${statCard("Due now", stats.dueCards, `${stats.reviewedToday} reviewed today`, stats.dueCards > 0)}
      ${statCard(
        "Quiz average",
        stats.quizAverage == null ? "No score" : `${stats.quizAverage}%`,
        `${stats.quizAttempts} completed attempt${stats.quizAttempts === 1 ? "" : "s"}`,
      )}
      ${statCard("Labs", `${stats.labsCompleted}/${stats.labsTotal}`, `${labPercent}% complete`)}
      ${statCard("Streak", `${data.streak}`, data.streak === 1 ? "day in a row" : "days in a row")}
      ${statCard("Notes", stats.notes, "personal notes saved")}
    </section>

    <div class="content-grid">
      <div class="stack">
        <section class="panel" aria-labelledby="up-next">
          <div class="panel-head">
            <div>
              <h2 id="up-next">Up next</h2>
              <p>${stats.dueCards} card${stats.dueCards === 1 ? "" : "s"} waiting in the review queue.</p>
            </div>
            <a class="btn btn-small btn-primary" href="/app/review" data-link>Start</a>
          </div>
          ${dueList}
        </section>

        <section class="panel" aria-labelledby="recent-activity">
          <div class="panel-head">
            <div>
              <h2 id="recent-activity">Recent activity</h2>
              <p>What you have touched lately.</p>
            </div>
          </div>
          ${activity}
        </section>
      </div>

      <div class="stack">
        <section class="panel" aria-labelledby="weak-topics">
          <div class="panel-head">
            <div>
              <h2 id="weak-topics">Weak topics</h2>
              <p>Based on checkpoint accuracy.</p>
            </div>
          </div>
          ${weakTopics}
        </section>

        <section class="panel" aria-labelledby="lab-progress">
          <div class="panel-head">
            <div>
              <h2 id="lab-progress">Lab progress</h2>
              <p>Finish the practical side of the exam.</p>
            </div>
          </div>
          <div class="progress-track" aria-hidden="true">
            <div class="progress-fill" data-progress="${labPercent}"></div>
          </div>
          <p class="small muted mt-16">${stats.labsCompleted} of ${stats.labsTotal} labs complete.</p>
          <a class="btn btn-small btn-ghost" href="/app/labs" data-link>Open lab tracker</a>
        </section>

        <section class="panel" aria-labelledby="quick-links">
          <div class="panel-head">
            <div>
              <h2 id="quick-links">Jump back in</h2>
              <p>Two taps to the next task.</p>
            </div>
          </div>
          <div class="row">
            <a class="btn btn-small btn-ghost" href="/app/quizzes" data-link>Quizzes</a>
            <a class="btn btn-small btn-ghost" href="/app/library" data-link>Library</a>
            <a class="btn btn-small btn-ghost" href="/app/notes" data-link>Notes</a>
          </div>
        </section>
      </div>
    </div>
  `;
}
