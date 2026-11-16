import {
  html,
  raw,
  pageHead,
  emptyState,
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

function examCard(quiz) {
  const average =
    quiz.average == null ? null : Math.round(Number(quiz.average));
  return html`
    <article class="exam-card">
      <div class="row-between">
        <span class="mono muted small">TIMED EXAM</span>
        <span class="badge badge-public">${quiz.timed_minutes} min</span>
      </div>
      <h3><a href="/app/exams/${quiz.id}" data-link>${quiz.title}</a></h3>
      <p>${quiz.description || "A timed practice exam."}</p>
      <div class="row wrap">
        <span class="tag">${quiz.question_count} questions</span>
        <span class="tag">${Math.round((quiz.timed_minutes * 60) / Math.max(1, quiz.question_count))}s / question</span>
        ${average == null ? html`<span class="tag">not attempted</span>` : ""}
      </div>
      ${average == null ? "" : learningScore(average, "Average score")}
      <div class="row mt-auto">
        <a class="btn btn-small btn-primary" href="/app/exams/${quiz.id}" data-link>Open exam</a>
      </div>
    </article>
  `;
}

export async function list(container, ctx) {
  setTitle("EXAMS", "Practice exams");
  const { quizzes } = await ctx.api("/api/quizzes");
  const exams = quizzes.filter((quiz) => quiz.mode === "exam");

  container.innerHTML = html`
    ${pageHead(
      "Practice exams",
      "Timed, exam-style runs. Explanations stay hidden until you submit.",
      "",
      "EXAMS",
    )}
    ${learningJourney(
      "exam",
      "Take a timed run when you feel ready. After you submit, use the explanations to choose what to review.",
    )}
    <div class="mt-24">
      ${exams.length
        ? html`<div class="exam-grid">${exams.map(examCard)}</div>`
        : emptyState(
            "No practice exams yet",
            "An administrator can publish a timed quiz to make it appear here.",
          )}
    </div>
  `;
}

function formatClock(totalSeconds) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

function resultsView(result) {
  const attempt = result.attempt || {};
  const total = Number(attempt.total || result.questions.length || 0);
  const score = Number(attempt.score || 0);
  const percent = total ? Math.round((score / total) * 100) : 0;
  const passed = percent >= 70;

  return html`
    <section class="panel exam-results">
      <div class="result-score">
        <span class="mono muted small">FINAL SCORE</span>
        <strong>${percent}%</strong>
        <span class="badge ${passed ? "badge-ok" : "badge-warn"}">${passed ? "Pass" : "Below pass"}</span>
      </div>
      <div class="result-meta">
        <span>${score} / ${total} correct</span>
        ${attempt.timedMinutes
          ? html`<span>${attempt.timedMinutes} minute limit</span>`
          : ""}
        ${attempt.overtime
          ? html`<span class="badge badge-warn">Submitted after the deadline</span>`
          : attempt.timedMinutes
            ? html`<span class="badge badge-ok">Within time</span>`
            : ""}
        ${attempt.completed_at
          ? html`<span class="muted small">${formatRelative(attempt.completed_at)}</span>`
          : ""}
      </div>
      ${learningScore(percent, "Exam score")}
      <p class="study-next-step">
        <strong>Next step:</strong>
        ${passed
          ? "Review any uncertain answers, then choose another timed run when ready."
          : "Read the explanations for missed questions, then revisit those topics before retaking the exam."}
      </p>
      <div class="row">
        <a class="btn btn-primary" href="/app/exams" data-link>Back to exams</a>
        <button class="btn btn-ghost" type="button" id="retake">Retake</button>
      </div>
    </section>

    <section class="stack mt-24">
      ${result.questions.map(
        (question, index) => html`
          <article class="quiz-question exam-review ${question.correct ? "is-correct" : "is-wrong"}">
            <div class="row-between">
              <span class="mono muted small">QUESTION ${String(index + 1).padStart(2, "0")}</span>
              <span class="badge ${question.correct ? "badge-ok" : "badge-warn"}">
                ${question.correct ? "Correct" : "Review"}
              </span>
            </div>
            <h3>${question.prompt}</h3>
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
              ? html`<p class="small muted mb-0">Not answered.</p>`
              : question.correct
                ? html`<p class="small text-green mb-0">Correct.</p>`
                : html`<p class="small text-red mb-0">
                    Your answer: ${String.fromCharCode(65 + question.selectedIndex)}
                  </p>`}
            ${question.explanation
              ? html`<p class="small muted answer-note mb-0">${question.explanation}</p>`
              : ""}
            ${visualStudyLink(`${question.prompt} ${question.explanation || ""}`)}
          </article>
        `,
      )}
    </section>
  `;
}

