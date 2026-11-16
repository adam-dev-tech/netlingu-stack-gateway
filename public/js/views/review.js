import {
  html,
  raw,
  pageHead,
  emptyState,
  setTitle,
  toast,
  tagRow,
} from "../ui.js";
import {
  learningJourney,
  learningMeter,
  updateLearningMeter,
  visualStudyLink,
} from "../learning-journey.js";

const RATING_LABELS = [
  { rating: 0, label: "Again", hint: "1", className: "rating-again" },
  { rating: 1, label: "Hard", hint: "2", className: "rating-hard" },
  { rating: 2, label: "Good", hint: "3", className: "rating-good" },
  { rating: 3, label: "Easy", hint: "4", className: "rating-easy" },
];

function reviewShell({ deckName, front, back, index, total, revealed }) {
  return html`
    <div class="review-top">
      <span class="mono">${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}</span>
      <span>${deckName}</span>
    </div>

    <article class="flashcard" aria-live="polite">
      <div>
        <p class="deck-name">${deckName}</p>
        <p class="question">${front}</p>
        ${revealed ? html`<p class="answer">${back || "No answer text on this card."}</p>` : ""}
        ${revealed ? visualStudyLink(`${front} ${back || ""}`) : ""}
      </div>
    </article>

    ${revealed
      ? html`
          <div class="review-actions" role="group" aria-label="Rate your recall">
            ${RATING_LABELS.map(
              (item) => html`
                <button
                  class="rating-btn ${item.className}"
                  type="button"
                  data-rating="${item.rating}"
                >
                  ${item.label}
                  <small>${item.hint}</small>
                </button>
              `,
            )}
          </div>
          <p class="muted small mt-16 review-hint">
            Press <span class="kbd">1</span>–<span class="kbd">4</span> to rate · <span class="kbd">space</span> flips the card
          </p>
        `
      : html`
          <div class="review-actions">
            <button class="btn btn-primary btn-block reveal-btn" type="button" id="reveal-btn">
              Show answer
            </button>
          </div>
          <p class="muted small mt-16 review-hint">
            Press <span class="kbd">space</span> or <span class="kbd">enter</span> to reveal.
          </p>
        `}
  `;
}

export async function render(container, ctx) {
  setTitle("REVIEW", "Review");
  container.innerHTML = html`
    ${pageHead(
      "Review",
      "Recall the answer first, then rate honestly. The schedule handles the rest.",
      html`<a class="btn btn-ghost" href="/app/decks" data-link>Decks</a>`,
      "SPACED REPETITION",
    )}
    ${learningJourney(
      "review",
      "Try to recall each answer first. Rate it honestly, then use a checkpoint to test what stuck.",
    )}
    <div class="review-session-progress" id="review-session-progress"></div>
    <div class="review-wrap" id="review-root"></div>
  `;

  const root = container.querySelector("#review-root");
  const sessionProgress = container.querySelector("#review-session-progress");
  let cards = [];
  let index = 0;
  let revealed = false;
  let reviewed = 0;
  let busy = false;
  let finished = false;
  let queueTotal = 0;
  let keyHandler = null;

  const cleanup = () => {
    if (keyHandler) window.removeEventListener("keydown", keyHandler);
  };

  function finish() {
    finished = true;
    cleanup();
    root.innerHTML = html`
      <div class="panel complete-panel">
        <p class="mono muted small kicker-tight">SESSION COMPLETE</p>
        <h2>${reviewed} card${reviewed === 1 ? "" : "s"} reviewed</h2>
        <p class="muted">
          ${reviewed > 0
            ? "Your answers are scheduled. Come back when the next batch is due."
            : "Nothing was due. Your queue is already clear."}
        </p>
        <div class="row justify-center mt-16">
          <a class="btn btn-primary" href="/app" data-link>Back to dashboard</a>
          <a class="btn btn-ghost" href="/app/quizzes" data-link>Take a quiz</a>
        </div>
      </div>
    `;
    ctx.refreshDue();
  }

  function showCard() {
    revealed = false;
    const card = cards[index];
    root.innerHTML = reviewShell({
      deckName: card.deck_name,
      front: card.front,
      back: card.back,
      index,
      total: cards.length,
      revealed: false,
    });
    bind();
  }

  async function rate(rating) {
    if (busy || !revealed || finished) return;
    busy = true;
    const card = cards[index];
    root.querySelectorAll("[data-rating]").forEach((button) => {
      button.disabled = true;
    });
    try {
      await ctx.api(`/api/review/${card.id}`, {
        method: "POST",
        body: { rating },
      });
      reviewed += 1;
      updateLearningMeter(
        sessionProgress,
        "review-cards",
        reviewed,
        cards.length,
      );
      index += 1;
      busy = false;
      if (index >= cards.length) {
        finish();
      } else {
        showCard();
      }
    } catch (error) {
      busy = false;
      toast(error.message, "error");
      root.querySelectorAll("[data-rating]").forEach((button) => {
        button.disabled = false;
      });
    }
  }

  function reveal() {
    if (revealed || finished) return;
    revealed = true;
    const card = cards[index];
    root.innerHTML = reviewShell({
      deckName: card.deck_name,
      front: card.front,
      back: card.back,
      index,
      total: cards.length,
      revealed: true,
    });
    bind();
    root.querySelector("[data-rating='2']")?.focus();
  }

  function bind() {
    root.querySelector("#reveal-btn")?.addEventListener("click", reveal);
    root.querySelectorAll("[data-rating]").forEach((button) => {
      button.addEventListener("click", () => rate(Number(button.dataset.rating)));
    });
  }

  keyHandler = (event) => {
    if (finished || event.target.closest("input, textarea, select")) return;
    if (!revealed && (event.key === " " || event.key === "Enter")) {
      event.preventDefault();
      reveal();
      return;
    }
    if (revealed && ["1", "2", "3", "4"].includes(event.key)) {
      event.preventDefault();
      rate(Number(event.key) - 1);
    }
  };
  window.addEventListener("keydown", keyHandler);

  try {
    const data = await ctx.api("/api/review/queue?limit=20");
    cards = data.cards;
    queueTotal = data.dueTotal;
    if (cards.length === 0) {
      finish();
      return cleanup;
    }
    sessionProgress.innerHTML = learningMeter(
      "review-cards",
      "Cards reviewed",
      0,
      cards.length,
    );
    root.insertAdjacentHTML(
      "beforebegin",
      html`<div class="notice notice-spaced">
        <strong>${queueTotal}</strong> card${queueTotal === 1 ? "" : "s"} due across your decks.
        This session loads up to 20.
      </div>`,
    );
    showCard();
  } catch (error) {
    root.innerHTML = html`
      <div class="notice notice-bad" role="alert">
        <strong>Could not load the review queue.</strong>
        <p class="mb-0">${error.message}</p>
      </div>
    `;
  }

  return cleanup;
}
