const crypto = require("node:crypto");
const zlib = require("node:zlib");

const { safeEqual } = require("./auth");

// Short-lived, single-use image challenges for the sign-in and registration
// forms. The answer is only stored as a SHA-256 hash. The rasterised PNG is
// kept so the image route can serve exactly the challenge the page embedded —
// the code never appears in the markup as readable text.
const CAPTCHA_TTL_MS = 10 * 60 * 1000;
const CAPTCHA_LENGTH = 5;
// No 0/O, 1/I/L — these are the characters people most often mistype.
const CAPTCHA_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

const INK_PALETTE = [
  [29, 29, 31],
  [43, 43, 48],
  [31, 61, 92],
  [18, 75, 69],
];

// A compact 5x7 bitmap font keeps the challenge readable without shipping a
// font file or a rasterisation dependency.
const FONT = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  G: [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".###."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
  J: ["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."],
  K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  Q: [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "#.#.#", ".#.#."],
  X: ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  Z: ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
  2: [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  3: ["#####", "...#.", "..#..", "...#.", "....#", "#...#", ".###."],
  4: ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  5: ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  6: ["..##.", ".#...", "#....", "####.", "#...#", "#...#", ".###."],
  7: ["#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..."],
  8: [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  9: [".###.", "#...#", "#...#", ".####", "....#", "...#.", ".##.."],
  0: [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."],
  1: ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
};

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value =
        value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let index = 0; index < buffer.length; index += 1) {
    crc = CRC_TABLE[(crc ^ buffer[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(
    crc32(Buffer.concat([typeBuffer, data])),
    0,
  );
  return Buffer.concat([length, typeBuffer, data, checksum]);
}

function encodePng(canvas) {
  const { width, height, pixels } = canvas;
  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    // Filter type 0 (None) for every scanline.
    raw[y * stride] = 0;
    pixels.copy(raw, y * stride + 1, y * width * 3, (y + 1) * width * 3);
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // colour type: truecolour RGB
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk("IHDR", header),
    pngChunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function createCanvas(width, height) {
  const pixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    const vertical = y / (height - 1);
    for (let x = 0; x < width; x += 1) {
      const horizontal = x / (width - 1);
      const index = (y * width + x) * 3;
      pixels[index] = Math.round(252 - 7 * vertical - 3 * horizontal);
      pixels[index + 1] = Math.round(252 - 4 * vertical - 3 * horizontal);
      pixels[index + 2] = Math.round(253 - 2 * vertical - 2 * horizontal);
    }
  }
  return { width, height, pixels };
}

function blendPixel(canvas, x, y, rgb, alpha) {
  const px = Math.round(x);
  const py = Math.round(y);
  if (px < 0 || py < 0 || px >= canvas.width || py >= canvas.height) return;
  const index = (py * canvas.width + px) * 3;
  const mix = Math.max(0, Math.min(1, alpha));
  canvas.pixels[index] = Math.round(
    canvas.pixels[index] * (1 - mix) + rgb[0] * mix,
  );
  canvas.pixels[index + 1] = Math.round(
    canvas.pixels[index + 1] * (1 - mix) + rgb[1] * mix,
  );
  canvas.pixels[index + 2] = Math.round(
    canvas.pixels[index + 2] * (1 - mix) + rgb[2] * mix,
  );
}

function fillBlock(canvas, x, y, size, rgb, alpha = 1) {
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      blendPixel(canvas, x + column, y + row, rgb, alpha);
    }
  }
}

function drawDot(canvas, centerX, centerY, radius, rgb, alpha) {
  const minX = Math.floor(centerX - radius);
  const maxX = Math.ceil(centerX + radius);
  const minY = Math.floor(centerY - radius);
  const maxY = Math.ceil(centerY + radius);
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const dx = x - centerX;
      const dy = y - centerY;
      if (dx * dx + dy * dy <= radius * radius) {
        blendPixel(canvas, x, y, rgb, alpha);
      }
    }
  }
}

function drawThickLine(canvas, start, end, radius, rgb, alpha) {
  const distance = Math.hypot(end.x - start.x, end.y - start.y);
  const steps = Math.max(1, Math.ceil(distance));
  for (let step = 0; step <= steps; step += 1) {
    const progress = step / steps;
    drawDot(
      canvas,
      start.x + (end.x - start.x) * progress,
      start.y + (end.y - start.y) * progress,
      radius,
      rgb,
      alpha,
    );
  }
}

function drawCurve(canvas, width, height, rgb, alpha) {
  const start = { x: -8, y: crypto.randomInt(12, height - 12) };
  const end = { x: width + 8, y: crypto.randomInt(12, height - 12) };
  const controlOne = {
    x: crypto.randomInt(24, 84),
    y: crypto.randomInt(0, height),
  };
  const controlTwo = {
    x: crypto.randomInt(124, 186),
    y: crypto.randomInt(0, height),
  };
  const radius = 0.6 + crypto.randomInt(0, 90) / 100;

  let previous = start;
  for (let step = 1; step <= 140; step += 1) {
    const t = step / 140;
    const inverse = 1 - t;
    const point = {
      x:
        inverse * inverse * start.x +
        2 * inverse * t * controlOne.x +
        t * t * end.x,
      y:
        inverse * inverse * start.y +
        2 * inverse * t * controlOne.y +
        t * t * end.y,
    };
    drawThickLine(canvas, previous, point, radius, rgb, alpha);
    previous = point;
  }
}

function drawGlyph(canvas, character, startX, startY, scale, ink, shear) {
  const rows = FONT[character];
  if (!rows) return;
  for (let row = 0; row < rows.length; row += 1) {
    const shift = Math.round((row - 3) * shear);
    for (let column = 0; column < rows[row].length; column += 1) {
      if (rows[row][column] !== "#") continue;
      fillBlock(
        canvas,
        startX + shift + column * scale,
        startY + row * scale,
        scale,
        ink,
      );
    }
  }
}

function generateCode(length = CAPTCHA_LENGTH) {
  let code = "";
  for (let index = 0; index < length; index += 1) {
    code += CAPTCHA_ALPHABET[crypto.randomInt(0, CAPTCHA_ALPHABET.length)];
  }
  return code;
}

function normalizeAnswer(value) {
  return String(value == null ? "" : value)
    .trim()
    .toUpperCase();
}

function hashAnswer(value) {
  return crypto
    .createHash("sha256")
    .update(normalizeAnswer(value))
    .digest("hex");
}

function newChallengeId() {
  return crypto.randomBytes(24).toString("base64url");
}

function buildImage(code, options = {}) {
  const width = 208;
  const height = 64;
  const scale = options.scale || 4;
  const noise = options.noise !== false;
  const fixedInk = options.ink || null;
  const canvas = createCanvas(width, height);

  if (noise) {
    for (let index = 0; index < 46; index += 1) {
      drawDot(
        canvas,
        crypto.randomInt(0, width),
        crypto.randomInt(0, height),
        0.5 + crypto.randomInt(0, 14) / 10,
        [29, 29, 31],
        0.08,
      );
    }
    drawCurve(canvas, width, height, [0, 113, 227], 0.18);
    drawCurve(canvas, width, height, [0, 160, 168], 0.16);
  }

  const slot = (width - 24) / code.length;
  const glyphWidth = 5 * scale;
  const baseY = Math.round((height - 7 * scale) / 2);

  for (let index = 0; index < code.length; index += 1) {
    const x = Math.round(
      12 +
        slot * (index + 0.5) -
        glyphWidth / 2 +
        (noise ? crypto.randomInt(-2, 3) : 0),
    );
    const y = baseY + (noise ? crypto.randomInt(-4, 5) : 0);
    const shear = noise ? crypto.randomInt(-40, 41) / 100 : 0;
    const ink =
      fixedInk ||
      INK_PALETTE[crypto.randomInt(0, INK_PALETTE.length)];
    drawGlyph(canvas, code[index], x, y, scale, ink, shear);
  }

  if (noise) {
    drawCurve(canvas, width, height, [29, 29, 31], 0.12);
    for (let index = 0; index < 18; index += 1) {
      drawDot(
        canvas,
        crypto.randomInt(0, width),
        crypto.randomInt(0, height),
        0.5 + crypto.randomInt(0, 10) / 10,
        [29, 29, 31],
        0.05,
      );
    }
  }

  return encodePng(canvas);
}

function createChallenge(db) {
  const id = newChallengeId();
  const code = generateCode();
  const now = Date.now();
  db.prepare("DELETE FROM captcha_challenges WHERE expires_at < ?").run(now);
  db.prepare(
    `INSERT INTO captcha_challenges
       (id, answer_hash, image_data, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(id, hashAnswer(code), buildImage(code), now, now + CAPTCHA_TTL_MS);
  return { id };
}

function getChallenge(db, id) {
  if (typeof id !== "string" || !id) return null;
  const row = db
    .prepare(
      "SELECT id, image_data, expires_at FROM captcha_challenges WHERE id = ?",
    )
    .get(id);
  if (!row || Number(row.expires_at) <= Date.now()) return null;
  return row;
}

function verifyChallenge(db, id, answer) {
  if (typeof id !== "string" || !id) return false;
  const row = db
    .prepare(
      "SELECT answer_hash, expires_at FROM captcha_challenges WHERE id = ?",
    )
    .get(id);
  // Single use: an attempt consumes the challenge whether or not it succeeds.
  if (row) {
    db.prepare("DELETE FROM captcha_challenges WHERE id = ?").run(id);
  }
  if (!row || Number(row.expires_at) <= Date.now()) return false;
  return safeEqual(hashAnswer(answer), row.answer_hash);
}

module.exports = {
  CAPTCHA_TTL_MS,
  CAPTCHA_LENGTH,
  CAPTCHA_ALPHABET,
  normalizeAnswer,
  hashAnswer,
  generateCode,
  buildImage,
  createChallenge,
  getChallenge,
  verifyChallenge,
};
