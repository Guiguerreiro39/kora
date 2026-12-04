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

function makeFiveQuestionQuiz(): GeneratedQuizQuestion[] {
  return [
    makeQuestion({ prompt: "Q1", selectionMode: "single", correctIndices: [0] }),
    makeQuestion({ prompt: "Q2", selectionMode: "multi", correctIndices: [1, 3] }),
    makeQuestion({ prompt: "Q3", selectionMode: "single", correctIndices: [2] }),
    makeQuestion({ prompt: "Q4", selectionMode: "multi", correctIndices: [0, 2] }),
    makeQuestion({ prompt: "Q5", selectionMode: "single", correctIndices: [1] }),
  ];
}

describe("generatedQuizQuestionsSchema", () => {
  it("accepts 4 or 5 valid single- and multi-select questions", () => {
    const four = makeFiveQuestionQuiz().slice(0, 4);
    const five = makeFiveQuestionQuiz();

    expect(GeneratedQuizQuestionsSchema.safeParse(four).success).toBe(true);
    expect(GeneratedQuizQuestionsSchema.safeParse(five).success).toBe(true);
  });

  it("rejects fewer than 4 or more than 5 questions", () => {
    const three = makeFiveQuestionQuiz().slice(0, 3);
    const six = [...makeFiveQuestionQuiz(), makeQuestion({ prompt: "Q6" })];

    expect(GeneratedQuizQuestionsSchema.safeParse(three).success).toBe(false);
    expect(GeneratedQuizQuestionsSchema.safeParse(six).success).toBe(false);
  });

  it("rejects out-of-bounds correctIndices, duplicates, or multi-correct on single-select", () => {
    const base = makeFiveQuestionQuiz();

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
      name: "5/5 = 100% passes",
      questions: makeFiveQuestionQuiz(),
      answers: [[0], [1, 3], [2], [0, 2], [1]],
      expectedScore: 100,
      expectedCorrect: 5,
      expectedPassed: true,
    },
    {
      name: "4/5 = 80% passes at exact boundary",
      questions: makeFiveQuestionQuiz(),
      answers: [[0], [3, 1], [2], [2, 0], [0]],
      expectedScore: 80,
      expectedCorrect: 4,
      expectedPassed: true,
    },
    {
      name: "3/5 = 60% fails",
      questions: makeFiveQuestionQuiz(),
      answers: [[0], [1, 3], [2], [0], [0]],
      expectedScore: 60,
      expectedCorrect: 3,
      expectedPassed: false,
    },
    {
      name: "4/4 = 100% passes",
      questions: makeFiveQuestionQuiz().slice(0, 4),
      answers: [[0], [3, 1], [2], [2, 0]],
      expectedScore: 100,
      expectedCorrect: 4,
      expectedPassed: true,
    },
    {
      name: "3/4 = 75% fails below 80%",
      questions: makeFiveQuestionQuiz().slice(0, 4),
      answers: [[0], [1, 3], [2], [0, 1, 2]],
      expectedScore: 75,
      expectedCorrect: 3,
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
    const questions = makeFiveQuestionQuiz();
    const graded = gradeQuizAttempt(questions, [
      [0],
      [3, 1], // reversed order -> exact match -> correct
      [2],
      [0], // missing index 2 -> partial -> incorrect
      [1],
    ]);

    expect(graded.results[1].isCorrect).toBe(true);
    expect(graded.results[1].correctIndices).toEqual([1, 3]);
    expect(graded.results[3].isCorrect).toBe(false);
    expect(graded.results[3].correctIndices).toEqual([0, 2]);
    expect(graded.results[3].explanation).toBe(questions[3].explanation);
    expect(graded.scorePercent).toBe(80);
    expect(graded.passed).toBe(true);
  });
});

describe("validateSubmittedAnswers", () => {
  it("accepts valid answers matching question count and option bounds", () => {
    const questions = makeFiveQuestionQuiz();
    const error = validateSubmittedAnswers(questions, [[0], [3, 1], [2], [0, 2], [1]]);
    expect(error).toBeNull();
  });

  it("rejects mismatched question count, empty selections, out-of-range indices, duplicates, or multiple selections on single-select", () => {
    const questions = makeFiveQuestionQuiz();

    expect(validateSubmittedAnswers(questions, [[0]])).not.toBeNull();
    expect(validateSubmittedAnswers(questions, [[], [1, 3], [2], [0, 2], [1]])).not.toBeNull();
    expect(validateSubmittedAnswers(questions, [[0, 1], [1, 3], [2], [0, 2], [1]])).not.toBeNull();
    expect(validateSubmittedAnswers(questions, [[0], [1, 1], [2], [0, 2], [1]])).not.toBeNull();
    expect(validateSubmittedAnswers(questions, [[0], [1, 9], [2], [0, 2], [1]])).not.toBeNull();
  });
});
