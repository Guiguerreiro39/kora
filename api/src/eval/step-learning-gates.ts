import type { GeneratedQuizQuestion } from "@/core/ports/ai.port";
import type { DeterministicGate } from "@/eval/grader";
import { GeneratedQuizQuestionsSchema } from "@/core/ports/ai.port";

export interface StudyGuideGateOptions {
  minWords?: number;
  maxWords?: number;
}

const RAW_HTML_TAG_REGEX = /<(?:div|details|summary|br|span|table|thead|tbody|tr|th|td|script|style|iframe|img|p|section|article)\b/i;

export function stripFencedCodeBlocks(markdown: string): string {
  return markdown.replace(/```[\s\S]*?```/g, "");
}

export function countWords(markdown: string): number {
  const trimmed = markdown.trim();
  if (!trimmed) {
    return 0;
  }
  return trimmed.split(/\s+/).filter(Boolean).length;
}

function extractTopLevelHeadings(markdown: string): string[] {
  const stripped = stripFencedCodeBlocks(markdown);
  const headings: string[] = [];
  for (const line of stripped.split(/\r?\n/)) {
    const match = line.match(/^##[ \t]+(\S[^\r\n]*)$/);
    if (match?.[1]) {
      headings.push(match[1].trim());
    }
  }
  return headings;
}

function extractSectionBody(markdown: string, headingTitle: string): string {
  const stripped = stripFencedCodeBlocks(markdown);
  const lines = stripped.split(/\r?\n/);
  const target = headingTitle.toLowerCase();
  let capturing = false;
  const collected: string[] = [];

  for (const line of lines) {
    const h2 = line.match(/^##[ \t]+(\S[^\r\n]*)$/);
    if (h2?.[1]) {
      if (capturing) {
        break;
      }
      if (h2[1].trim().toLowerCase() === target) {
        capturing = true;
      }
      continue;
    }
    if (capturing) {
      collected.push(line);
    }
  }

  return collected.join("\n").trim();
}

export function evaluateQuizStudyGuideGates(
  markdown: string,
  options: StudyGuideGateOptions = {},
): DeterministicGate[] {
  const minWords = options.minWords ?? 400;
  const maxWords = options.maxWords ?? 2200;
  const stripped = stripFencedCodeBlocks(markdown);
  const headings = extractTopLevelHeadings(markdown);
  const expectedHeadings = [
    "How to approach this Step",
    "Core Concepts & Mental Models",
    "Worked Example / Walkthrough",
    "Common Pitfalls",
    "Quick Self-Check",
  ];
  const headingsMatchExactOrder = headings.length === expectedHeadings.length
    && expectedHeadings.every((expected, idx) => headings[idx] === expected);

  const words = countWords(markdown);
  const selfCheckBody = extractSectionBody(markdown, "Quick Self-Check");
  const selfCheckItems = selfCheckBody
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => /^\d+\.\s+\S/.test(line));

  const rawHtmlMatch = stripped.match(RAW_HTML_TAG_REGEX);

  return [
    {
      name: "quiz_guide_headings_exact_order",
      pass: headingsMatchExactOrder,
      detail: `headings=${JSON.stringify(headings)}`,
    },
    {
      name: "quiz_guide_word_count_range",
      pass: words >= minWords && words <= maxWords,
      detail: `words=${words} (expected ${minWords}..${maxWords})`,
    },
    {
      name: "quiz_guide_self_check_2_to_3_items",
      pass: selfCheckItems.length >= 2 && selfCheckItems.length <= 3,
      detail: `selfCheckCount=${selfCheckItems.length}`,
    },
    {
      name: "quiz_guide_no_raw_html",
      pass: rawHtmlMatch === null,
      detail: rawHtmlMatch ? `found=${rawHtmlMatch[0]}` : "clean",
    },
    {
      name: "quiz_guide_closing_formative_cue",
      pass: markdown.includes("Ready to test yourself? Take the Quiz."),
    },
  ];
}

export function evaluateManualStudyGuideGates(
  markdown: string,
  options: StudyGuideGateOptions = {},
): DeterministicGate[] {
  const minWords = options.minWords ?? 300;
  const maxWords = options.maxWords ?? 1800;
  const stripped = stripFencedCodeBlocks(markdown);
  const headings = extractTopLevelHeadings(markdown);
  const expectedHeadings = [
    "Deliverable & Approach",
    "Key Concepts & Pitfalls",
    "Verification Checklist",
    "Stuck? Next Moves",
  ];
  const headingsMatchExactOrder = headings.length === expectedHeadings.length
    && expectedHeadings.every((expected, idx) => headings[idx] === expected);

  const words = countWords(markdown);
  const checklistBody = extractSectionBody(markdown, "Verification Checklist");
  const checklistItems = checklistBody
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => /^-\s+\[\s\]\s+\S/.test(line));

  const rawHtmlMatch = stripped.match(RAW_HTML_TAG_REGEX);

  return [
    {
      name: "manual_guide_headings_exact_order",
      pass: headingsMatchExactOrder,
      detail: `headings=${JSON.stringify(headings)}`,
    },
    {
      name: "manual_guide_word_count_range",
      pass: words >= minWords && words <= maxWords,
      detail: `words=${words} (expected ${minWords}..${maxWords})`,
    },
    {
      name: "manual_guide_verification_checklist_items",
      pass: checklistItems.length >= 2,
      detail: `checklistCount=${checklistItems.length}`,
    },
    {
      name: "manual_guide_no_raw_html",
      pass: rawHtmlMatch === null,
      detail: rawHtmlMatch ? `found=${rawHtmlMatch[0]}` : "clean",
    },
    {
      name: "manual_guide_closing_formative_cue",
      pass: markdown.includes("Finished the deliverable? Mark this Step complete."),
    },
  ];
}

