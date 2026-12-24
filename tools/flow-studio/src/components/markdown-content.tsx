import * as React from "react";

const MAX_INLINE_DEPTH = 8;
const MAX_BLOCK_DEPTH = 6;

const ESCAPABLE_PUNCTUATION = new Set("\\`*_{}[]()#+-.!~>|");
const WORD_CHAR_RE = /[A-Za-z0-9_]/;
const AUTOLINK_RE = /^<(https?:\/\/[^\s<>]+|mailto:[^\s<>]+)>/i;
const FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const CODE_LANG_RE = /^[A-Za-z0-9_+#.-]{1,32}$/;
const HEADING_RE = /^ {0,3}(#{1,6})\s+(.+?)(?:\s+#+\s*)?$/;
const HR_RE = /^ {0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;
const BLOCKQUOTE_RE = /^ {0,3}>/;
const UL_ITEM_RE = /^([ \t]*)([-*+])\s+(.*)$/;
const OL_ITEM_RE = /^([ \t]*)(\d{1,9})\.\s+(.*)$/;
const TASK_ITEM_RE = /^\[([ xX])\]\s+(.*)$/;

function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

function classifySafeLinkUrl(rawUrl: string): "external" | "mailto" | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      parsed.hostname.length > 0
    ) {
      return "external";
    }
    if (parsed.protocol === "mailto:" && parsed.pathname.trim().length > 0) {
      return "mailto";
    }
    return null;
  } catch {
    return null;
  }
}

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && WORD_CHAR_RE.test(ch);
}

function findClosingBackticks(text: string, from: number, tickLen: number): number {
  let i = from;
  while (i < text.length) {
    if (text[i] === "`") {
      let run = 0;
      while (i + run < text.length && text[i + run] === "`") {
        run += 1;
      }
      if (run === tickLen) {
        return i;
      }
      i += run;
      continue;
    }
    i += 1;
  }
  return -1;
}

function findClosingDelimiter(
  text: string,
  from: number,
  delimiter: string,
  intrawordGuard: boolean,
): number {
  const delimLen = delimiter.length;
  const delimChar = delimiter[0];
  let i = from;

  while (i < text.length) {
    const ch = text[i];

    if (ch === "\\" && i + 1 < text.length && ESCAPABLE_PUNCTUATION.has(text[i + 1] ?? "")) {
      i += 2;
      continue;
    }

    if (ch === "`") {
      let tickLen = 0;
      while (i + tickLen < text.length && text[i + tickLen] === "`") {
        tickLen += 1;
      }
      const closeTick = findClosingBackticks(text, i + tickLen, tickLen);
      if (closeTick !== -1) {
        i = closeTick + tickLen;
        continue;
      }
      i += tickLen;
      continue;
    }

    // When searching for single `*` or `_`, skip paired double delimiters like `**bold**`.
    if (
      delimLen === 1 &&
      delimChar &&
      text.startsWith(`${delimChar}${delimChar}`, i) &&
      !text.startsWith(`${delimChar}${delimChar}${delimChar}`, i)
    ) {
      const nextAfterDouble = text[i + 2];
      if (nextAfterDouble && !/\s/.test(nextAfterDouble)) {
        const doubleClose = findClosingDelimiter(
          text,
          i + 2,
          `${delimChar}${delimChar}`,
          intrawordGuard,
        );
        if (doubleClose !== -1) {
          i = doubleClose + 2;
          continue;
        }
      }
    }

    if (text.startsWith(delimiter, i)) {
      const prevChar = text[i - 1];
      const nextChar = text[i + delimLen];
      const hasContent = i > from;
      const validClose =
        hasContent &&
        prevChar !== undefined &&
        !/\s/.test(prevChar) &&
        (!intrawordGuard || !isWordChar(nextChar));

      if (validClose) {
        return i;
      }
    }

    i += 1;
  }

  return -1;
}

