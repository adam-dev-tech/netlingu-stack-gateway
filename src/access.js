function isAdmin(user) {
  return Boolean(user && user.role === "admin");
}

function deckScope(user, alias = "d") {
  if (isAdmin(user)) return { sql: "1 = 1", params: [] };
  return {
    sql: `(${alias}.visibility = 'public' OR ${alias}.owner_id = ?)`,
    params: [user.id],
  };
}

function quizScope(user, alias = "q") {
  if (isAdmin(user)) return { sql: "1 = 1", params: [] };
  return {
    sql: `(${alias}.visibility = 'public' OR ${alias}.owner_id = ?)`,
    params: [user.id],
  };
}

function labScope(user, alias = "l") {
  if (isAdmin(user)) return { sql: "1 = 1", params: [] };
  return { sql: `${alias}.visibility = 'public'`, params: [] };
}

function documentScope(user, alias = "doc") {
  if (isAdmin(user)) return { sql: "1 = 1", params: [] };
  return { sql: `${alias}.visibility = 'public'`, params: [] };
}

function canManageDeck(user, deck) {
  if (!user || !deck) return false;
  return isAdmin(user) || (deck.owner_id && Number(deck.owner_id) === user.id);
}

function canViewDeck(user, deck) {
  if (!user || !deck) return false;
  if (isAdmin(user)) return true;
  if (deck.visibility === "public") return true;
  return Boolean(deck.owner_id && Number(deck.owner_id) === user.id);
}

function canViewQuiz(user, quiz) {
  if (!user || !quiz) return false;
  if (isAdmin(user)) return true;
  if (quiz.visibility === "public") return true;
  return Boolean(quiz.owner_id && Number(quiz.owner_id) === user.id);
}

function canViewLab(user, lab) {
  if (!user || !lab) return false;
  return isAdmin(user) || lab.visibility === "public";
}

function canViewDocument(user, document) {
  if (!user || !document) return false;
  return isAdmin(user) || document.visibility === "public";
}

function parseJsonArray(value) {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

module.exports = {
  isAdmin,
  deckScope,
  quizScope,
  labScope,
  documentScope,
  canManageDeck,
  canViewDeck,
  canViewQuiz,
  canViewLab,
  canViewDocument,
  parseJsonArray,
};
