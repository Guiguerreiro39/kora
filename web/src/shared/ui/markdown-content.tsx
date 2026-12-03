import * as React from "react";
import { cn } from "@/shared/lib/utils";

function isSafeLinkUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

const INLINE_TOKEN_SOURCE =
  "(`[^`\\n]+`)|(\\*\\*[^*\\n]+?\\*\\*)|(__[^_\\n]+?__)|(\\*[^*\\n]+?\\*)|(_[^_\\n]+?_)|(~~[^~\\n]+?~~)|(\\[([^\\]\\n]+)\\]\\(([^)\\n]+)\\))";

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let tokenIndex = 0;

  const regex = new RegExp(INLINE_TOKEN_SOURCE, "g");
  let match = regex.exec(text);
  while (match !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const key = `${keyPrefix}-${tokenIndex}`;
    tokenIndex += 1;

    const [full, code, boldStar, boldUnder, italicStar, italicUnder, strike, linkFull, label, url] =
      match;

    if (code) {
      nodes.push(
        <code
          className="border-rule bg-paper-2 text-ink rounded-[4px] border px-1 py-0.5 font-mono text-xs"
          key={key}
        >
          {code.slice(1, -1)}
        </code>,
      );
    } else if (boldStar || boldUnder) {
      const inner = (boldStar ?? boldUnder).slice(2, -2);
      nodes.push(
        <strong className="text-ink font-semibold" key={key}>
          {renderInline(inner, `${key}-b`)}
        </strong>,
      );
    } else if (italicStar || italicUnder) {
      const inner = (italicStar ?? italicUnder).slice(1, -1);
      nodes.push(<em key={key}>{renderInline(inner, `${key}-i`)}</em>);
    } else if (strike) {
      const inner = strike.slice(2, -2);
      nodes.push(<del key={key}>{renderInline(inner, `${key}-s`)}</del>);
    } else if (linkFull && label && url) {
      const trimmedUrl = url.trim();
      if (isSafeLinkUrl(trimmedUrl)) {
        nodes.push(
          <a
            className="text-accent decoration-accent/50 hover:decoration-accent underline underline-offset-[3px]"
            href={trimmedUrl}
            key={key}
            rel="noopener noreferrer"
            target="_blank"
          >
            {label}
          </a>,
        );
      } else {
        nodes.push(label);
      }
    } else {
      nodes.push(full);
    }

    lastIndex = match.index + full.length;
    match = regex.exec(text);
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

interface ListItem {
  key: string;
  text: string;
}

type Block =
  | { key: string; type: "heading"; level: number; text: string }
  | { key: string; type: "code"; code: string }
  | { key: string; type: "blockquote"; lines: string[] }
  | { key: string; type: "ul"; items: ListItem[] }
  | { key: string; type: "ol"; items: ListItem[] }
  | { key: string; type: "hr" }
  | { key: string; type: "paragraph"; lines: string[] };

const HEADING_RE = /^(#{1,4})\s+(.+)$/;
const UL_RE = /^[-*+]\s+(.+)$/;
const OL_RE = /^\d+\.\s+(.+)$/;
const HR_RE = /^(?:[-*_]\s*){3,}$/;

function parseBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const startLine = i;
    const line = lines[i] ?? "";
    const trimmed = line.trim();

    if (trimmed === "") {
      i += 1;
      continue;
    }

    if (trimmed.startsWith("```")) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? "").trim().startsWith("```")) {
        codeLines.push(lines[i] ?? "");
        i += 1;
      }
      if (i < lines.length) {
        i += 1;
      }
      blocks.push({ key: `md-${startLine}`, type: "code", code: codeLines.join("\n") });
      continue;
    }

    const headingMatch = HEADING_RE.exec(trimmed);
    if (headingMatch) {
      blocks.push({
        key: `md-${startLine}`,
        type: "heading",
        level: headingMatch[1]?.length ?? 2,
        text: headingMatch[2]?.trim() ?? "",
      });
      i += 1;
      continue;
    }

    if (HR_RE.test(trimmed)) {
      blocks.push({ key: `md-${startLine}`, type: "hr" });
      i += 1;
      continue;
    }

    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && (lines[i] ?? "").trim().startsWith(">")) {
        quoteLines.push((lines[i] ?? "").trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({ key: `md-${startLine}`, type: "blockquote", lines: quoteLines });
      continue;
    }

    if (UL_RE.test(trimmed)) {
      const items: ListItem[] = [];
      while (i < lines.length) {
        const match = UL_RE.exec((lines[i] ?? "").trim());
        if (!match) break;
        items.push({ key: `md-${startLine}-li-${i}`, text: match[1] ?? "" });
        i += 1;
      }
      blocks.push({ key: `md-${startLine}`, type: "ul", items });
      continue;
    }

    if (OL_RE.test(trimmed)) {
      const items: ListItem[] = [];
      while (i < lines.length) {
        const match = OL_RE.exec((lines[i] ?? "").trim());
        if (!match) break;
        items.push({ key: `md-${startLine}-li-${i}`, text: match[1] ?? "" });
        i += 1;
      }
      blocks.push({ key: `md-${startLine}`, type: "ol", items });
      continue;
    }

    const paragraphLines: string[] = [];
    while (i < lines.length) {
      const candidate = (lines[i] ?? "").trim();
      if (
        candidate === "" ||
        candidate.startsWith("```") ||
        candidate.startsWith(">") ||
        HEADING_RE.test(candidate) ||
        UL_RE.test(candidate) ||
        OL_RE.test(candidate) ||
        HR_RE.test(candidate)
      ) {
        break;
      }
      paragraphLines.push(candidate);
      i += 1;
    }
    if (paragraphLines.length > 0) {
      blocks.push({ key: `md-${startLine}`, type: "paragraph", lines: paragraphLines });
    }
  }

  return blocks;
}