function parseLink(
  text: string,
  start: number,
): { label: string; url: string; end: number } | null {
  if (text[start] !== "[") {
    return null;
  }

  let i = start + 1;
  let bracketDepth = 1;
  while (i < text.length && bracketDepth > 0) {
    const ch = text[i];
    if (ch === "\\" && i + 1 < text.length && ESCAPABLE_PUNCTUATION.has(text[i + 1] ?? "")) {
      i += 2;
      continue;
    }
    if (ch === "`") {
      let tickLen = 0;
      while (i + tickLen < text.length && text[i + tickLen] === "`") {
        tickLen += 1;
      }
      const closeTick = findClosingBackticks(text, i + tickLen, tickLen);
      if (closeTick !== -1) {
        i = closeTick + tickLen;
        continue;
      }
      i += tickLen;
      continue;
    }
    if (ch === "[") {
      bracketDepth += 1;
    } else if (ch === "]") {
      bracketDepth -= 1;
      if (bracketDepth === 0) {
        break;
      }
    }
    i += 1;
  }

  if (bracketDepth !== 0 || text[i] !== "]" || text[i + 1] !== "(") {
    return null;
  }

  const label = text.slice(start + 1, i);
  let urlPos = i + 2;
  while (urlPos < text.length && text[urlPos] === " ") {
    urlPos += 1;
  }

  let url = "";
  if (text[urlPos] === "<") {
    const closeAngle = text.indexOf(">", urlPos + 1);
    if (closeAngle === -1) {
      return null;
    }
    url = text.slice(urlPos + 1, closeAngle).trim();
    urlPos = closeAngle + 1;
  } else {
    const urlStart = urlPos;
    let parenDepth = 0;
    while (urlPos < text.length) {
      const ch = text[urlPos];
      if (ch === "\\" && urlPos + 1 < text.length) {
        urlPos += 2;
        continue;
      }
      if (ch === "(") {
        parenDepth += 1;
      } else if (ch === ")") {
        if (parenDepth === 0) {
          break;
        }
        parenDepth -= 1;
      } else if (/\s/.test(ch ?? "")) {
        break;
      }
      urlPos += 1;
    }
    url = text.slice(urlStart, urlPos).trim();
  }

  // Skip optional whitespace and quoted title before closing `)`.
  while (urlPos < text.length && text[urlPos] === " ") {
    urlPos += 1;
  }
  if (text[urlPos] === '"' || text[urlPos] === "'") {
    const quote = text[urlPos];
    urlPos += 1;
    while (urlPos < text.length && text[urlPos] !== quote) {
      if (text[urlPos] === "\\" && urlPos + 1 < text.length) {
        urlPos += 2;
        continue;
      }
      urlPos += 1;
    }
    if (text[urlPos] !== quote) {
      return null;
    }
    urlPos += 1;
    while (urlPos < text.length && text[urlPos] === " ") {
      urlPos += 1;
    }
  }

  if (text[urlPos] !== ")" || url.length === 0) {
    return null;
  }

  return { label, url, end: urlPos + 1 };
}

