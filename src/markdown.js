"use strict";

// A deliberately small Markdown renderer for study material. Raw HTML is
// never trusted: every block of text is escaped before inline formatting is
// applied, so imported or hand-written lessons cannot inject markup.

const ESCAPE_MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(
    /[&<>"']/g,
    (character) => ESCAPE_MAP[character],
  );
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/`/g, "&#96;");
}

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/<[^>]*>/g, "")
    .replace(/&[a-z#0-9]+;/g, " ")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 64);
}

function safeHref(href) {
  const value = String(href || "").trim();
  if (!value) return "";
  if (value.startsWith("#") || value.startsWith("/")) return value;
  if (/^https?:\/\//i.test(value)) return value;
  if (/^mailto:[^@\s]+@[^@\s]+$/i.test(value)) return value;
  return "";
}

function plainText(value) {
  return String(value || "")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\*\*([^*]*)\*\*/g, "$1")
    .replace(/~~([^~]*)~~/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*([^*]*)\*/g, "$1")
    .trim();
}

function renderInline(source) {
  let text = escapeHtml(source);
  const slots = [];
  const hold = (htmlValue) => {
    slots.push(htmlValue);
    return `\u0000${slots.length - 1}\u0000`;
  };

  text = text.replace(/`([^`\n]+)`/g, (_match, code) => hold(`<code>${code}</code>`));
  text = text.replace(
    /\[([^\]\n]+)\]\(([^)\s]+)\)/g,
    (match, label, href) => {
      const url = safeHref(href);
      if (!url) return label;
      const external = /^https?:\/\//i.test(url);
      const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : "";
      return hold(`<a href="${escapeAttr(url)}"${attrs}>${label}</a>`);
    },
  );

  text = text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
  text = text.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, "$1<em>$2</em>");

  // Restore protected links and code, then any slot references that were
  // themselves captured inside another inline construct.
  let previous;
  do {
    previous = text;
    text = text.replace(/\u0000(\d+)\u0000/g, (_match, index) => slots[Number(index)] || "");
  } while (text !== previous && text.includes("\u0000"));

  return text;
}

const BLOCK_START = /^(#{1,4}\s|```|~~~|:::\s?|>\s?|\s*[-*+]\s+|\s*\d+[.)]\s+|\|.*\||(?:---|\*\*\*|___)\s*$)/;

function splitTableRow(line) {
  let value = line.trim();
  if (value.startsWith("|")) value = value.slice(1);
  if (value.endsWith("|")) value = value.slice(0, -1);
  const cells = [];
  let current = "";
  let inCode = false;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (character === "`") inCode = !inCode;
    if (character === "|" && !inCode) {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += character;
  }
  cells.push(current.trim());
  return cells;
}

function parseAlignments(line) {
  const cells = splitTableRow(line);
  if (!cells.length) return null;
  const alignments = [];
  for (const cell of cells) {
    if (!/^:?-{2,}:?$/.test(cell.replace(/\s/g, ""))) return null;
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    alignments.push(left && right ? "center" : right ? "right" : left ? "left" : "");
  }
  return alignments;
}

function parseList(lines, start, indent, headings) {
  const first = lines[start].match(/^(\s*)([-*+]|\d+[.)])\s+/);
  const ordered = /\d/.test(first[2]);
  const tag = ordered ? "ol" : "ul";
  let html = `<${tag}>`;
  let index = start;

  while (index < lines.length) {
    const match = lines[index].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (!match) break;
    const currentIndent = match[1].length;
    if (currentIndent < indent) break;
    if (currentIndent > indent) {
      const nested = parseList(lines, index, currentIndent, headings);
      html += nested.html;
      index = nested.next;
      continue;
    }
    const itemOrdered = /\d/.test(match[2]);
    if (itemOrdered !== ordered) break;

    let content = match[3];
    let checkbox = "";
    const task = content.match(/^\[([ xX])\]\s+(.*)$/);
    if (task) {
      const checked = task[1].toLowerCase() === "x";
      checkbox = `<input type="checkbox" class="md-task-box" disabled${checked ? " checked" : ""}> `;
      content = task[2];
    }

    index += 1;
    const continuation = [];
    while (index < lines.length) {
      const next = lines[index];
      if (!next.trim()) {
        const after = lines[index + 1];
        if (after && /^\s{2,}\S/.test(after) && !/^\s*([-*+]|\d+[.)])\s+/.test(after)) {
          continuation.push("");
          index += 1;
          continue;
        }
        break;
      }
      if (/^\s*([-*+]|\d+[.)])\s+/.test(next)) break;
      if (/^\s{2,}\S/.test(next)) {
        continuation.push(next.trim());
        index += 1;
        continue;
      }
      break;
    }
    const body = continuation.length
      ? `${content} ${continuation.filter(Boolean).join(" ")}`.trim()
      : content;
    html += `<li${task ? ' class="md-task"' : ""}>${checkbox}${renderInline(body)}`;

    if (index < lines.length) {
      const nestedMatch = lines[index].match(/^(\s*)([-*+]|\d+[.)])\s+/);
      if (nestedMatch && nestedMatch[1].length > indent) {
        const nested = parseList(lines, index, nestedMatch[1].length, headings);
        html += nested.html;
        index = nested.next;
      }
    }
    html += "</li>";
  }

  return { html: `${html}</${tag}>`, next: index };
}

const CALLOUTS = {
  note: { label: "Note", className: "note" },
  tip: { label: "Tip", className: "tip" },
  warning: { label: "Warning", className: "warn" },
  important: { label: "Important", className: "warn" },
  caution: { label: "Caution", className: "warn" },
  exam: { label: "Exam focus", className: "exam" },
};

