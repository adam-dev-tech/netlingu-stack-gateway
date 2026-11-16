class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function text(value, options = {}) {
  const { min = 0, max = 5000, trim = true, field = "value" } = options;
  if (typeof value !== "string") {
    throw new HttpError(400, `${field} must be text`);
  }
  const result = trim ? value.trim() : value;
  if (result.length < min) {
    throw new HttpError(400, `${field} must be at least ${min} characters`);
  }
  if (result.length > max) {
    throw new HttpError(400, `${field} must be at most ${max} characters`);
  }
  return result;
}

function oneOf(value, allowed, field = "value") {
  if (!allowed.includes(value)) {
    throw new HttpError(400, `${field} is not valid`);
  }
  return value;
}

function integer(value, options = {}) {
  const { min = 0, max = Number.MAX_SAFE_INTEGER, field = "value" } = options;
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new HttpError(400, `${field} must be an integer between ${min} and ${max}`);
  }
  return number;
}

function optionalText(value, options = {}) {
  if (value === undefined || value === null || value === "") return "";
  return text(value, options);
}

function email(value) {
  const result = text(value, { min: 3, max: 254, field: "email" }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) {
    throw new HttpError(400, "email is not valid");
  }
  return result;
}

function parseJson(body, field = "body") {
  if (!body) throw new HttpError(400, `${field} is required`);
  if (typeof body === "object") return body;
  try {
    return JSON.parse(body);
  } catch {
    throw new HttpError(400, `${field} must be valid JSON`);
  }
}

function asyncHandler(fn) {
  return function wrapped(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function stripHtml(input) {
  return String(input || "")
    .replace(/<\s*br\s*\/?\s*>/gi, "\n")
    .replace(/<\s*\/\s*(div|p|li|tr)\s*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/\r/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function safeFilename(name) {
  const base = String(name || "upload")
    .replace(/[^\w.\-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 120);
  return base || "upload";
}

function toFtsQuery(input) {
  const tokens = String(input || "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2 && token.length <= 40)
    .slice(0, 12);
  if (tokens.length === 0) return null;
  return tokens.map((token) => `"${token.replace(/"/g, '""')}"`).join(" AND ");
}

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
  const days = new Set(timestamps.map(dayKey));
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

module.exports = {
  HttpError,
  text,
  oneOf,
  integer,
  optionalText,
  email,
  parseJson,
  asyncHandler,
  stripHtml,
  safeFilename,
  toFtsQuery,
  startOfToday,
  dayKey,
  computeStreak,
};