function renderInline(
  text: string,
  keyPrefix: string,
  depth = 0,
  insideLink = false,
): React.ReactNode[] {
  if (depth >= MAX_INLINE_DEPTH || text.length === 0) {
    return text ? [text] : [];
  }

  const nodes: React.ReactNode[] = [];
  let plainBuffer = "";
  let tokenIndex = 0;
  let pos = 0;

  const flushPlain = () => {
    if (plainBuffer.length > 0) {
      nodes.push(plainBuffer);
      plainBuffer = "";
    }
  };

  const nextKey = () => {
    const key = `${keyPrefix}-${tokenIndex}`;
    tokenIndex += 1;
    return key;
  };

  while (pos < text.length) {
    const ch = text[pos];

    // Backslash escape for Markdown punctuation
    if (ch === "\\" && pos + 1 < text.length && ESCAPABLE_PUNCTUATION.has(text[pos + 1] ?? "")) {
      plainBuffer += text[pos + 1];
      pos += 2;
      continue;
    }

    // Inline code (`...` or ``...``)
    if (ch === "`") {
      let tickLen = 0;
      while (pos + tickLen < text.length && text[pos + tickLen] === "`") {
        tickLen += 1;
      }
      const closeIdx = findClosingBackticks(text, pos + tickLen, tickLen);
      if (closeIdx !== -1) {
        let codeText = text.slice(pos + tickLen, closeIdx);
        if (
          codeText.length >= 2 &&
          codeText.startsWith(" ") &&
          codeText.endsWith(" ") &&
          codeText.trim().length > 0
        ) {
          codeText = codeText.slice(1, -1);
        }
        flushPlain();
        const key = nextKey();
        nodes.push(
          <code
            className="border-rule bg-paper text-ink rounded-[4px] border px-1 py-px font-mono text-xs break-words"
            key={key}
            translate="no"
          >
            {codeText}
          </code>,
        );
        pos = closeIdx + tickLen;
        continue;
      }
      plainBuffer += text.slice(pos, pos + tickLen);
      pos += tickLen;
      continue;
    }

    // Links `[label](url)`
    if (!insideLink && ch === "[") {
      const parsedLink = parseLink(text, pos);
      if (parsedLink) {
        flushPlain();
        const key = nextKey();
        const linkKind = classifySafeLinkUrl(parsedLink.url);
        if (linkKind === "external") {
          nodes.push(
            <a
              className="text-accent decoration-accent/50 hover:decoration-accent underline underline-offset-[3px] transition-[text-decoration-color,color] duration-[var(--t-press)] ease-[var(--ease-out)] motion-reduce:transition-none"
              href={parsedLink.url}
              key={key}
              rel="noopener noreferrer"
              target="_blank"
            >
              {renderInline(parsedLink.label, `${key}-a`, depth + 1, true)}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>,
          );
        } else if (linkKind === "mailto") {
          nodes.push(
            <a
              className="text-accent decoration-accent/50 hover:decoration-accent underline underline-offset-[3px] transition-[text-decoration-color,color] duration-[var(--t-press)] ease-[var(--ease-out)] motion-reduce:transition-none"
              href={parsedLink.url}
              key={key}
            >
              {renderInline(parsedLink.label, `${key}-mail`, depth + 1, true)}
            </a>,
          );
        } else {
          nodes.push(...renderInline(parsedLink.label, `${key}-unsafe`, depth + 1, insideLink));
        }
        pos = parsedLink.end;
        continue;
      }
    }

    // Autolinks `<https://...>`, `<http://...>`, or `<mailto:...>`
    if (!insideLink && ch === "<") {
      const autoMatch = AUTOLINK_RE.exec(text.slice(pos));
      if (autoMatch?.[1]) {
        const url = autoMatch[1];
        const linkKind = classifySafeLinkUrl(url);
        if (linkKind !== null) {
          flushPlain();
          const key = nextKey();
          nodes.push(
            <a
              className="text-accent decoration-accent/50 hover:decoration-accent break-all underline underline-offset-[3px] transition-[text-decoration-color,color] duration-[var(--t-press)] ease-[var(--ease-out)] motion-reduce:transition-none"
              href={url}
              key={key}
              {...(linkKind === "external" ? { rel: "noopener noreferrer", target: "_blank" } : {})}
            >
              {linkKind === "mailto" ? url.slice("mailto:".length) : url}
              {linkKind === "external" ? (
                <span className="sr-only"> (opens in a new tab)</span>
              ) : null}
            </a>,
          );
          pos += autoMatch[0].length;
          continue;
        }
      }
    }

    // Emphasis and strikethrough (`***`, `___`, `**`, `__`, `~~`, `*`, `_`)
    if (ch === "*" || ch === "_" || ch === "~") {
      const intrawordGuard = ch === "_";
      const prevChar = text[pos - 1];
      const allowedOpenBoundary = !intrawordGuard || !isWordChar(prevChar);

      if (allowedOpenBoundary) {
        // Bold + italic (`***` or `___`)
        if (
          (ch === "*" || ch === "_") &&
          text.startsWith(`${ch}${ch}${ch}`, pos) &&
          text[pos + 3] !== undefined &&
          !/\s/.test(text[pos + 3] ?? "")
        ) {
          const delimiter = `${ch}${ch}${ch}`;
          const closeIdx = findClosingDelimiter(text, pos + 3, delimiter, intrawordGuard);
          if (closeIdx !== -1) {
            flushPlain();
            const key = nextKey();
            const inner = text.slice(pos + 3, closeIdx);
            nodes.push(
              <strong className="text-ink font-semibold" key={key}>
                <em>{renderInline(inner, `${key}-bi`, depth + 1, insideLink)}</em>
              </strong>,
            );
            pos = closeIdx + 3;
            continue;
          }
        }

        // Bold (`**` or `__`) or strikethrough (`~~`)
        if (
          text.startsWith(`${ch}${ch}`, pos) &&
          text[pos + 2] !== undefined &&
          !/\s/.test(text[pos + 2] ?? "")
        ) {
          const delimiter = `${ch}${ch}`;
          const closeIdx = findClosingDelimiter(text, pos + 2, delimiter, intrawordGuard);
          if (closeIdx !== -1) {
            flushPlain();
            const key = nextKey();
            const inner = text.slice(pos + 2, closeIdx);
            if (ch === "~") {
              nodes.push(
                <del className="text-graphite" key={key}>
                  {renderInline(inner, `${key}-s`, depth + 1, insideLink)}
                </del>,
              );
            } else {
              nodes.push(
                <strong className="text-ink font-semibold" key={key}>
                  {renderInline(inner, `${key}-b`, depth + 1, insideLink)}
                </strong>,
              );
            }
            pos = closeIdx + 2;
            continue;
          }
        }

        // Italic (`*` or `_`)
        if (
          (ch === "*" || ch === "_") &&
          text[pos + 1] !== undefined &&
          text[pos + 1] !== ch &&
          !/\s/.test(text[pos + 1] ?? "")
        ) {
          const closeIdx = findClosingDelimiter(text, pos + 1, ch, intrawordGuard);
          if (closeIdx !== -1) {
            flushPlain();
            const key = nextKey();
            const inner = text.slice(pos + 1, closeIdx);
            nodes.push(<em key={key}>{renderInline(inner, `${key}-i`, depth + 1, insideLink)}</em>);
            pos = closeIdx + 1;
            continue;
          }
        }
      }
    }

    plainBuffer += ch;
    pos += 1;
  }

  flushPlain();
  return nodes;
}

