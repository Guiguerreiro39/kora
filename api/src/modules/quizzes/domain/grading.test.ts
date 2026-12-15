import type { GeneratedQuizQuestion } from "@/core/ports/ai.port";
import { describe, expect, it } from "vitest";
import {
  GeneratedQuizQuestionsSchema,
} from "@/core/ports/ai.port";
import {
  gradeQuizAttempt,
  QUIZ_PASS_THRESHOLD_PERCENT,
  validateSubmittedAnswers,
} from "@/modules/quizzes/domain/grading";

function makeQuestion(
  overrides: Partial<GeneratedQuizQuestion> = {},
): GeneratedQuizQuestion {
  return {
    prompt: "Which mitigation prevents SQL injection?",
    selectionMode: "single",
    options: [
      "Parameterized queries",
      "String concatenation",
      "Base64 encoding inputs",
      "Hiding error pages only",
    ],
    correctIndices: [0],
    explanation: "Parameterized queries separate SQL structure from untrusted data.",
    ...overrides,
  };
}

function makeQuizQuestions(count: number): GeneratedQuizQuestion[] {
  return Array.from({ length: count }, (_, idx) => {
    const isMulti = idx % 2 === 1;
    return makeQuestion({
      prompt: `Q${idx + 1}`,
      selectionMode: isMulti ? "multi" : "single",
      correctIndices: isMulti ? [idx % 4, (idx + 2) % 4].sort((a, b) => a - b) : [idx % 4],
    });
  });
}

describe("generatedQuizQuestionsSchema", () => {
  it("accepts 6, 7, or 8 valid single- and multi-select questions", () => {
    const six = makeQuizQuestions(6);
    const seven = makeQuizQuestions(7);
    const eight = makeQuizQuestions(8);

    expect(GeneratedQuizQuestionsSchema.safeParse(six).success).toBe(true);
    expect(GeneratedQuizQuestionsSchema.safeParse(seven).success).toBe(true);
    expect(GeneratedQuizQuestionsSchema.safeParse(eight).success).toBe(true);
  });

  it("rejects fewer than 6 or more than 8 questions", () => {
    const five = makeQuizQuestions(5);
    const nine = makeQuizQuestions(9);

    expect(GeneratedQuizQuestionsSchema.safeParse(five).success).toBe(false);
    expect(GeneratedQuizQuestionsSchema.safeParse(nine).success).toBe(false);
  });

  it("rejects out-of-bounds correctIndices, duplicates, or multi-correct on single-select", () => {
    const base = makeQuizQuestions(6);

    const outOfBounds = [
      makeQuestion({ correctIndices: [4] }),
      ...base.slice(1),
    ];
    expect(GeneratedQuizQuestionsSchema.safeParse(outOfBounds).success).toBe(false);

    const duplicateCorrect = [
      makeQuestion({ selectionMode: "multi", correctIndices: [1, 1] }),
      ...base.slice(1),
    ];
    expect(GeneratedQuizQuestionsSchema.safeParse(duplicateCorrect).success).toBe(false);

    const multipleOnSingle = [
      makeQuestion({ selectionMode: "single", correctIndices: [0, 1] }),
      ...base.slice(1),
    ];
    expect(GeneratedQuizQuestionsSchema.safeParse(multipleOnSingle).success).toBe(false);

    const tooFewOptions = [
      makeQuestion({ options: ["Only one option"] }),
      ...base.slice(1),
    ];
    expect(GeneratedQuizQuestionsSchema.safeParse(tooFewOptions).success).toBe(false);
  });
});

