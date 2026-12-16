const INLINE_CODE_PLACEHOLDER_PREFIX = "\uE000CODE";
const INLINE_CODE_PLACEHOLDER_SUFFIX = "\uE001";
const INLINE_CODE_PLACEHOLDER_RE = /\uE000CODE(\d+)\uE001/g;

/**
 * Strips Markdown formatting into a single-line plain-text excerpt for Study Brief previews
 * while preserving inline code contents, intraword snake_case underscores, and __dunder__ identifiers.
 */
export function summarizeStudyBrief(markdown: string): string {
  const inlineCodeSpans: string[] = [];

  const withProtectedCode = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, (_match, code: string) => {
      const index = inlineCodeSpans.push(code) - 1;
      return `${INLINE_CODE_PLACEHOLDER_PREFIX}${index}${INLINE_CODE_PLACEHOLDER_SUFFIX}`;
    });

  const stripped = withProtectedCode
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, "$1")
    .replace(/(^|[^\w])__(?=\S)((?:(?!__).)*?[^\w](?:(?!__).)*?)(?<=\S)__(?=$|[^\w])/g, "$1$2")
    .replace(/(?<!\*)\*(?!\*)(?=\S)(.+?)(?<=\S)(?<!\*)\*(?!\*)/g, "$1")
    .replace(/(^|[^\w])_(?!_)(?=\S)(.+?)(?<=\S)(?<!_)_(?=$|[^\w])/g, "$1$2");

  return stripped
    .replace(INLINE_CODE_PLACEHOLDER_RE, (_match, index: string) => {
      return inlineCodeSpans[Number(index)] ?? "";
    })
    .replace(/\s+/g, " ")
    .trim();
}
