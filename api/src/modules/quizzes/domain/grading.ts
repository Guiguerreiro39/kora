import type { GeneratedQuizQuestion } from "@/core/ports/ai.port";

export const QUIZ_PASS_THRESHOLD_PERCENT = 80;

export interface GradedQuestionResult {
  questionIndex: number;
  selectedIndices: number[];
  correctIndices: number[];
  isCorrect: boolean;
  explanation: string;
}

export interface GradedQuizAttempt {
  scorePercent: number;
  correctCount: number;
  totalQuestions: number;
  passed: boolean;
  results: GradedQuestionResult[];
}

export function validateSubmittedAnswers(
  questions: readonly GeneratedQuizQuestion[],
  answers: readonly (readonly number[])[],
): string | null {
  if (answers.length !== questions.length) {
    return `Expected ${questions.length} answers, received ${answers.length}`;
  }

  for (let i = 0; i < questions.length; i += 1) {
    const question = questions[i];
    const selected = answers[i];

    if (!Array.isArray(selected) || selected.length === 0) {
      return `Question ${i + 1} requires at least one selected option`;
    }

    if (question.selectionMode === "single" && selected.length !== 1) {
      return `Question ${i + 1} is single-select and requires exactly one option`;
    }

    const seen = new Set<number>();
    for (const idx of selected) {
      if (!Number.isInteger(idx) || idx < 0 || idx >= question.options.length) {
        return `Question ${i + 1} contains an out-of-range option index`;
      }
      if (seen.has(idx)) {
        return `Question ${i + 1} contains duplicate option selections`;
      }
      seen.add(idx);
    }
  }

  return null;
}

function setsEqual(a: readonly number[], b: readonly number[]): boolean {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size !== setB.size) {
    return false;
  }
  for (const value of setA) {
    if (!setB.has(value)) {
      return false;
    }
  }
  return true;
}

export function gradeQuizAttempt(
  questions: readonly GeneratedQuizQuestion[],
  answers: readonly (readonly number[])[],
): GradedQuizAttempt {
  let correctCount = 0;

  const results: GradedQuestionResult[] = questions.map((question, index) => {
    const rawSelected = answers[index] ?? [];
    const selectedIndices = [...new Set(rawSelected)].sort((a, b) => a - b);
    const correctIndices = [...new Set(question.correctIndices)].sort((a, b) => a - b);
    const isCorrect = setsEqual(selectedIndices, correctIndices);
    if (isCorrect) {
      correctCount += 1;
    }
    return {
      questionIndex: index,
      selectedIndices,
      correctIndices,
      isCorrect,
      explanation: question.explanation,
    };
  });

  const totalQuestions = questions.length;
  const scorePercent = totalQuestions > 0
    ? Math.round((correctCount / totalQuestions) * 100)
    : 0;

  return {
    scorePercent,
    correctCount,
    totalQuestions,
    passed: scorePercent >= QUIZ_PASS_THRESHOLD_PERCENT,
    results,
  };
}