function renderBlock(block: Block): React.ReactNode {
  const { key } = block;
  switch (block.type) {
    case "heading": {
      // Offset markdown headings by +1 so page h1/section h2 hierarchy remains valid.
      if (block.level <= 2) {
        return (
          <h3
            className="text-ink pt-2 text-base font-semibold tracking-[-0.01em] first:pt-0"
            key={key}
          >
            {renderInline(block.text, key)}
          </h3>
        );
      }
      return (
        <h4 className="text-ink pt-1 text-sm font-semibold tracking-[-0.01em] first:pt-0" key={key}>
          {renderInline(block.text, key)}
        </h4>
      );
    }
    case "code":
      return (
        <pre
          className="border-rule bg-paper-2 text-ink overflow-x-auto rounded-md border p-3 font-mono text-xs leading-5"
          key={key}
        >
          <code>{block.code}</code>
        </pre>
      );
    case "blockquote":
      return (
        <blockquote className="border-rule-strong text-graphite border-l-2 pl-3 text-sm" key={key}>
          {renderInline(block.lines.join(" "), key)}
        </blockquote>
      );
    case "ul":
      return (
        <ul className="list-disc space-y-1.5 pl-5" key={key}>
          {block.items.map((item) => (
            <li key={item.key}>{renderInline(item.text, item.key)}</li>
          ))}
        </ul>
      );
    case "ol":
      return (
        <ol className="list-decimal space-y-1.5 pl-5" key={key}>
          {block.items.map((item) => (
            <li key={item.key}>{renderInline(item.text, item.key)}</li>
          ))}
        </ol>
      );
    case "hr":
      return <hr className="border-rule my-4 border-t" key={key} />;
    case "paragraph":
      return <p key={key}>{renderInline(block.lines.join(" "), key)}</p>;
  }
}

export interface MarkdownContentProps {
  content: string;
  className?: string;
}

export function MarkdownContent({ content, className }: MarkdownContentProps) {
  const blocks = React.useMemo(() => parseBlocks(content), [content]);

  return (
    <div className={cn("text-ink space-y-3 text-base leading-[22px] text-pretty", className)}>
      {blocks.map((block) => renderBlock(block))}
    </div>
  );
}