export async function detail(container, ctx, examId) {
  setTitle("EXAM", "Practice exam");
  const data = await ctx.api(`/api/quizzes/${examId}`);
  if (data.quiz.mode !== "exam") {
    ctx.navigate(`/app/quizzes/${examId}`, { replace: true });
    return;
  }
  setTitle("EXAM", data.quiz.title);

  const attempts = data.attempts.length
    ? html`
        <section class="panel mt-24">
          <div class="panel-head">
            <div>
              <h2>Past attempts</h2>
              <p>Select an attempt to review the answers.</p>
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
      data.quiz.description || "A timed practice exam.",
      html`<a class="btn btn-ghost" href="/app/exams" data-link>All exams</a>`,
      "TIMED EXAM",
    )}
    ${learningJourney(
      "exam",
      "Answer each question at your pace. Your explanations appear after you submit.",
    )}

    <section class="panel mt-24" id="exam-stage">
      <div class="exam-brief">
        <div>
          <span class="mono muted small">${data.quiz.question_count} QUESTIONS · ${data.quiz.timed_minutes} MINUTES</span>
          <h2>${data.quiz.title}</h2>
          <p class="muted">
            The timer starts when you begin. Answers submit automatically when
            time runs out, and explanations unlock only after submission.
          </p>
        </div>
        <div class="exam-stat-grid">
          <div class="exam-stat">
            <strong>${data.quiz.question_count}</strong>
            <span>questions</span>
          </div>
          <div class="exam-stat">
            <strong>${data.quiz.timed_minutes}</strong>
            <span>minutes</span>
          </div>
          <div class="exam-stat">
            <strong>70%</strong>
            <span>pass mark</span>
          </div>
        </div>
      </div>
      <div class="row mt-16">
        <button class="btn btn-primary" type="button" id="start-exam">Start timed exam</button>
      </div>
    </section>

    ${attempts}
    <div id="attempt-view" class="mt-24"></div>
  `;

  const attemptView = container.querySelector("#attempt-view");
  let cleanupTimer = null;

  async function reviewAttempt(attemptId) {
    try {
      const result = await ctx.api(`/api/quizzes/attempts/${attemptId}`);
      attemptView.innerHTML = resultsView(result);
      attemptView.querySelector("#retake")?.addEventListener("click", start);
      attemptView.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      toast(error.message, "error");
    }
  }

  container.querySelectorAll("[data-attempt]").forEach((button) => {
    button.addEventListener("click", () => reviewAttempt(button.dataset.attempt));
  });

  async function start() {
    const button = container.querySelector("#start-exam");
    if (button) button.disabled = true;
    try {
      const payload = await ctx.api(`/api/quizzes/${examId}/attempts`, {
        method: "POST",
        body: {},
      });
      runAttempt(payload);
    } catch (error) {
      toast(error.message, "error");
      if (button) button.disabled = false;
    }
  }

  function runAttempt(payload) {
    container.querySelector("#exam-stage")?.remove();
    const answers = new Map();
    const totalSeconds = payload.deadlineAt
      ? Math.max(0, Math.round((payload.deadlineAt - Date.now()) / 1000))
      : 0;
    let remaining = totalSeconds;
    let submitting = false;
    let current = 0;

    attemptView.innerHTML = html`
      <div class="exam-runner" id="exam-runner">
        <div class="exam-runner-bar">
          <div>
            <span class="mono muted small">${payload.quiz.title}</span>
            <strong id="exam-clock" class="exam-clock" aria-live="polite">${formatClock(remaining)}</strong>
          </div>
          <div class="exam-runner-actions">
            <span class="small muted" id="exam-progress-label">0 of ${payload.questions.length} answered</span>
            <button class="btn btn-small btn-primary" type="button" id="submit-exam">Submit exam</button>
          </div>
        </div>

        ${learningMeter("exam-answers", "Questions answered", 0, payload.questions.length)}

        <div class="exam-layout">
          <div class="exam-page" id="exam-page"></div>
          <aside class="exam-nav" aria-label="Question navigation">
            <p class="mono muted small">QUESTIONS</p>
            <div class="exam-nav-grid" id="exam-nav-grid">
              ${payload.questions.map(
                (question, index) => html`
                  <button class="exam-nav-dot" type="button" data-jump="${index}" aria-label="Question ${index + 1}">
                    ${index + 1}
                  </button>
                `,
              )}
            </div>
            <p class="small muted mt-16 mb-0">
              Unanswered questions are marked wrong at submission.
            </p>
          </aside>
        </div>
      </div>
    `;

    const page = attemptView.querySelector("#exam-page");
    const clock = attemptView.querySelector("#exam-clock");
    const progressLabel = attemptView.querySelector("#exam-progress-label");
    const navGrid = attemptView.querySelector("#exam-nav-grid");

    function renderQuestion() {
      const question = payload.questions[current];
      page.innerHTML = html`
        <div class="row-between">
          <span class="mono muted small">
            QUESTION ${String(current + 1).padStart(2, "0")} OF ${payload.questions.length}
          </span>
          <span class="tag">${payload.quiz.timedMinutes} minute exam</span>
        </div>
        <h2 class="exam-prompt">${question.prompt}</h2>
        <div class="choice-list">
          ${question.choices.map(
            (choice, choiceIndex) => html`
              <label class="choice ${answers.get(question.id) === choiceIndex ? "is-selected" : ""}">
                <input
                  type="radio"
                  name="exam-q-${question.id}"
                  value="${choiceIndex}"
                  ${answers.get(question.id) === choiceIndex ? "checked" : ""}
                >
                <span class="mono small choice-letter">${String.fromCharCode(65 + choiceIndex)}</span>
                <span>${choice}</span>
              </label>
            `,
          )}
        </div>
        <div class="row-between mt-24">
          <button class="btn btn-ghost" type="button" id="prev-question" ${current === 0 ? "disabled" : ""}>
            Previous
          </button>
          <button class="btn btn-primary" type="button" id="next-question">
            ${current === payload.questions.length - 1 ? "Review answers" : "Next question"}
          </button>
        </div>
      `;

      page.querySelectorAll('input[type="radio"]').forEach((input) => {
        input.addEventListener("change", () => {
          answers.set(question.id, Number(input.value));
          page.querySelectorAll(".choice").forEach((choice) => choice.classList.remove("is-selected"));
          input.closest(".choice")?.classList.add("is-selected");
          updateProgress();
        });
      });

      page.querySelector("#prev-question")?.addEventListener("click", () => {
        if (current > 0) {
          current -= 1;
          renderQuestion();
        }
      });
      page.querySelector("#next-question")?.addEventListener("click", () => {
        if (current < payload.questions.length - 1) {
          current += 1;
          renderQuestion();
        } else {
          attemptView.querySelector(".exam-nav")?.scrollIntoView({ behavior: "smooth" });
        }
      });
      updateProgress();
    }

    function updateProgress() {
      const count = answers.size;
      progressLabel.textContent = `${count} of ${payload.questions.length} answered`;
      updateLearningMeter(
        attemptView,
        "exam-answers",
        count,
        payload.questions.length,
      );
      navGrid.querySelectorAll("[data-jump]").forEach((dot) => {
        const index = Number(dot.dataset.jump);
        const question = payload.questions[index];
        dot.classList.toggle("is-answered", answers.has(question.id));
        dot.classList.toggle("is-current", index === current);
      });
    }

    navGrid.querySelectorAll("[data-jump]").forEach((dot) => {
      dot.addEventListener("click", () => {
        current = Number(dot.dataset.jump);
        renderQuestion();
        page.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    async function submit(automatic = false) {
      if (submitting) return;
      submitting = true;
      if (cleanupTimer) {
        window.clearInterval(cleanupTimer);
        cleanupTimer = null;
      }
      const submitButton = attemptView.querySelector("#submit-exam");
      if (submitButton) {
        submitButton.disabled = true;
        submitButton.textContent = "Submitting…";
      }
      if (automatic) toast("Time is up. Submitting your exam.", "info");
      try {
        const result = await ctx.api(
          `/api/quizzes/attempts/${payload.attemptId}/submit`,
          {
            method: "POST",
            body: {
              answers: payload.questions.map((question) => ({
                questionId: question.id,
                selectedIndex: answers.has(question.id) ? answers.get(question.id) : null,
              })),
            },
          },
        );
        attemptView.innerHTML = resultsView(result);
        attemptView.querySelector("#retake")?.addEventListener("click", start);
        window.scrollTo({ top: 0, behavior: "smooth" });
        toast(automatic ? "Exam submitted at the deadline." : "Exam submitted.", "success");
      } catch (error) {
        toast(error.message, "error");
        submitting = false;
        if (submitButton) {
          submitButton.disabled = false;
          submitButton.textContent = "Submit exam";
        }
        if (automatic) startTimer();
      }
    }

    function startTimer() {
      if (!payload.deadlineAt) return;
      const tick = () => {
        remaining = Math.max(
          0,
          Math.round((payload.deadlineAt - Date.now()) / 1000),
        );
        clock.textContent = formatClock(remaining);
        clock.classList.toggle("is-urgent", remaining <= 60);
        if (remaining <= 0) {
          window.clearInterval(cleanupTimer);
          cleanupTimer = null;
          submit(true);
        }
      };
      tick();
      cleanupTimer = window.setInterval(tick, 1000);
    }

    attemptView.querySelector("#submit-exam")?.addEventListener("click", () => {
      const unanswered = payload.questions.length - answers.size;
      const prompt =
        unanswered > 0
          ? `${unanswered} question${unanswered === 1 ? "" : "s"} unanswered. Submit anyway?`
          : "Submit your exam now?";
      if (window.confirm(prompt)) submit(false);
    });

    renderQuestion();
    startTimer();
    attemptView.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  container.querySelector("#start-exam")?.addEventListener("click", start);

  return () => {
    if (cleanupTimer) window.clearInterval(cleanupTimer);
  };
}