interface ListItem {
  key: string;
  lines: string[];
  checked?: boolean;
  children: Block[];
}

type TableAlign = "left" | "center" | "right" | undefined;

type Block =
  | { key: string; type: "heading"; level: number; text: string }
  | { key: string; type: "code"; code: string; language?: string }
  | { key: string; type: "blockquote"; blocks: Block[] }
  | { key: string; type: "ul"; items: ListItem[] }
  | { key: string; type: "ol"; start: number; items: ListItem[] }
  | { key: string; type: "table"; headers: string[]; alignments: TableAlign[]; rows: string[][] }
  | { key: string; type: "hr" }
  | { key: string; type: "paragraph"; lines: string[] };

function splitTableRow(rawLine: string): string[] | null {
  if (!rawLine.includes("|")) {
    return null;
  }

  let trimmed = rawLine.trim();
  if (trimmed.startsWith("|")) {
    trimmed = trimmed.slice(1);
  }
  if (trimmed.endsWith("|") && !trimmed.endsWith("\\|")) {
    trimmed = trimmed.slice(0, -1);
  }

  const cells: string[] = [];
  let current = "";
  let pos = 0;

  while (pos < trimmed.length) {
    const ch = trimmed[pos];
    if (ch === "\\" && pos + 1 < trimmed.length) {
      if (trimmed[pos + 1] === "|") {
        current += "|";
      } else {
        current += trimmed.slice(pos, pos + 2);
      }
      pos += 2;
      continue;
    }

    if (ch === "`") {
      let tickLen = 0;
      while (pos + tickLen < trimmed.length && trimmed[pos + tickLen] === "`") {
        tickLen += 1;
      }
      const closeIdx = findClosingBackticks(trimmed, pos + tickLen, tickLen);
      if (closeIdx !== -1) {
        current += trimmed.slice(pos, closeIdx + tickLen);
        pos = closeIdx + tickLen;
        continue;
      }
      current += trimmed.slice(pos, pos + tickLen);
      pos += tickLen;
      continue;
    }

    if (ch === "|") {
      cells.push(current.trim());
      current = "";
      pos += 1;
      continue;
    }

    current += ch;
    pos += 1;
  }

  cells.push(current.trim());
  return cells;
}

function parseTableDelimiterRow(rawLine: string): TableAlign[] | null {
  const cells = splitTableRow(rawLine);
  if (!cells || cells.length === 0) {
    return null;
  }

  const alignments: TableAlign[] = [];
  for (const cell of cells) {
    if (!/^:?-{1,}:?$/.test(cell)) {
      return null;
    }
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    if (left && right) {
      alignments.push("center");
    } else if (right) {
      alignments.push("right");
    } else if (left) {
      alignments.push("left");
    } else {
      alignments.push(undefined);
    }
  }
  return alignments;
}

function measureIndent(whitespace: string): number {
  let width = 0;
  for (const ch of whitespace) {
    width += ch === "\t" ? 4 - (width % 4) : 1;
  }
  return width;
}

