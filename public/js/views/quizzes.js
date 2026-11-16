import {
  html,
  raw,
  pageHead,
  emptyState,
  visibilityBadge,
  setTitle,
  toast,
  formatRelative,
} from "../ui.js";
import {
  learningJourney,
  learningMeter,
  learningScore,
  visualStudyLink,
  updateLearningMeter,
} from "../learning-journey.js";

export async function list(container, ctx) {
  setTitle("QUIZZES", "Quizzes");
  const { quizzes } = await ctx.api("/api/quizzes");

  const grid = quizzes.length
    ? html`
        <div class="quiz-grid">
          ${quizzes.map(
            (quiz) => html`
              <article class="quiz-card">
                <div class="row-between">
                  <h3><a href="/app/quizzes/${quiz.id}" data-link>${quiz.title}</a></h3>
                  ${visibilityBadge(quiz.visibility)}
                </div>
                <p>${quiz.description || "No description."}</p>
                <div class="row">
                  <span class="tag">${quiz.question_count} question${quiz.question_count === 1 ? "" : "s"}</span>
                  ${quiz.average == null
                    ? html`<span class="tag">no attempts</span>`
                    : ""}
                </div>
                ${quiz.average == null ? "" : learningScore(quiz.average, "Average score")}
                <div class="row mt-auto">
                  <a class="btn btn-small btn-primary" href="/app/quizzes/${quiz.id}" data-link>Open checkpoint</a>
                </div>
              </article>
            `,
          )}
        </div>
      `
    : emptyState(
        "No quizzes available",
        "An admin can publish a checkpoint, or import one from structured JSON.",
      );

  container.innerHTML = html`
    ${pageHead(
      "Quizzes",
      "Short checkpoints with explanations and a recorded score for every attempt.",
      "",
      "PRACTICE",
    )}
    ${learningJourney(
      "quiz",
      "Use a short checkpoint to find gaps. Read the explanations, then review the cards that still feel uncertain.",
    )}
    ${grid}
  `;
}

function resultsView(data) {
  const { attempt, questions } = data;
  return html`
    <section class="panel mb-0" aria-labelledby="result-title">
      <div class="panel-head">
        <div>
          <h2 id="result-title">Result</h2>
          <p>${attempt.total} question${attempt.total === 1 ? "" : "s"} · completed ${formatRelative(attempt.completedAt)}</p>
        </div>
        <span class="badge ${attempt.percentage >= 70 ? "badge-ok" : "badge-warn"}">
          ${attempt.percentage >= 70 ? "pass" : "review"}
        </span>
      </div>
      <div class="result-score">
        <strong>${attempt.percentage}%</strong>
        <span class="muted">${attempt.score} of ${attempt.total} correct</span>
      </div>
      ${learningScore(attempt.percentage, "Checkpoint score")}
      <p class="study-next-step">
        <strong>Next step:</strong>
        ${attempt.percentage >= 70
          ? "Review any uncertain answers, then try a timed exam when ready."
          : "Read the explanations, then revisit the topics that need more practice."}
      </p>

      <div class="stack">
        ${questions.map(
          (question, index) => html`
            <article class="quiz-question">
              <h3 class="q-title">${String(index + 1).padStart(2, "0")}. ${question.prompt}</h3>
              <div class="choice-list">
                ${question.choices.map(
                  (choice, choiceIndex) => html`
                    <div
                      class="choice ${choiceIndex === question.correctIndex
                        ? "is-correct"
                        : choiceIndex === question.selectedIndex
                          ? "is-wrong"
                          : ""}"
                    >
                      <span class="mono small choice-letter">${String.fromCharCode(65 + choiceIndex)}</span>
                      <span>${choice}</span>
                    </div>
                  `,
                )}
              </div>
              ${question.selectedIndex == null
                ? html`<p class="small muted answer-note">Not answered.</p>`
                : question.correct
                  ? html`<p class="small text-green answer-note">Correct.</p>`
                  : html`<p class="small text-red answer-note">
                      Your answer: ${String.fromCharCode(65 + question.selectedIndex)}
                    </p>`}
              ${question.explanation ? html`<p class="explanation">${question.explanation}</p>` : ""}
              ${visualStudyLink(`${question.prompt} ${question.explanation || ""}`)}
            </article>
          `,
        )}
      </div>

      <div class="row mt-24">
        <a class="btn btn-primary" href="/app/quizzes" data-link>Back to quizzes</a>
        <button class="btn btn-ghost" type="button" id="retake">Retake</button>
      </div>
    </section>
  `;
}