describe("gradeQuizAttempt", () => {
  it("uses 80% as the exact pass threshold", () => {
    expect(QUIZ_PASS_THRESHOLD_PERCENT).toBe(80);
  });

  it.each([
    {
      name: "6/6 = 100% passes",
      questions: makeQuizQuestions(6),
      answers: [[0], [1, 3], [2], [1, 3], [0], [1, 3]],
      expectedScore: 100,
      expectedCorrect: 6,
      expectedPassed: true,
    },
    {
      name: "5/6 = 83% passes above 80%",
      questions: makeQuizQuestions(6),
      answers: [[0], [3, 1], [2], [1, 3], [0], [0]],
      expectedScore: 83,
      expectedCorrect: 5,
      expectedPassed: true,
    },
    {
      name: "4/6 = 67% fails below 80%",
      questions: makeQuizQuestions(6),
      answers: [[0], [1, 3], [2], [1, 3], [2], [0]],
      expectedScore: 67,
      expectedCorrect: 4,
      expectedPassed: false,
    },
    {
      name: "6/7 = 86% passes above 80%",
      questions: makeQuizQuestions(7),
      answers: [[0], [1, 3], [2], [1, 3], [0], [1, 3], [0]],
      expectedScore: 86,
      expectedCorrect: 6,
      expectedPassed: true,
    },
    {
      name: "5/7 = 71% fails below 80%",
      questions: makeQuizQuestions(7),
      answers: [[0], [1, 3], [2], [1, 3], [0], [0], [0]],
      expectedScore: 71,
      expectedCorrect: 5,
      expectedPassed: false,
    },
    {
      name: "7/8 = 88% passes above 80%",
      questions: makeQuizQuestions(8),
      answers: [[0], [1, 3], [2], [1, 3], [0], [1, 3], [2], [0]],
      expectedScore: 88,
      expectedCorrect: 7,
      expectedPassed: true,
    },
    {
      name: "6/8 = 75% fails below 80%",
      questions: makeQuizQuestions(8),
      answers: [[0], [1, 3], [2], [1, 3], [0], [1, 3], [0], [0]],
      expectedScore: 75,
      expectedCorrect: 6,
      expectedPassed: false,
    },
  ])("$name", ({ questions, answers, expectedScore, expectedCorrect, expectedPassed }) => {
    const result = gradeQuizAttempt(questions, answers);

    expect(result.scorePercent).toBe(expectedScore);
    expect(result.correctCount).toBe(expectedCorrect);
    expect(result.totalQuestions).toBe(questions.length);
    expect(result.passed).toBe(expectedPassed);
    expect(result.results).toHaveLength(questions.length);
  });

  it("grades multi-select order-independently with no partial credit", () => {
    const questions = makeQuizQuestions(6);
    const graded = gradeQuizAttempt(questions, [
      [0],
      [3, 1], // reversed order -> exact match -> correct
      [2],
      [1], // missing index 3 -> partial -> incorrect
      [0],
      [1, 3],
    ]);

    expect(graded.results[1].isCorrect).toBe(true);
    expect(graded.results[1].correctIndices).toEqual([1, 3]);
    expect(graded.results[3].isCorrect).toBe(false);
    expect(graded.results[3].correctIndices).toEqual([1, 3]);
    expect(graded.results[3].explanation).toBe(questions[3].explanation);
    expect(graded.scorePercent).toBe(83);
    expect(graded.passed).toBe(true);
  });
});

describe("validateSubmittedAnswers", () => {
  it("accepts valid answers matching question count and option bounds", () => {
    const questions = makeQuizQuestions(6);
    const error = validateSubmittedAnswers(questions, [[0], [3, 1], [2], [1, 3], [0], [1, 3]]);
    expect(error).toBeNull();
  });

  it("rejects mismatched question count, empty selections, out-of-range indices, duplicates, or multiple selections on single-select", () => {
    const questions = makeQuizQuestions(6);

    expect(validateSubmittedAnswers(questions, [[0]])).not.toBeNull();
    expect(validateSubmittedAnswers(questions, [[], [1, 3], [2], [1, 3], [0], [1, 3]])).not.toBeNull();
    expect(validateSubmittedAnswers(questions, [[0, 1], [1, 3], [2], [1, 3], [0], [1, 3]])).not.toBeNull();
    expect(validateSubmittedAnswers(questions, [[0], [1, 1], [2], [1, 3], [0], [1, 3]])).not.toBeNull();
    expect(validateSubmittedAnswers(questions, [[0], [1, 9], [2], [1, 3], [0], [1, 3]])).not.toBeNull();
  });
});