function getLineIndent(line: string): number {
  const match = /^([ \t]*)/.exec(line);
  return measureIndent(match?.[1] ?? "");
}

function matchListItem(line: string): {
  type: "ul" | "ol";
  indent: number;
  start: number;
  content: string;
} | null {
  if (HR_RE.test(line)) {
    return null;
  }
  const ulMatch = UL_ITEM_RE.exec(line);
  if (ulMatch) {
    return {
      type: "ul",
      indent: measureIndent(ulMatch[1] ?? ""),
      start: 1,
      content: ulMatch[3] ?? "",
    };
  }
  const olMatch = OL_ITEM_RE.exec(line);
  if (olMatch) {
    return {
      type: "ol",
      indent: measureIndent(olMatch[1] ?? ""),
      start: Number.parseInt(olMatch[2] ?? "1", 10) || 1,
      content: olMatch[3] ?? "",
    };
  }
  return null;
}

function isBlockStartLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed === "") {
    return true;
  }
  const fenceMatch = FENCE_OPEN_RE.exec(line);
  if (fenceMatch && !(fenceMatch[1]?.startsWith("`") && fenceMatch[2]?.includes("`"))) {
    return true;
  }
  return (
    HEADING_RE.test(line) ||
    HR_RE.test(line) ||
    BLOCKQUOTE_RE.test(line) ||
    matchListItem(line) !== null
  );
}

function parseList(
  lines: string[],
  startIndex: number,
  baseIndent: number,
  listType: "ul" | "ol",
  keyPrefix: string,
  depth: number,
): { block: Extract<Block, { type: "ul" | "ol" }>; nextIndex: number } {
  const items: ListItem[] = [];
  let startNumber = 1;
  let i = startIndex;

  while (i < lines.length) {
    const rawLine = lines[i] ?? "";
    const trimmed = rawLine.trim();

    if (trimmed === "") {
      let peek = i + 1;
      while (peek < lines.length && (lines[peek] ?? "").trim() === "") {
        peek += 1;
      }
      if (peek >= lines.length) {
        break;
      }
      const nextItem = matchListItem(lines[peek] ?? "");
      if (
        nextItem &&
        ((nextItem.indent === baseIndent && nextItem.type === listType) ||
          nextItem.indent > baseIndent)
      ) {
        i = peek;
        continue;
      }
      break;
    }

    if (HR_RE.test(rawLine) && getLineIndent(rawLine) <= baseIndent) {
      break;
    }

    const itemMatch = matchListItem(rawLine);
    if (itemMatch) {
      if (itemMatch.indent < baseIndent) {
        break;
      }

      if (itemMatch.indent === baseIndent) {
        if (itemMatch.type !== listType) {
          break;
        }
        if (items.length === 0 && listType === "ol") {
          startNumber = itemMatch.start;
        }

        let itemText = itemMatch.content;
        let checked: boolean | undefined;
        if (listType === "ul") {
          const taskMatch = TASK_ITEM_RE.exec(itemText);
          if (taskMatch) {
            checked = taskMatch[1]?.toLowerCase() === "x";
            itemText = taskMatch[2] ?? "";
          }
        }

        items.push({
          key: `${keyPrefix}-li-${i}`,
          lines: [itemText],
          checked,
          children: [],
        });
        i += 1;
        continue;
      }

      // Nested list item (`itemMatch.indent > baseIndent`)
      const parentItem = items[items.length - 1];
      if (!parentItem || depth >= MAX_BLOCK_DEPTH) {
        items.push({
          key: `${keyPrefix}-li-${i}`,
          lines: [itemMatch.content],
          children: [],
        });
        i += 1;
        continue;
      }

      const nested = parseList(
        lines,
        i,
        itemMatch.indent,
        itemMatch.type,
        `${parentItem.key}-sub-${i}`,
        depth + 1,
      );
      parentItem.children.push(nested.block);
      i = nested.nextIndex;
      continue;
    }

    // Indented continuation line belonging to the current list item
    const parentItem = items[items.length - 1];
    if (parentItem && getLineIndent(rawLine) > baseIndent && !isBlockStartLine(rawLine)) {
      parentItem.lines.push(trimmed);
      i += 1;
      continue;
    }

    break;
  }

  const block: Extract<Block, { type: "ul" | "ol" }> =
    listType === "ol"
      ? { key: keyPrefix, type: "ol", start: startNumber, items }
      : { key: keyPrefix, type: "ul", items };

  return { block, nextIndex: i };
}