function renderBlocks(lines, state) {
  let html = "";
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];

    if (!line.trim()) {
      index += 1;
      continue;
    }

    const fence = line.match(/^\s*(```|~~~)\s*([\w+#-]*)\s*$/);
    if (fence) {
      const marker = fence[1];
      const language = fence[2];
      index += 1;
      const code = [];
      while (index < lines.length && !new RegExp(`^\\s*${marker}\\s*$`).test(lines[index])) {
        code.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      const className = language ? ` class="language-${escapeAttr(language)}"` : "";
      html += `<pre class="md-code"><code${className}>${escapeHtml(code.join("\n"))}</code></pre>`;
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2];
      const id = state.uniqueId(slugify(plainText(text)) || "section");
      if (level <= 3) {
        state.headings.push({ level, id, text: plainText(text) });
      }
      html += `<h${level} id="${id}">${renderInline(text)}</h${level}>`;
      index += 1;
      continue;
    }

    if (/^\s*(?:---|\*\*\*|___)\s*$/.test(line)) {
      html += "<hr>";
      index += 1;
      continue;
    }

    const container = line.match(/^:::\s*([A-Za-z-]+)?\s*(.*)$/);
    if (container) {
      const type = (container[1] || "note").toLowerCase();
      const title = container[2];
      index += 1;
      const body = [];
      while (index < lines.length && !/^:::\s*$/.test(lines[index])) {
        body.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      if (type === "hint" || type === "spoiler") {
        html += `<details class="md-details"><summary>${renderInline(title || "Reveal the reasoning")}</summary>${renderBlocks(body, state)}</details>`;
      } else {
        html += `<aside class="md-callout md-callout-note"><p class="md-callout-title">${escapeHtml(title || type)}</p>${renderBlocks(body, state)}</aside>`;
      }
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quoted = [];
      while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
        quoted.push(lines[index].replace(/^\s*>\s?/, ""));
        index += 1;
      }
      const marker = quoted[0] && quoted[0].match(/^\[!([A-Za-z]+)\]\s*(.*)$/);
      if (marker && CALLOUTS[marker[1].toLowerCase()]) {
        const config = CALLOUTS[marker[1].toLowerCase()];
        const rest = marker[2] ? [marker[2], ...quoted.slice(1)] : quoted.slice(1);
        html += `<aside class="md-callout md-callout-${config.className}"><p class="md-callout-title">${config.label}</p>${renderBlocks(rest, state)}</aside>`;
      } else {
        html += `<blockquote>${renderBlocks(quoted, state)}</blockquote>`;
      }
      continue;
    }

    if (
      line.includes("|") &&
      index + 1 < lines.length &&
      parseAlignments(lines[index + 1])
    ) {
      const alignments = parseAlignments(lines[index + 1]);
      const header = splitTableRow(line);
      index += 2;
      const rows = [];
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) {
        rows.push(splitTableRow(lines[index]));
        index += 1;
      }
      const alignClass = (position) =>
        alignments[position] ? ` class="align-${alignments[position]}"` : "";
      html += '<div class="md-table-wrap"><table class="md-table"><thead><tr>';
      header.forEach((cell, position) => {
        html += `<th${alignClass(position)}>${renderInline(cell)}</th>`;
      });
      html += "</tr></thead><tbody>";
      for (const row of rows) {
        html += "<tr>";
        header.forEach((_cell, position) => {
          html += `<td${alignClass(position)}>${renderInline(row[position] || "")}</td>`;
        });
        html += "</tr>";
      }
      html += "</tbody></table></div>";
      continue;
    }

    if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      const list = parseList(lines, index, line.match(/^(\s*)/)[1].length, state);
      html += list.html;
      index = list.next;
      continue;
    }

    // Paragraph: gather until a blank line or a block-level construct.
    const paragraph = [line.trim()];
    index += 1;
    while (
      index < lines.length &&
      lines[index].trim() &&
      !BLOCK_START.test(lines[index]) &&
      !(
        lines[index].includes("|") &&
        index + 1 < lines.length &&
        parseAlignments(lines[index + 1])
      )
    ) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    html += `<p>${renderInline(paragraph.join(" "))}</p>`;
  }

  return html;
}

function stripFrontmatter(source) {
  const text = String(source == null ? "" : source).replace(/\r\n?/g, "\n");
  if (!text.startsWith("---\n")) return { data: {}, body: text };
  const end = text.indexOf("\n---", 4);
  if (end === -1) return { data: {}, body: text };
  const block = text.slice(4, end);
  const data = {};
  for (const line of block.split("\n")) {
    const match = line.match(/^([A-Za-z][\w-]*)\s*:\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    data[match[1].toLowerCase()] = value;
  }
  const body = text.slice(end + 4).replace(/^\n+/, "");
  return { data, body };
}

function renderMarkdown(source) {
  const { body } = stripFrontmatter(source);
  const state = {
    headings: [],
    seen: new Set(),
    uniqueId(base) {
      let id = base || "section";
      if (!this.seen.has(id)) {
        this.seen.add(id);
        return id;
      }
      let suffix = 2;
      while (this.seen.has(`${id}-${suffix}`)) suffix += 1;
      id = `${id}-${suffix}`;
      this.seen.add(id);
      return id;
    },
  };
  const html = renderBlocks(body.split("\n"), state);
  return { html, headings: state.headings, body };
}

module.exports = {
  escapeHtml,
  escapeAttr,
  slugify,
  safeHref,
  renderMarkdown,
  stripFrontmatter,
};
