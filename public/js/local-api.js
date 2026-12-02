// Local-first study progress.
//
// Anonymous visitors never create an account. Content (lessons, decks, quizzes,
// labs, the library) still comes from the server, while every piece of personal
// progress is read from and written to localStorage. api.js consults this
// module only after /api/me reports a guest session, so signed-in users keep
// the original server-side behaviour.

const STORAGE_KEY = "netlingu.progress.v1";
const DAY_MS = 24 * 60 * 60 * 1000;

let localMode = false;
let memoryState = null;
const cardCache = new Map();

export function setLocalMode(value) {
  localMode = Boolean(value);
}

export function isLocalMode() {
  return localMode;
}

function localError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function emptyState() {
  return {
    version: 1,
    cards: {},
    quizAttempts: [],
    nextAttemptId: 1,
    labs: {},
    notes: [],
    nextNoteId: 1,
    lessons: {},
    projects: {},
    scenarios: {},
  };
}

function state() {
  if (memoryState) return memoryState;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      memoryState = emptyState();
      return memoryState;
    }
    const parsed = JSON.parse(raw);
    memoryState = {
      ...emptyState(),
      ...parsed,
      cards: parsed.cards && typeof parsed.cards === "object" ? parsed.cards : {},
      quizAttempts: Array.isArray(parsed.quizAttempts) ? parsed.quizAttempts : [],
      labs: parsed.labs && typeof parsed.labs === "object" ? parsed.labs : {},
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
      lessons: parsed.lessons && typeof parsed.lessons === "object" ? parsed.lessons : {},
      projects: parsed.projects && typeof parsed.projects === "object" ? parsed.projects : {},
      scenarios: parsed.scenarios && typeof parsed.scenarios === "object" ? parsed.scenarios : {},
    };
    return memoryState;
  } catch {
    memoryState = emptyState();
    return memoryState;
  }
}

function save() {
  if (!memoryState) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(memoryState));
  } catch (error) {
    // Private mode or a full quota should not break the session; progress just
    // stays in memory for the rest of this tab.
    console.warn("Netlingu could not persist progress to this browser.", error);
  }
}

function splitPath(path) {
  const index = path.indexOf("?");
  const pathname = index === -1 ? path : path.slice(0, index);
  const search = index === -1 ? "" : path.slice(index + 1);
  return { pathname, searchParams: new URLSearchParams(search) };
}

