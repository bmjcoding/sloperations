/**
 * Zero-dependency Markdown deck parser for doc-cards.
 */

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderInline(raw) {
  const tokens = [];
  let text = raw.replace(/`([^`]+)`/g, (_, code) => {
    const idx = tokens.length;
    tokens.push(`<code>${escapeHtml(code)}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  text = escapeHtml(text);

  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, label, href) => {
    return `<a href="${href}">${label}</a>`;
  });

  text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  text = text.replace(/\\n/g, "<br>");
  text = text.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => tokens[Number(i)]);
  return text;
}

export function parseFrontmatter(source) {
  const normalized = source.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    return { meta: {}, body: normalized };
  }
  const endIdx = normalized.indexOf("\n---\n", 4);
  if (endIdx === -1) {
    return { meta: {}, body: normalized };
  }
  const fmBlock = normalized.slice(4, endIdx);
  const body = normalized.slice(endIdx + 5);
  const meta = {};
  for (const line of fmBlock.split("\n")) {
    const m = line.match(/^\s*([A-Za-z0-9_-]+)\s*:\s*(.*)\s*$/);
    if (!m) continue;
    let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (val === "true") val = true;
    else if (val === "false") val = false;
    meta[m[1]] = val;
  }
  return { meta, body };
}

export function splitCards(body) {
  const lines = body.split("\n");
  const cards = [];
  let current = [];
  let inFence = false;

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      current.push(line);
      continue;
    }
    if (!inFence && /^\s*---\s*$/.test(line)) {
      const text = current.join("\n").trim();
      if (text) cards.push(text);
      current = [];
      continue;
    }
    current.push(line);
  }
  const tail = current.join("\n").trim();
  if (tail) cards.push(tail);
  return cards;
}

function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
  const cells = [];
  let buf = "";
  let inCode = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === "`") {
      inCode = !inCode;
      buf += ch;
    } else if (ch === "|" && !inCode) {
      cells.push(buf.trim());
      buf = "";
    } else {
      buf += ch;
    }
  }
  cells.push(buf.trim());
  return cells;
}

function isTableSeparator(line) {
  const cells = splitTableRow(line);
  return cells.length >= 2 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function renderTable(headers, rows) {
  const threeCol = headers.length === 3;
  const looksLikeTimeline =
    threeCol &&
    rows.length > 0 &&
    rows.every((r) => (r[0] || "").length <= 36) &&
    rows.some((r) => (r[2] || "").length >= 50);

  const thead = headers.map((h) => `<th>${renderInline(h)}</th>`).join("");
  const tbody = rows
    .map((cells) => {
      const tds = headers
        .map((_, idx) => {
          const raw = cells[idx] ?? "";
          let cls = "";
          if (looksLikeTimeline) {
            cls = idx === 0 ? ' class="col-key"' : idx === 1 ? ' class="col-ref"' : ' class="col-desc"';
          }
          if (looksLikeTimeline && idx === 1 && raw.includes(" // ")) {
            const [top, ...rest] = raw.split(" // ");
            return `<td${cls}>${renderInline(top)}<span class="sub">${renderInline(rest.join(" // "))}</span></td>`;
          }
          return `<td${cls}>${renderInline(raw)}</td>`;
        })
        .join("");
      return `<tr>${tds}</tr>`;
    })
    .join("\n");

  return `<table>\n<thead><tr>${thead}</tr></thead>\n<tbody>\n${tbody}\n</tbody>\n</table>`;
}

function renderMetaRow(raw) {
  const parts = raw
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((pair) => {
      const colon = pair.indexOf(":");
      if (colon === -1) return `<span>${renderInline(pair)}</span>`;
      const k = pair.slice(0, colon).trim();
      const v = pair.slice(colon + 1).trim();
      return `<span><strong>${escapeHtml(k)}:</strong> ${renderInline(v)}</span>`;
    });
  return `<div class="meta-row">${parts.join("")}</div>`;
}

export function markdownCardToHtml(cardMd) {
  const lines = cardMd.split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    const fence = line.match(/^\s*```(.*)$/);
    if (fence) {
      const codeLines = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ type: "code", html: `<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>` });
      continue;
    }

    const metaMatch = line.match(/^meta:\s*(.+)$/);
    if (metaMatch) {
      blocks.push({ type: "meta", html: renderMetaRow(metaMatch[1]) });
      i++;
      continue;
    }

    const hMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      blocks.push({ type: `h${level}`, html: `<h${level}>${renderInline(hMatch[2].trim())}</h${level}>` });
      i++;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const qLines = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        qLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      blocks.push({ type: "note", html: `<div class="note">${renderInline(qLines.join(" ").trim())}</div>` });
      continue;
    }

    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push({ type: "table", html: renderTable(headers, rows) });
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        let itemText = lines[i].replace(/^\s*\d+\.\s+/, "").trim();
        i++;
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*(\d+\.|[-*])\s+/.test(lines[i])) {
          itemText += " " + lines[i].trim();
          i++;
        }
        items.push(itemText);
      }
      const lis = items
        .map((txt, idx) => {
          const num = String(idx + 1).padStart(2, "0");
          return `<li><span class="num">${num}</span><div>${renderInline(txt)}</div></li>`;
        })
        .join("\n");
      blocks.push({ type: "ol", html: `<ol class="list">\n${lis}\n</ol>` });
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        let itemText = lines[i].replace(/^\s*[-*]\s+/, "").trim();
        i++;
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*(\d+\.|[-*])\s+/.test(lines[i])) {
          itemText += " " + lines[i].trim();
          i++;
        }
        items.push(itemText);
      }
      const lis = items
        .map((txt) => `<li><span class="dot">•</span><div>${renderInline(txt)}</div></li>`)
        .join("\n");
      blocks.push({ type: "ul", html: `<ul class="bullets">\n${lis}\n</ul>` });
      continue;
    }

    const pLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*(#{1,3}\s|```|>\s?|\d+\.\s|[-*]\s|meta:\s)/.test(lines[i]) &&
      !(lines[i].includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      pLines.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: "p", html: `<p>${renderInline(pLines.join(" "))}</p>` });
  }

  const out = [];
  let idx = 0;
  while (idx < blocks.length) {
    const b = blocks[idx];
    if (b.type === "h2") {
      const section = [];
      let j = idx + 1;
      while (j < blocks.length && blocks[j].type !== "h2" && blocks[j].type !== "note") {
        section.push(blocks[j]);
        j++;
      }
      if (section.length === 1 && section[0].type === "table") {
        out.push(`<div>\n${b.html}\n<div class="panel panel-table">\n${section[0].html}\n</div>\n</div>`);
      } else {
        out.push(`<div class="panel">\n${b.html}\n${section.map((s) => s.html).join("\n")}\n</div>`);
      }
      idx = j;
      continue;
    }
    out.push(b.html);
    idx++;
  }

  return out.join("\n");
}