function parseBlocks(markdown: string, keyPrefix = "md", depth = 0): Block[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const startLine = i;
    const rawLine = lines[i] ?? "";
    const trimmed = rawLine.trim();

    if (trimmed === "") {
      i += 1;
      continue;
    }

    // Fenced code blocks (``` or ~~~)
    const fenceMatch = FENCE_OPEN_RE.exec(rawLine);
    if (fenceMatch) {
      const fence = fenceMatch[1] ?? "```";
      const fenceChar = fence[0] ?? "`";
      const info = (fenceMatch[2] ?? "").trim();

      if (!(fenceChar === "`" && info.includes("`"))) {
        const rawLang = info.split(/\s+/)[0] ?? "";
        const language = CODE_LANG_RE.test(rawLang) ? rawLang : undefined;
        const closeRe = new RegExp(`^ {0,3}${fenceChar}{${fence.length},}\\s*$`);
        const codeLines: string[] = [];
        i += 1;
        while (i < lines.length && !closeRe.test(lines[i] ?? "")) {
          codeLines.push(lines[i] ?? "");
          i += 1;
        }
        if (i < lines.length) {
          i += 1;
        }
        blocks.push({
          key: `${keyPrefix}-${startLine}`,
          type: "code",
          code: codeLines.join("\n"),
          language,
        });
        continue;
      }
    }

    // ATX headings (# through ######)
    const headingMatch = HEADING_RE.exec(rawLine);
    if (headingMatch) {
      blocks.push({
        key: `${keyPrefix}-${startLine}`,
        type: "heading",
        level: headingMatch[1]?.length ?? 2,
        text: headingMatch[2]?.trim() ?? "",
      });
      i += 1;
      continue;
    }

    // Horizontal rules (---, ***, ___)
    if (HR_RE.test(rawLine)) {
      blocks.push({ key: `${keyPrefix}-${startLine}`, type: "hr" });
      i += 1;
      continue;
    }

    // Blockquotes (> ...)
    if (BLOCKQUOTE_RE.test(rawLine)) {
      const quoteLines: string[] = [];
      while (i < lines.length && BLOCKQUOTE_RE.test(lines[i] ?? "")) {
        quoteLines.push((lines[i] ?? "").replace(/^ {0,3}> ?/, ""));
        i += 1;
      }
      const innerBlocks =
        depth < MAX_BLOCK_DEPTH
          ? parseBlocks(quoteLines.join("\n"), `${keyPrefix}-${startLine}-q`, depth + 1)
          : [
              {
                key: `${keyPrefix}-${startLine}-qp`,
                type: "paragraph" as const,
                lines: quoteLines,
              },
            ];
      blocks.push({
        key: `${keyPrefix}-${startLine}`,
        type: "blockquote",
        blocks: innerBlocks,
      });
      continue;
    }

    // Unordered or ordered lists (including nested lists)
    const listMatch = matchListItem(rawLine);
    if (listMatch) {
      const parsed = parseList(
        lines,
        i,
        listMatch.indent,
        listMatch.type,
        `${keyPrefix}-${startLine}`,
        depth,
      );
      blocks.push(parsed.block);
      i = parsed.nextIndex;
      continue;
    }

    // GFM pipe tables (header row + delimiter row + optional body rows)
    const headerCells = splitTableRow(rawLine);
    const nextLine = i + 1 < lines.length ? (lines[i + 1] ?? "") : "";
    const alignments = headerCells ? parseTableDelimiterRow(nextLine) : null;
    if (headerCells && alignments && headerCells.length === alignments.length) {
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length) {
        const rowLine = lines[i] ?? "";
        if (isBlockStartLine(rowLine)) {
          break;
        }
        const rowCells = splitTableRow(rowLine);
        if (!rowCells) {
          break;
        }
        const normalizedRow = Array.from({ length: headerCells.length }, (_, col) =>
          col < rowCells.length ? (rowCells[col] ?? "") : "",
        );
        rows.push(normalizedRow);
        i += 1;
      }
      blocks.push({
        key: `${keyPrefix}-${startLine}`,
        type: "table",
        headers: headerCells,
        alignments,
        rows,
      });
      continue;
    }

    // Paragraphs
    const paragraphLines: string[] = [];
    while (i < lines.length) {
      const candidate = lines[i] ?? "";
      if (isBlockStartLine(candidate)) {
        break;
      }
      if (i + 1 < lines.length) {
        const nextRow = lines[i + 1] ?? "";
        const maybeHeader = splitTableRow(candidate);
        const maybeDelim = maybeHeader ? parseTableDelimiterRow(nextRow) : null;
        if (maybeHeader && maybeDelim && maybeHeader.length === maybeDelim.length) {
          break;
        }
      }
      paragraphLines.push(candidate.replace(/^ {1,3}/, ""));
      i += 1;
    }
    if (paragraphLines.length > 0) {
      blocks.push({
        key: `${keyPrefix}-${startLine}`,
        type: "paragraph",
        lines: paragraphLines,
      });
    }
  }

  return blocks;
}