async function fetchContent(path) {
  const headers = new Headers();
  headers.set("accept-language", window.NetlinguI18n?.locale || "en");
  const response = await fetch(path, {
    headers,
    credentials: "same-origin",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw localError(
      response.status,
      (data && data.error) || `Request failed (${response.status})`,
    );
  }
  return data;
}

function normalizeBody(body) {
  if (!body) return {};
  if (typeof body === "string") {
    try {
      return JSON.parse(body);
    } catch {
      return {};
    }
  }
  return body;
}

// --- scheduling -----------------------------------------------------------

const RATINGS = { 0: "again", 1: "hard", 2: "good", 3: "easy" };

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round(value) {
  return Math.round(value * 100) / 100;
}

function schedule(current, rating, now = Date.now()) {
  const base = current || {};
  let ease = Number(base.ease ?? 2.5);
  let interval = Number(base.interval_days ?? 0);
  let reps = Number(base.reps ?? 0);
  let lapses = Number(base.lapses ?? 0);
  let stateName = base.state || "new";

  if (!Number.isInteger(rating) || !(rating in RATINGS)) {
    throw localError(400, "rating must be 0, 1, 2, or 3");
  }

  if (rating === 0) {
    ease = clamp(ease - 0.2, 1.3, 3);
    interval = 0;
    reps = 0;
    lapses += 1;
    stateName = "learning";
  } else if (rating === 1) {
    ease = clamp(ease - 0.15, 1.3, 3);
    interval = Math.max(1, interval * 1.2);
    reps += 1;
    stateName = "review";
  } else if (rating === 2) {
    interval = interval > 0 ? interval * ease : 1;
    reps += 1;
    stateName = "review";
  } else {
    ease = clamp(ease + 0.15, 1.3, 3);
    interval = interval > 0 ? interval * ease * 1.3 : 4;
    reps += 1;
    stateName = "review";
  }

  interval = clamp(round(interval), 0, 365);
  const delayMs = rating === 0 ? 10 * 60 * 1000 : interval * DAY_MS;

  return {
    due_at: Math.round(now + delayMs),
    interval_days: interval,
    ease: round(ease),
    reps,
    lapses,
    state: stateName,
    last_rating: rating,
    last_reviewed_at: Math.round(now),
  };
}

// --- time helpers ---------------------------------------------------------

function startOfToday(now = Date.now()) {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function dayKey(timestamp) {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function computeStreak(timestamps, now = Date.now()) {
  const days = new Set(timestamps.filter(Boolean).map(dayKey));
  if (days.size === 0) return 0;
  let cursor = new Date(now);
  cursor.setHours(0, 0, 0, 0);
  if (!days.has(dayKey(cursor.getTime()))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!days.has(dayKey(cursor.getTime()))) return 0;
  }
  let streak = 0;
  while (days.has(dayKey(cursor.getTime()))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

// --- card helpers ---------------------------------------------------------

function decorateCard(card) {
  const progress = state().cards[card.id];
  return {
    ...card,
    due_at: progress ? progress.due_at : null,
    interval_days: progress ? Number(progress.interval_days || 0) : 0,
    ease: progress ? Number(progress.ease || 2.5) : 2.5,
    reps: progress ? Number(progress.reps || 0) : 0,
    state: progress ? progress.state : "new",
  };
}

function dueCards(cards, limit) {
  const now = Date.now();
  const decorated = cards.map(decorateCard);
  const due = decorated.filter(
    (card) => card.due_at == null || card.due_at <= now,
  );
  due.sort((left, right) => {
    const leftDue = left.due_at == null ? 0 : left.due_at;
    const rightDue = right.due_at == null ? 0 : right.due_at;
    return leftDue - rightDue || left.id - right.id;
  });
  return { cards: due.slice(0, limit), total: due.length };
}

async function allReviewCards() {
  const data = await fetchContent("/api/review/cards");
  const cards = Array.isArray(data.cards) ? data.cards : [];
  for (const card of cards) cardCache.set(card.id, card);
  return cards;
}

async function resolveDeckId(cardId) {
  if (cardCache.has(cardId)) return cardCache.get(cardId).deck_id;
  try {
    await allReviewCards();
  } catch {
    return null;
  }
  return cardCache.has(cardId) ? cardCache.get(cardId).deck_id : null;
}

// --- dashboard ------------------------------------------------------------

async function buildDashboard() {
  const now = Date.now();
  const [cards, labsData] = await Promise.all([
    allReviewCards().catch(() => []),
    fetchContent("/api/labs").catch(() => ({ labs: [] })),
  ]);
  const labs = Array.isArray(labsData.labs) ? labsData.labs : [];
  const local = state();

  const due = dueCards(cards, 0).total;
  const reviewedToday = Object.values(local.cards).filter(
    (entry) => entry.last_reviewed_at && entry.last_reviewed_at >= startOfToday(now),
  ).length;

  const completed = local.quizAttempts.filter((attempt) => attempt.completedAt);
  const quizAverage = completed.length
    ? Math.round(
        completed.reduce(
          (sum, attempt) =>
            sum + (attempt.total ? (attempt.score * 100) / attempt.total : 0),
          0,
        ) / completed.length,
      )
    : null;

  const labById = new Map(labs.map((lab) => [lab.id, lab]));
  const labsCompleted = labs.filter(
    (lab) => local.labs[lab.id] && local.labs[lab.id].status === "completed",
  ).length;

  const activity = [
    ...Object.values(local.cards)
      .map((entry) => entry.last_reviewed_at)
      .filter(Boolean),
    ...completed.map((attempt) => attempt.completedAt),
    ...Object.values(local.labs)
      .filter((entry) => entry.status && entry.status !== "not_started")
      .map((entry) => entry.updated_at),
  ];

  const topicMap = new Map();
  for (const attempt of completed) {
    for (const question of attempt.questions || []) {
      const selected = attempt.answers ? attempt.answers[question.id] : null;
      if (selected == null) continue;
      const tags = String(question.tags || "")
        .split(/[,\s]+/)
        .filter(Boolean);
      for (const tag of tags) {
        const entry = topicMap.get(tag) || { tag, correct: 0, total: 0 };
        entry.total += 1;
        if (selected === question.correctIndex) entry.correct += 1;
        topicMap.set(tag, entry);
      }
    }
  }
  const weakTopics = [...topicMap.values()]
    .filter((entry) => entry.total >= 3 && entry.correct / entry.total < 0.7)
    .map((entry) => ({
      tag: entry.tag,
      accuracy: Math.round((entry.correct / entry.total) * 100),
      total: entry.total,
    }))
    .sort((left, right) => left.accuracy - right.accuracy)
    .slice(0, 5);

  const cardById = new Map(cards.map((card) => [card.id, card]));
  const recentReviews = Object.entries(local.cards)
    .filter(([, entry]) => entry.last_reviewed_at)
    .map(([id, entry]) => ({
      title: cardById.get(Number(id))?.front || "Flashcard",
      t: entry.last_reviewed_at,
      type: "review",
    }));
  const recentAttempts = completed.map((attempt) => ({
    title: attempt.quizTitle || "Quiz",
    t: attempt.completedAt,
    type: "quiz",
    score: attempt.score,
    total: attempt.total,
  }));
  const recentLabs = Object.entries(local.labs)
    .filter(([, entry]) => entry.status && entry.status !== "not_started")
    .map(([id, entry]) => ({
      title: labById.get(Number(id))?.title || "Lab",
      t: entry.updated_at,
      type: "lab",
      status: entry.status,
    }));
  const recent = [...recentReviews, ...recentAttempts, ...recentLabs]
    .sort((left, right) => Number(right.t) - Number(left.t))
    .slice(0, 8)
    .map((row) => ({
      ...row,
      t: Number(row.t),
      score:
        row.type === "quiz" && row.total
          ? Math.round((Number(row.score) / Number(row.total)) * 100)
          : null,
    }));

  return {
    stats: {
      dueCards: due,
      reviewedToday,
      quizAverage,
      quizAttempts: completed.length,
      labsTotal: labs.length,
      labsCompleted,
      notes: local.notes.length,
    },
    streak: computeStreak(activity, now),
    weakTopics,
    recent,
  };
}

// --- notes ----------------------------------------------------------------

function noteShape(note) {
  return {
    id: note.id,
    title: note.title,
    body: note.body,
    topic: note.topic,
    created_at: note.created_at,
    updated_at: note.updated_at,
  };
}

function optionalText(value, max, field) {
  if (value == null) return "";
  if (typeof value !== "string") throw localError(400, `${field} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) {
    throw localError(400, `${field} must be at most ${max} characters`);
  }
  return trimmed;
}

function requiredTitle(value) {
  if (typeof value !== "string") throw localError(400, "title must be text");
  const trimmed = value.trim();
  if (!trimmed) throw localError(400, "title must be at least 1 characters");
  if (trimmed.length > 200) {
    throw localError(400, "title must be at most 200 characters");
  }
  return trimmed;
}

// --- quiz results ---------------------------------------------------------

function resultsPayload(attempt) {
  const timedMinutes = Number(attempt.timedMinutes || 0);
  const completedAt = Number(attempt.completedAt || 0);
  const overtime = Boolean(
    timedMinutes &&
      completedAt > Number(attempt.startedAt) + timedMinutes * 60 * 1000 + 60 * 1000,
  );
  return {
    attempt: {
      id: attempt.id,
      quizId: attempt.quizId,
      score: Number(attempt.score || 0),
      total: Number(attempt.total || 0),
      startedAt: Number(attempt.startedAt),
      completedAt,
      started_at: Number(attempt.startedAt),
      completed_at: completedAt,
      timedMinutes,
      overtime,
      percentage: attempt.total
        ? Math.round((Number(attempt.score || 0) / Number(attempt.total)) * 100)
        : 0,
    },
    questions: (attempt.questions || []).map((question) => {
      const selectedIndex =
        attempt.answers && attempt.answers[question.id] != null
          ? Number(attempt.answers[question.id])
          : null;
      return {
        id: question.id,
        prompt: question.prompt,
        choices: question.choices,
        explanation: question.explanation,
        tags: question.tags,
        correctIndex: Number(question.correctIndex),
        selectedIndex,
        correct: selectedIndex != null && selectedIndex === Number(question.correctIndex),
      };
    }),
  };
}

function pruneAttempts() {
  const local = state();
  const pending = local.quizAttempts.filter((attempt) => !attempt.completedAt);
  const completed = local.quizAttempts
    .filter((attempt) => attempt.completedAt)
    .sort((left, right) => right.completedAt - left.completedAt)
    .slice(0, 40);
  local.quizAttempts = [...completed, ...pending];
}

// --- local request handling ----------------------------------------------

export async function handleLocal(path, method, rawBody) {
  const { pathname, searchParams } = splitPath(path);
  const body = normalizeBody(rawBody);
  const local = state();

  if (method === "GET" && pathname === "/api/dashboard") {
    return { handled: true, data: await buildDashboard() };
  }

  if (method === "GET" && pathname === "/api/review/queue") {
    const cards = await allReviewCards();
    const limit = Math.min(
      50,
      Math.max(1, Number.parseInt(searchParams.get("limit") || "20", 10) || 20),
    );
    const due = dueCards(cards, limit);
    return { handled: true, data: { cards: due.cards, dueTotal: due.total } };
  }

  const reviewMatch = pathname.match(/^\/api\/review\/(\d+)$/);
  if (method === "POST" && reviewMatch) {
    const cardId = Number(reviewMatch[1]);
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || !(rating in RATINGS)) {
      throw localError(400, "rating must be 0, 1, 2, or 3");
    }
    const current = local.cards[cardId] || {};
    const next = schedule(current, rating);
    const deckId = current.deckId ?? (await resolveDeckId(cardId));
    local.cards[cardId] = { ...next, deckId: deckId ?? null };
    save();
    return { handled: true, data: next };
  }

  if (method === "GET" && pathname === "/api/notes") {
    const notes = [...local.notes]
      .sort((left, right) => right.updated_at - left.updated_at || right.id - left.id)
      .map(noteShape);
    return { handled: true, data: { notes } };
  }

  if (method === "POST" && pathname === "/api/notes") {
    const timestamp = Date.now();
    const note = {
      id: local.nextNoteId++,
      title: requiredTitle(body.title),
      body: optionalText(body.body, 50000, "body"),
      topic: optionalText(body.topic, 100, "topic"),
      created_at: timestamp,
      updated_at: timestamp,
    };
    local.notes.push(note);
    save();
    return { handled: true, data: { note: noteShape(note) } };
  }

  const noteMatch = pathname.match(/^\/api\/notes\/(\d+)$/);
  if (method === "PATCH" && noteMatch) {
    const note = local.notes.find((entry) => entry.id === Number(noteMatch[1]));
    if (!note) throw localError(404, "Note not found");
    if (body.title !== undefined) note.title = requiredTitle(body.title);
    if (body.body !== undefined) note.body = optionalText(body.body, 50000, "body");
    if (body.topic !== undefined) note.topic = optionalText(body.topic, 100, "topic");
    note.updated_at = Date.now();
    save();
    return { handled: true, data: { note: noteShape(note) } };
  }

  if (method === "DELETE" && noteMatch) {
    const index = local.notes.findIndex(
      (entry) => entry.id === Number(noteMatch[1]),
    );
    if (index === -1) throw localError(404, "Note not found");
    local.notes.splice(index, 1);
    save();
    return { handled: true, data: { ok: true } };
  }

  const startMatch = pathname.match(/^\/api\/quizzes\/(\d+)\/attempts$/);
  if (method === "POST" && startMatch) {
    const quizId = Number(startMatch[1]);
    const study = await fetchContent(`/api/quizzes/${quizId}/study`);
    const questions = (study.questions || []).map((question) => ({
      id: Number(question.id),
      prompt: question.prompt,
      choices: question.choices,
      correctIndex: Number(question.correctIndex),
      explanation: question.explanation,
      tags: question.tags,
    }));
    if (!questions.length) throw localError(400, "This quiz has no questions");
    const startedAt = Date.now();
    const id = local.nextAttemptId++;
    const timedMinutes = Number(study.quiz.timedMinutes || 0);
    local.quizAttempts.push({
      id,
      quizId,
      quizTitle: study.quiz.title,
      startedAt,
      completedAt: null,
      score: 0,
      total: questions.length,
      timedMinutes,
      answers: {},
      questions,
    });
    pruneAttempts();
    save();
    return {
      handled: true,
      data: {
        attemptId: id,
        quiz: {
          id: quizId,
          title: study.quiz.title,
          description: study.quiz.description,
          mode: study.quiz.mode,
          timedMinutes,
        },
        startedAt,
        deadlineAt: timedMinutes ? startedAt + timedMinutes * 60 * 1000 : null,
        questions: questions.map((question) => ({
          id: question.id,
          prompt: question.prompt,
          choices: question.choices,
        })),
      },
    };
  }

  const submitMatch = pathname.match(/^\/api\/quizzes\/attempts\/([^/]+)\/submit$/);
  if (method === "POST" && submitMatch) {
    const attempt = local.quizAttempts.find(
      (entry) => String(entry.id) === String(submitMatch[1]),
    );
    if (!attempt) throw localError(404, "Attempt not found");
    if (attempt.completedAt) {
      throw localError(409, "This attempt was already submitted");
    }

    const answerMap = new Map();
    const submitted = body.answers;
    if (Array.isArray(submitted)) {
      for (const answer of submitted) {
        if (!answer) continue;
        answerMap.set(
          String(answer.questionId ?? answer.question_id),
          answer.selectedIndex ?? answer.selected_index,
        );
      }
    } else if (submitted && typeof submitted === "object") {
      for (const [questionId, selected] of Object.entries(submitted)) {
        answerMap.set(String(questionId), selected);
      }
    }

    let score = 0;
    const answers = {};
    for (const question of attempt.questions || []) {
      const raw = answerMap.get(String(question.id));
      const selected =
        raw === undefined || raw === null || raw === "" ? null : Number(raw);
      const valid =
        selected !== null &&
        Number.isInteger(selected) &&
        selected >= 0 &&
        selected <= 7;
      answers[question.id] = valid ? selected : null;
      if (valid && selected === Number(question.correctIndex)) score += 1;
    }
    attempt.answers = answers;
    attempt.score = score;
    attempt.total = (attempt.questions || []).length;
    attempt.completedAt = Date.now();
    pruneAttempts();
    save();
    return { handled: true, data: resultsPayload(attempt) };
  }

  const attemptMatch = pathname.match(/^\/api\/quizzes\/attempts\/([^/]+)$/);
  if (method === "GET" && attemptMatch) {
    const attempt = local.quizAttempts.find(
      (entry) => String(entry.id) === String(attemptMatch[1]),
    );
    if (!attempt) throw localError(404, "Attempt not found");
    if (!attempt.completedAt) {
      throw localError(409, "This attempt has not been submitted yet");
    }
    return { handled: true, data: resultsPayload(attempt) };
  }

  const labMatch = pathname.match(/^\/api\/labs\/(\d+)\/progress$/);
  if (method === "PUT" && labMatch) {
    const status = body.status;
    if (!["not_started", "in_progress", "completed"].includes(status)) {
      throw localError(400, "status is not valid");
    }
    const notes = optionalText(body.notes, 5000, "notes");
    const updated_at = Date.now();
    local.labs[Number(labMatch[1])] = { status, notes, updated_at };
    save();
    return { handled: true, data: { ok: true, status, notes, updated_at } };
  }

  const lessonMatch = pathname.match(
    /^\/api\/paths\/([^/]+)\/lessons\/([^/]+)\/progress$/,
  );
  if (method === "POST" && lessonMatch) {
    const pathSlug = decodeURIComponent(lessonMatch[1]);
    const lessonSlug = decodeURIComponent(lessonMatch[2]);
    const key = `${pathSlug}/${lessonSlug}`;
    const completed = Boolean(body.completed);
    const timestamp = Date.now();
    const previous = local.lessons[key] || {};
    local.lessons[key] = {
      pathSlug,
      lessonSlug,
      completed_at: completed ? timestamp : null,
      viewed_at: previous.viewed_at || timestamp,
    };
    save();
    const completedCount = Object.values(local.lessons).filter(
      (entry) => entry.pathSlug === pathSlug && entry.completed_at,
    ).length;
    let total = 0;
    try {
      const detail = await fetchContent(
        `/api/paths/${encodeURIComponent(pathSlug)}`,
      );
      total = (detail.path.lessons || []).length;
    } catch {
      total = 0;
    }
    return {
      handled: true,
      data: {
        completed,
        completedCount,
        percent: total ? Math.round((completedCount / total) * 100) : 0,
      },
    };
  }

  const projectMatch = pathname.match(/^\/api\/projects\/([^/]+)\/progress$/);
  if (method === "POST" && projectMatch) {
    const slug = decodeURIComponent(projectMatch[1]);
    const detail = await fetchContent(
      `/api/projects/${encodeURIComponent(slug)}`,
    );
    const total = Number(detail.project.taskCount || 0);
    const raw = Array.isArray(body.checked) ? body.checked : [];
    const checked = [
      ...new Set(
        raw
          .map((value) => Number(value))
          .filter(
            (value) => Number.isInteger(value) && value >= 0 && value < total,
          ),
      ),
    ].sort((left, right) => left - right);
    const completed = total > 0 && checked.length >= total;
    const timestamp = Date.now();
    local.projects[slug] = {
      checked,
      completed_at: completed ? timestamp : null,
      updated_at: timestamp,
    };
    save();
    return {
      handled: true,
      data: {
        checked,
        taskCount: total,
        percent: total ? Math.round((checked.length / total) * 100) : 0,
        completed,
      },
    };
  }

  const scenarioMatch = pathname.match(/^\/api\/scenarios\/([^/]+)\/progress$/);
  if (method === "POST" && scenarioMatch) {
    const slug = decodeURIComponent(scenarioMatch[1]);
    const solved = Boolean(body.solved);
    const timestamp = Date.now();
    const previous = local.scenarios[slug] || { attempts: 0, solved_at: null };
    const next = {
      attempts: Number(previous.attempts || 0) + 1,
      solved_at: solved ? timestamp : previous.solved_at || null,
      updated_at: timestamp,
    };
    local.scenarios[slug] = next;
    save();
    return {
      handled: true,
      data: { solved: Boolean(next.solved_at), attempts: next.attempts },
    };
  }

  return { handled: false };
}

// --- overlays for content responses --------------------------------------

export async function overlayLocal(path, data) {
  const { pathname } = splitPath(path);
  const local = state();
  const method = "GET";

  if (method === "GET" && pathname === "/api/decks") {
    const now = Date.now();
    const decks = (data.decks || []).map((deck) => {
      const notDue = Object.values(local.cards).filter(
        (entry) => entry.deckId === deck.id && entry.due_at != null && entry.due_at > now,
      ).length;
      return {
        ...deck,
        due_count: Math.max(0, Number(deck.card_count || 0) - notDue),
        can_manage: false,
      };
    });
    return { ...data, decks };
  }

  const deckCardsMatch = pathname.match(/^\/api\/decks\/(\d+)\/cards$/);
  if (deckCardsMatch) {
    const deckId = Number(deckCardsMatch[1]);
    const deck = { ...data.deck, can_manage: false };
    const cards = (data.cards || []).map((card) => {
      cardCache.set(card.id, { ...card, deck_id: deckId });
      const progress = local.cards[card.id];
      if (progress && progress.deckId !== deckId) {
        progress.deckId = deckId;
      }
      return decorateCard({ ...card, deck_id: deckId });
    });
    save();
    return { ...data, deck, cards };
  }

  if (method === "GET" && pathname === "/api/quizzes") {
    const quizzes = (data.quizzes || []).map((quiz) => {
      const attempts = local.quizAttempts.filter(
        (attempt) => attempt.quizId === quiz.id && attempt.completedAt,
      );
      const average = attempts.length
        ? Math.round(
            attempts.reduce(
              (sum, attempt) =>
                sum + (attempt.total ? (attempt.score * 100) / attempt.total : 0),
              0,
            ) / attempts.length,
          )
        : null;
      return { ...quiz, attempt_count: attempts.length, average };
    });
    return { ...data, quizzes };
  }

  const quizMatch = pathname.match(/^\/api\/quizzes\/(\d+)$/);
  if (method === "GET" && quizMatch) {
    const quizId = Number(quizMatch[1]);
    const attempts = local.quizAttempts
      .filter((attempt) => attempt.quizId === quizId && attempt.completedAt)
      .sort((left, right) => right.completedAt - left.completedAt)
      .slice(0, 10)
      .map((attempt) => ({
        id: attempt.id,
        score: Number(attempt.score || 0),
        total: Number(attempt.total || 0),
        started_at: Number(attempt.startedAt),
        completed_at: Number(attempt.completedAt),
      }));
    return { ...data, attempts };
  }

  if (method === "GET" && pathname === "/api/labs") {
    const labs = (data.labs || []).map((lab) => {
      const progress = local.labs[lab.id];
      return {
        ...lab,
        status: progress ? progress.status : "not_started",
        notes: progress ? progress.notes : "",
        updated_at: progress ? progress.updated_at : null,
      };
    });
    return { ...data, labs };
  }

  const labDetailMatch = pathname.match(/^\/api\/labs\/(\d+)$/);
  if (method === "GET" && labDetailMatch) {
    const progress = local.labs[Number(labDetailMatch[1])];
    return {
      ...data,
      progress: progress
        ? {
            status: progress.status,
            notes: progress.notes,
            updated_at: progress.updated_at,
          }
        : { status: "not_started", notes: "", updated_at: null },
    };
  }

  if (method === "GET" && pathname === "/api/paths") {
    const paths = (data.paths || []).map((pathItem) => {
      const lessons = Array.isArray(pathItem.lessons) ? pathItem.lessons : [];
      const completed = new Set(
        Object.values(local.lessons)
          .filter(
            (entry) => entry.pathSlug === pathItem.slug && entry.completed_at,
          )
          .map((entry) => entry.lessonSlug),
      );
      const completedCount = lessons.filter((lesson) =>
        completed.has(lesson.slug),
      ).length;
      const next = lessons.find((lesson) => !completed.has(lesson.slug));
      return {
        ...pathItem,
        completedCount,
        percent: lessons.length
          ? Math.round((completedCount / lessons.length) * 100)
          : 0,
        nextLesson: next ? { slug: next.slug, title: next.title } : null,
      };
    });
    return { ...data, paths };
  }

  const pathDetailMatch = pathname.match(/^\/api\/paths\/([^/]+)$/);
  if (method === "GET" && pathDetailMatch) {
    const pathItem = data.path;
    const completed = new Set(
      Object.values(local.lessons)
        .filter(
          (entry) => entry.pathSlug === pathItem.slug && entry.completed_at,
        )
        .map((entry) => entry.lessonSlug),
    );
    const lessons = (pathItem.lessons || []).map((lesson) => ({
      ...lesson,
      completed: completed.has(lesson.slug),
    }));
    const completedCount = lessons.filter((lesson) => lesson.completed).length;
    const next = lessons.find((lesson) => !lesson.completed);
    return {
      ...data,
      path: {
        ...pathItem,
        lessons,
        completedCount,
        percent: lessons.length
          ? Math.round((completedCount / lessons.length) * 100)
          : 0,
        nextLesson: next ? { slug: next.slug, title: next.title } : null,
      },
    };
  }

  const lessonMatch = pathname.match(
    /^\/api\/paths\/([^/]+)\/lessons\/([^/]+)$/,
  );
  if (method === "GET" && lessonMatch) {
    const completed = new Set(
      Object.values(local.lessons)
        .filter(
          (entry) => entry.pathSlug === data.path.slug && entry.completed_at,
        )
        .map((entry) => entry.lessonSlug),
    );
    const total = Number(data.path.lessonCount || 0);
    return {
      ...data,
      lesson: {
        ...data.lesson,
        completed: completed.has(data.lesson.slug),
      },
      percent: total ? Math.round((completed.size / total) * 100) : 0,
    };
  }

  if (method === "GET" && pathname === "/api/projects") {
    const projects = (data.projects || []).map((project) => {
      const progress = local.projects[project.slug];
      const checked = progress ? progress.checked : [];
      const total = Number(project.taskCount || 0);
      return {
        ...project,
        checkedCount: checked.length,
        percent: total ? Math.round((checked.length / total) * 100) : 0,
        completed: Boolean(progress && progress.completed_at),
      };
    });
    return { ...data, projects };
  }

  const projectDetailMatch = pathname.match(/^\/api\/projects\/([^/]+)$/);
  if (method === "GET" && projectDetailMatch) {
    const project = data.project;
    const progress = local.projects[project.slug];
    const checked = progress ? progress.checked : [];
    const total = Number(project.taskCount || 0);
    return {
      ...data,
      project: {
        ...project,
        checked,
        percent: total ? Math.round((checked.length / total) * 100) : 0,
        completed: Boolean(progress && progress.completed_at),
      },
    };
  }

  if (method === "GET" && pathname === "/api/scenarios") {
    const scenarios = (data.scenarios || []).map((scenario) => {
      const progress = local.scenarios[scenario.slug];
      return {
        ...scenario,
        solved: Boolean(progress && progress.solved_at),
        attempts: progress ? Number(progress.attempts || 0) : 0,
      };
    });
    return { ...data, scenarios };
  }

  const scenarioDetailMatch = pathname.match(/^\/api\/scenarios\/([^/]+)$/);
  if (method === "GET" && scenarioDetailMatch) {
    const scenario = data.scenario;
    const progress = local.scenarios[scenario.slug];
    return {
      ...data,
      scenario: {
        ...scenario,
        solved: Boolean(progress && progress.solved_at),
        attempts: progress ? Number(progress.attempts || 0) : 0,
      },
    };
  }

  return data;
}
