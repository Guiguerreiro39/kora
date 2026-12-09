export interface ParsedStudyGuide {
  bodyBeforeSelfCheck: string;
  selfCheckHeading: string | null;
  selfCheckItems: string[];
  trailingMarkdown: string;
}

const CLOSING_FORMATIVE_CUE_PATTERN =
  /^\s*(?:Ready to test yourself\?\s*Take the Quiz\.|Finished the deliverable\?\s*Mark this Step complete\.)\s*$/i;

function stripTrailingFormativeCue(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  while (lines.length > 0 && lines[lines.length - 1]?.trim() === "") {
    lines.pop();
  }
  if (lines.length > 0 && CLOSING_FORMATIVE_CUE_PATTERN.test(lines[lines.length - 1] ?? "")) {
    lines.pop();
    while (lines.length > 0 && lines[lines.length - 1]?.trim() === "") {
      lines.pop();
    }
  }
  return lines.join("\n").trim();
}

export function splitStudyGuideForRendering(markdown: string): ParsedStudyGuide {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  let inFence = false;
  let selfCheckHeadingIndex = -1;
  let nextHeadingAfterSelfCheck = -1;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) {
      continue;
    }

    const h2 = line.match(/^##\s+(.+?)\s*$/);
    if (!h2?.[1]) {
      continue;
    }

    if (selfCheckHeadingIndex === -1 && /^quick\s+self-check$/i.test(h2[1].trim())) {
      selfCheckHeadingIndex = i;
    } else if (selfCheckHeadingIndex !== -1) {
      nextHeadingAfterSelfCheck = i;
      break;
    }
  }

  if (selfCheckHeadingIndex === -1) {
    return {
      bodyBeforeSelfCheck: stripTrailingFormativeCue(markdown),
      selfCheckHeading: null,
      selfCheckItems: [],
      trailingMarkdown: "",
    };
  }

  const bodyBeforeSelfCheck = lines.slice(0, selfCheckHeadingIndex).join("\n").trim();
  const selfCheckSlice = lines.slice(
    selfCheckHeadingIndex + 1,
    nextHeadingAfterSelfCheck === -1 ? lines.length : nextHeadingAfterSelfCheck,
  );
  const afterSlice = nextHeadingAfterSelfCheck === -1 ? [] : lines.slice(nextHeadingAfterSelfCheck);

  const selfCheckItems: string[] = [];
  const extraAfterItems: string[] = [...afterSlice];
  let currentItem: string | null = null;

  for (const rawLine of selfCheckSlice) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      if (currentItem !== null) {
        selfCheckItems.push(currentItem.trim());
        currentItem = null;
      }
      continue;
    }

    if (CLOSING_FORMATIVE_CUE_PATTERN.test(trimmed)) {
      if (currentItem !== null) {
        selfCheckItems.push(currentItem.trim());
        currentItem = null;
      }
      continue;
    }

    const listMatch = trimmed.match(/^(?:\d+[.)]|[-*])\s+(.+)$/);
    if (listMatch?.[1]) {
      if (currentItem !== null) {
        selfCheckItems.push(currentItem.trim());
      }
      currentItem = listMatch[1].trim();
      continue;
    }

    if (currentItem !== null) {
      currentItem = `${currentItem} ${trimmed}`;
    } else {
      extraAfterItems.push(rawLine);
    }
  }

  if (currentItem !== null) {
    selfCheckItems.push(currentItem.trim());
  }

  return {
    bodyBeforeSelfCheck,
    selfCheckHeading: "Quick Self-Check",
    selfCheckItems,
    trailingMarkdown: stripTrailingFormativeCue(extraAfterItems.join("\n")),
  };
}