function quizForm(data) {
  const { quiz, questions } = data;
  return html`
    <form id="quiz-form" class="stack">
      <div class="quiz-practice-guide">
        <p class="small muted mb-8">
          Answer each question, then submit to see your score and explanations.
        </p>
        ${learningMeter("quiz-answers", "Questions answered", 0, questions.length)}
      </div>
      ${questions.map(
        (question, index) => html`
          <fieldset class="quiz-question">
            <legend>${String(index + 1).padStart(2, "0")}. ${question.prompt}</legend>
            <div class="choice-list">
              ${question.choices.map(
                (choice, choiceIndex) => html`
                  <label class="choice">
                    <input
                      type="radio"
                      name="q-${question.id}"
                      value="${choiceIndex}"
                    >
                    <span class="mono small choice-letter">${String.fromCharCode(65 + choiceIndex)}</span>
                    <span>${choice}</span>
                  </label>
                `,
              )}
            </div>
          </fieldset>
        `,
      )}
      <div class="row">
        <button class="btn btn-primary" type="submit">Submit answers</button>
        <a class="btn btn-ghost" href="/app/quizzes" data-link>Cancel</a>
      </div>
    </form>
  `;
}

export async function detail(container, ctx, quizId) {
  setTitle("QUIZ", "Checkpoint");
  const data = await ctx.api(`/api/quizzes/${quizId}`);
  setTitle("QUIZ", data.quiz.title);

  const attempts = data.attempts.length
    ? html`
        <section class="panel mt-24" aria-labelledby="attempts-title">
          <div class="panel-head">
            <div>
              <h2 id="attempts-title">Past attempts</h2>
              <p>Your most recent completed runs.</p>
            </div>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Score</th>
                  <th>Percent</th>
                </tr>
              </thead>
              <tbody>
                ${data.attempts.map(
                  (attempt) => html`
                    <tr>
                      <td class="muted">${formatRelative(attempt.completed_at)}</td>
                      <td>${attempt.score} / ${attempt.total}</td>
                      <td>
                        <button class="btn btn-small btn-ghost" type="button" data-attempt="${attempt.id}">
                          ${attempt.total ? Math.round((attempt.score / attempt.total) * 100) : 0}%
                        </button>
                      </td>
                    </tr>
                  `,
                )}
              </tbody>
            </table>
          </div>
        </section>
      `
    : "";

  container.innerHTML = html`
    ${pageHead(
      data.quiz.title,
      data.quiz.description || "A practice checkpoint.",
      html`<a class="btn btn-ghost" href="/app/quizzes" data-link>All quizzes</a>`,
      "CHECKPOINT",
    )}
    ${learningJourney(
      "quiz",
      "Choose one answer per question. After you submit, the explanations help guide your next review.",
    )}

    <section class="panel mb-0" id="quiz-stage">
      <div class="row-between">
        <div>
          <span class="mono muted small">${data.quiz.question_count} QUESTION${data.quiz.question_count === 1 ? "" : "S"}</span>
          <p class="muted small mt-4 mb-0">
            ${data.attempts.length} previous attempt${data.attempts.length === 1 ? "" : "s"}
          </p>
        </div>
        <button class="btn btn-primary" type="button" id="start-quiz">Start attempt</button>
      </div>
    </section>

    ${attempts}

    <div id="attempt-view" class="mt-24"></div>
  `;

  const attemptView = container.querySelector("#attempt-view");

  async function start() {
    const button = container.querySelector("#start-quiz");
    if (button) button.disabled = true;
    try {
      const payload = await ctx.api(`/api/quizzes/${quizId}/attempts`, {
        method: "POST",
        body: {},
      });
      attemptView.innerHTML = quizForm(payload);
      bindSubmit(payload);
      attemptView.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      toast(error.message, "error");
      if (button) button.disabled = false;
    }
  }

  function bindSubmit(payload) {
    const form = attemptView.querySelector("#quiz-form");
    form?.addEventListener("change", () => {
      const answered = form.querySelectorAll('input[type="radio"]:checked').length;
      updateLearningMeter(
        form,
        "quiz-answers",
        answered,
        payload.questions.length,
      );
    });
    form?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const answers = payload.questions.map((question) => {
        const selected = form.querySelector(
          `input[name="q-${question.id}"]:checked`,
        );
        return {
          questionId: question.id,
          selectedIndex: selected ? Number(selected.value) : null,
        };
      });
      const submitButton = form.querySelector('button[type="submit"]');
      submitButton.disabled = true;
      try {
        const result = await ctx.api(
          `/api/quizzes/attempts/${payload.attemptId}/submit`,
          { method: "POST", body: { answers } },
        );
        container.querySelector("#quiz-stage")?.remove();
        attemptView.innerHTML = resultsView(result);
        attemptView.querySelector("#retake")?.addEventListener("click", start);
        toast("Attempt scored.", "success");
      } catch (error) {
        toast(error.message, "error");
        submitButton.disabled = false;
      }
    });
  }

  container
    .querySelector("#start-quiz")
    ?.addEventListener("click", start);

  container.querySelectorAll("[data-attempt]").forEach((button) => {
    button.addEventListener("click", async () => {
      try {
        const result = await ctx.api(`/api/quizzes/attempts/${button.dataset.attempt}`);
        attemptView.innerHTML = resultsView(result);
        attemptView.querySelector("#retake")?.addEventListener("click", start);
        attemptView.scrollIntoView({ behavior: "smooth", block: "start" });
      } catch (error) {
        toast(error.message, "error");
      }
    });
  });
}