function renderLinesWithBreaks(lines: string[], keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let lineOffset = 0;
  for (const rawLine of lines) {
    const cleanLine = rawLine.replace(/(?: {2,}|\\)$/, "");
    nodes.push(...renderInline(cleanLine, `${keyPrefix}-l${lineOffset}`));
    if (lineOffset < lines.length - 1) {
      nodes.push(<br key={`${keyPrefix}-br-${lineOffset}`} />);
    }
    lineOffset += 1;
  }
  return nodes;
}

function renderListItems(items: ListItem[], listDepth: number): React.ReactNode {
  return items.map((item) => {
    const isTask = item.checked !== undefined;
    return (
      <li
        className={cn("leading-[18px]", isTask && "-ml-4 flex list-none items-start gap-2")}
        key={item.key}
      >
        {isTask ? (
          <>
            <span
              aria-hidden="true"
              className={cn(
                "mt-[2px] grid size-3.5 shrink-0 place-items-center rounded-[4px] border",
                item.checked
                  ? "border-accent bg-accent text-on-accent"
                  : "border-rule-strong bg-paper",
              )}
            >
              {item.checked ? (
                <svg
                  aria-hidden="true"
                  className="size-2.5"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  viewBox="0 0 16 16"
                >
                  <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
                </svg>
              ) : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="sr-only">{item.checked ? "Completed: " : "Incomplete: "}</span>
              <span className={cn(item.checked && "text-graphite line-through")}>
                {renderLinesWithBreaks(item.lines, item.key)}
              </span>
              {item.children.length > 0 ? (
                <div className="mt-1 space-y-1">
                  {item.children.map((child) => renderBlock(child, listDepth + 1))}
                </div>
              ) : null}
            </span>
          </>
        ) : (
          <>
            {renderLinesWithBreaks(item.lines, item.key)}
            {item.children.length > 0 ? (
              <div className="mt-1 space-y-1">
                {item.children.map((child) => renderBlock(child, listDepth + 1))}
              </div>
            ) : null}
          </>
        )}
      </li>
    );
  });
}

function renderBlock(block: Block, listDepth = 0): React.ReactNode {
  const { key } = block;
  switch (block.type) {
    case "heading": {
      // Keep page h1 and pane h2 hierarchy intact by rendering markdown headings as h3–h6.
      if (block.level === 1) {
        return (
          <h3
            className="border-rule text-ink border-b pt-2 pb-1 text-sm font-semibold tracking-[-0.01em] text-balance first:pt-0"
            key={key}
          >
            {renderInline(block.text, key)}
          </h3>
        );
      }
      if (block.level === 2) {
        return (
          <h3
            className="text-ink pt-1.5 text-sm font-semibold tracking-[-0.01em] text-balance first:pt-0"
            key={key}
          >
            {renderInline(block.text, key)}
          </h3>
        );
      }
      if (block.level === 3) {
        return (
          <h4
            className="text-ink pt-1 text-xs font-semibold tracking-[-0.01em] text-balance first:pt-0"
            key={key}
          >
            {renderInline(block.text, key)}
          </h4>
        );
      }
      if (block.level === 4) {
        return (
          <h5 className="text-ink pt-1 text-xs font-medium text-balance first:pt-0" key={key}>
            {renderInline(block.text, key)}
          </h5>
        );
      }
      return (
        <h6 className="text-graphite pt-1 text-xs font-semibold text-balance first:pt-0" key={key}>
          {renderInline(block.text, key)}
        </h6>
      );
    }
    case "code":
      return (
        <div className="border-rule bg-paper overflow-hidden rounded-md border" key={key}>
          {block.language ? (
            <div
              className="border-rule bg-paper-2 text-pencil border-b px-2.5 py-1 font-mono text-xs"
              translate="no"
            >
              {block.language}
            </div>
          ) : null}
          <pre className="text-ink overflow-x-auto p-2.5 font-mono text-xs leading-[18px]">
            <code
              className={block.language ? `language-${block.language}` : undefined}
              translate="no"
            >
              {block.code}
            </code>
          </pre>
        </div>
      );
    case "blockquote":
      return (
        <blockquote
          className="border-rule-strong text-graphite space-y-1.5 border-l-2 pl-3 text-xs leading-[18px]"
          key={key}
        >
          {block.blocks.map((child) => renderBlock(child, listDepth))}
        </blockquote>
      );
    case "ul": {
      const listStyle =
        listDepth === 0 ? "list-disc" : listDepth === 1 ? "list-[circle]" : "list-[square]";
      return (
        <ul
          className={cn(
            listStyle,
            "marker:text-pencil pl-4",
            listDepth === 0 ? "space-y-1" : "space-y-0.5",
          )}
          key={key}
        >
          {renderListItems(block.items, listDepth)}
        </ul>
      );
    }
    case "ol":
      return (
        <ol
          className={cn(
            "marker:text-pencil list-decimal pl-4 marker:font-mono marker:text-xs",
            listDepth === 0 ? "space-y-1" : "space-y-0.5",
          )}
          key={key}
          start={block.start !== 1 ? block.start : undefined}
        >
          {renderListItems(block.items, listDepth)}
        </ol>
      );
    case "table": {
      const alignClass = (align: TableAlign) =>
        align === "center" ? "text-center" : align === "right" ? "text-right" : "text-left";
      const headerCounts = new Map<string, number>();
      const keyedHeaders = block.headers.map((text, colPos) => {
        const count = (headerCounts.get(text) ?? 0) + 1;
        headerCounts.set(text, count);
        return {
          id: `${key}-th-${text}-${count}`,
          text,
          align: block.alignments[colPos],
        };
      });
      const rowCounts = new Map<string, number>();
      const keyedRows = block.rows.map((cells) => {
        const rowSignature = cells.join("|");
        const rowCount = (rowCounts.get(rowSignature) ?? 0) + 1;
        rowCounts.set(rowSignature, rowCount);
        const rowId = `${key}-tr-${rowSignature}-${rowCount}`;
        const cellCounts = new Map<string, number>();
        return {
          id: rowId,
          cells: cells.map((text, colPos) => {
            const count = (cellCounts.get(text) ?? 0) + 1;
            cellCounts.set(text, count);
            return {
              id: `${rowId}-td-${text}-${count}`,
              text,
              align: block.alignments[colPos],
            };
          }),
        };
      });
      return (
        <div className="border-rule bg-paper overflow-x-auto rounded-md border" key={key}>
          <table className="w-full border-collapse text-xs">
            <thead className="border-rule bg-paper-2 border-b">
              <tr>
                {keyedHeaders.map((hdr) => (
                  <th
                    className={cn(
                      "text-ink px-2.5 py-1.5 text-xs font-semibold",
                      alignClass(hdr.align),
                    )}
                    key={hdr.id}
                    scope="col"
                  >
                    {renderInline(hdr.text, hdr.id)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-rule divide-y">
              {keyedRows.map((row) => (
                <tr key={row.id}>
                  {row.cells.map((cell) => (
                    <td
                      className={cn(
                        "text-ink px-2.5 py-1.5 align-top leading-[18px]",
                        alignClass(cell.align),
                      )}
                      key={cell.id}
                    >
                      {renderInline(cell.text, cell.id)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    case "hr":
      return <hr className="border-rule my-2.5 border-t" key={key} />;
    case "paragraph":
      return <p key={key}>{renderLinesWithBreaks(block.lines, key)}</p>;
  }
}

export interface MarkdownContentProps {
  content: string;
  className?: string;
}

export function MarkdownContent({ content, className }: MarkdownContentProps) {
  const blocks = React.useMemo(() => parseBlocks(content), [content]);

  return (
    <div
      className={cn("text-ink space-y-2 text-xs leading-[18px] text-pretty break-words", className)}
    >
      {blocks.map((block) => renderBlock(block))}
    </div>
  );
}
