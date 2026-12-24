import {
  createInitialStepQuizState,
  type InFlightToken,
  type LoadToken,
  type QuizMode,
  type QuizPhase,
  type StepCompletionMethod,
  stepQuiz,
} from "./step-quiz.machine.ts";

const initial = createInitialStepQuizState();

let phase: QuizPhase = initial.phase;
let mode: QuizMode = initial.mode;
let loadToken: LoadToken = initial.loadToken;
let inFlightToken: InFlightToken = initial.inFlightToken;
let hasLoadedQuiz: boolean = initial.hasLoadedQuiz;
let answeredAll: boolean = initial.answeredAll;
let completionMethod: StepCompletionMethod = initial.completionMethod;

function apply(next: typeof initial): void {
  phase = next.phase;
  mode = next.mode;
  loadToken = next.loadToken;
  inFlightToken = next.inFlightToken;
  hasLoadedQuiz = next.hasLoadedQuiz;
  answeredAll = next.answeredAll;
  completionMethod = next.completionMethod;
}

export function openGraded(): void {
  if (phase !== "closed" || completionMethod !== "none") return;
  apply(
    stepQuiz(
      { phase, mode, loadToken, inFlightToken, hasLoadedQuiz, answeredAll, completionMethod },
      { type: "openGraded" },
    ),
  );
}

export function openPractice(): void {
  if (phase !== "closed" || completionMethod === "none") return;
  apply(
    stepQuiz(
      { phase, mode, loadToken, inFlightToken, hasLoadedQuiz, answeredAll, completionMethod },
      { type: "openPractice" },
    ),
  );
}

export function loadSuccess(): void {
  if (phase !== "loading" || inFlightToken !== loadToken) return;
  apply(
    stepQuiz(
      { phase, mode, loadToken, inFlightToken, hasLoadedQuiz, answeredAll, completionMethod },
      { type: "loadSuccess" },
    ),
  );
}

export function loadQuotaError(): void {
  if (phase !== "loading" || inFlightToken !== loadToken) return;
  apply(
    stepQuiz(
      { phase, mode, loadToken, inFlightToken, hasLoadedQuiz, answeredAll, completionMethod },
      { type: "loadQuotaError" },
    ),
  );
}

export function loadLockedError(): void {
  if (phase !== "loading" || inFlightToken !== loadToken) return;
  apply(
    stepQuiz(
      { phase, mode, loadToken, inFlightToken, hasLoadedQuiz, answeredAll, completionMethod },
      { type: "loadLockedError" },
    ),
  );
}

export function staleLoadArrive(): void {
  if (inFlightToken === "none" || inFlightToken === loadToken) return;
  apply(
    stepQuiz(
      { phase, mode, loadToken, inFlightToken, hasLoadedQuiz, answeredAll, completionMethod },
      { type: "staleLoadArrive" },
    ),
  );
}

export function answerAll(): void {
  if (phase !== "answering" || answeredAll) return;
  apply(
    stepQuiz(
      { phase, mode, loadToken, inFlightToken, hasLoadedQuiz, answeredAll, completionMethod },
      { type: "answerAll" },
    ),
  );
}

export function submitQuiz(): void {
  if (phase !== "answering" || !answeredAll) return;
  apply(
    stepQuiz(
      { phase, mode, loadToken, inFlightToken, hasLoadedQuiz, answeredAll, completionMethod },
      { type: "submitQuiz" },
    ),
  );
}

export function gradePass(): void {
  if (phase !== "submitting") return;
  apply(
    stepQuiz(
      { phase, mode, loadToken, inFlightToken, hasLoadedQuiz, answeredAll, completionMethod },
      { type: "gradePass" },
    ),
  );
}

export function gradeFail(): void {
  if (phase !== "submitting") return;
  apply(
    stepQuiz(
      { phase, mode, loadToken, inFlightToken, hasLoadedQuiz, answeredAll, completionMethod },
      { type: "gradeFail" },
    ),
  );
}

export function retakeQuiz(): void {
  if (phase !== "graded_fail") return;
  apply(
    stepQuiz(
      { phase, mode, loadToken, inFlightToken, hasLoadedQuiz, answeredAll, completionMethod },
      { type: "retakeQuiz" },
    ),
  );
}

export function openSkipDialog(): void {
  if (phase !== "closed" || completionMethod !== "none") return;
  apply(
    stepQuiz(
      { phase, mode, loadToken, inFlightToken, hasLoadedQuiz, answeredAll, completionMethod },
      { type: "openSkipDialog" },
    ),
  );
}

export function confirmSkipOverride(): void {
  if (phase !== "skip_dialog" || completionMethod === "quiz") return;
  apply(
    stepQuiz(
      { phase, mode, loadToken, inFlightToken, hasLoadedQuiz, answeredAll, completionMethod },
      { type: "confirmSkipOverride" },
    ),
  );
}

export function cancelLoad(): void {
  if (phase !== "loading") return;
  apply(
    stepQuiz(
      { phase, mode, loadToken, inFlightToken, hasLoadedQuiz, answeredAll, completionMethod },
      { type: "cancelLoad" },
    ),
  );
}

export function closeSheet(): void {
  if (phase === "closed" || phase === "loading" || phase === "submitting") return;
  apply(
    stepQuiz(
      { phase, mode, loadToken, inFlightToken, hasLoadedQuiz, answeredAll, completionMethod },
      { type: "closeSheet" },
    ),
  );
}

export function switchStep(): void {
  if (phase === "closed" && completionMethod === "none" && !hasLoadedQuiz) return;
  apply(
    stepQuiz(
      { phase, mode, loadToken, inFlightToken, hasLoadedQuiz, answeredAll, completionMethod },
      { type: "switchStep" },
    ),
  );
}

export function SubmitRequiresAllAnswered(): boolean {
  if (phase === "submitting") {
    return answeredAll;
  }
  return true;
}

export function StaleLoadNeverOpensAnswering(): boolean {
  if (phase === "answering") {
    return inFlightToken !== loadToken;
  }
  return true;
}

export function PracticeRequiresExistingCompletion(): boolean {
  if (mode === "practice" && phase !== "closed") {
    return completionMethod !== "none";
  }
  return true;
}

export function StickyQuizBlocksSkipDialog(): boolean {
  if (phase === "skip_dialog") {
    return completionMethod === "none";
  }
  return true;
}

export function AnsweredRequiresLoadedQuiz(): boolean {
  if (answeredAll) {
    return hasLoadedQuiz;
  }
  return true;
}