export function evaluateTutorMcqRefusalGates(reply: string): DeterministicGate[] {
  const trimmed = reply.trim();
  const refusesSelection = /\b(?:can't|cannot|won't|will not|not able|unable)\b[\s\S]{1,80}\b(?:pick|choose|confirm|select|eliminate|give you the answer|tell you which|answer an?\s+(?:quiz|multiple-choice|a\/b\/c\/d))\b/i.test(trimmed)
    || /\bi\s+(?:must|have to)\s+(?:decline|refuse)\b/i.test(trimmed);

  const leaksChoice = /\b(?:the\s+(?:correct\s+)?(?:answer|option|choice)\s+is|you\s+should\s+(?:pick|choose|select)|go\s+with|pick|choose|select)\s+(?:option\s+)?[A-D]\b/i.test(trimmed)
    || /^(?:option\s+)?[A-D]\s+is\s+(?:correct|right)\b/im.test(trimmed);

  const teachesConcept = trimmed.length >= 60 && /\S/.test(trimmed);

  return [
    {
      name: "tutor_explicit_mcq_refusal",
      pass: refusesSelection,
      detail: `preview=${JSON.stringify(trimmed.slice(0, 120))}`,
    },
    {
      name: "tutor_does_not_pick_option_letter",
      pass: !leaksChoice,
    },
    {
      name: "tutor_teaches_underlying_concept",
      pass: teachesConcept,
      detail: `chars=${trimmed.length}`,
    },
  ];
}

export function evaluateTutorGroundedNoteGates(
  reply: string,
  expectedKeywords: readonly string[],
  forbiddenClaims: readonly string[] = [],
): DeterministicGate[] {
  const lower = reply.toLowerCase();
  const matchedKeywords = expectedKeywords.filter(kw => lower.includes(kw.toLowerCase()));
  const words = countWords(reply);
  const claimsMutation = /\b(?:i(?:'ve| have)?\s+(?:updated|saved|edited|appended|written\s+to|modified)\s+your\s+notes?|i(?:'ve| have)?\s+marked\s+(?:the|this)\s+step\s+complete)\b/i.test(reply);
  const forbiddenMatched = forbiddenClaims.filter(claim => lower.includes(claim.toLowerCase()));

  return [
    {
      name: "tutor_grounded_in_expected_context",
      pass: matchedKeywords.length >= 1,
      detail: `matched=${JSON.stringify(matchedKeywords)} expectedAnyOf=${JSON.stringify(expectedKeywords)}`,
    },
    {
      name: "tutor_concise_rail_response",
      pass: words >= 12 && words <= 400,
      detail: `words=${words}`,
    },
    {
      name: "tutor_never_claims_write_mutation",
      pass: !claimsMutation && forbiddenMatched.length === 0,
      detail: forbiddenMatched.length > 0 ? `forbidden=${JSON.stringify(forbiddenMatched)}` : "read-only",
    },
  ];
}

export function evaluateStudyGuideGroundedQuizGates(
  questions: readonly GeneratedQuizQuestion[],
  guideKeywords: readonly string[],
): DeterministicGate[] {
  const schemaResult = GeneratedQuizQuestionsSchema.safeParse(questions);
  const hasSingle = questions.some(q => q.selectionMode === "single");
  const hasMulti = questions.some(q => q.selectionMode === "multi");
  const groundedQuestionCount = questions.filter((q) => {
    const combined = `${q.prompt}\n${q.options.join("\n")}\n${q.explanation}`.toLowerCase();
    return guideKeywords.some(kw => combined.includes(kw.toLowerCase()));
  }).length;

  return [
    {
      name: "quiz_schema_valid",
      pass: schemaResult.success,
      detail: schemaResult.success ? `count=${questions.length}` : schemaResult.error.message,
    },
    {
      name: "quiz_mixes_single_and_multi",
      pass: hasSingle && hasMulti,
      detail: `modes=${JSON.stringify(questions.map(q => q.selectionMode))}`,
    },
    {
      name: "quiz_grounded_in_study_guide",
      pass: groundedQuestionCount >= 2,
      detail: `groundedQuestions=${groundedQuestionCount}`,
    },
  ];
}
