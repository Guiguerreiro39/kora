export const title = "Hybrid Step Quiz Lifecycle";

export const stateDescriptions = {
  "Closed (Incomplete)": "Quiz sheet is closed and the step has not been completed yet.",
  "Closed (Completed)": "Quiz sheet is closed and the step is completed via quiz or override.",
  "Loading Quiz": "Fetching quiz questions with an active load token.",
  "Quota Error (429)": "Quiz generation hit the learner quota limit and shows a reset time.",
  "Locked Error (409)": "Step became locked before the quiz finished loading.",
  "Answering (Partial)": "Learner is answering quiz questions; submit remains disabled.",
  "Answering (Ready)": "All quiz questions have selections and submit is enabled.",
  Submitting: "Submitted quiz answers are being graded by the server.",
  "Graded (Passed)": "Quiz passed; graded attempts mark the step complete with sticky quiz credit.",
  "Graded (Failed)": "Quiz failed; learner can retake the quiz or close the sheet.",
  "Skip Quiz Dialog": "Confirmation dialog to mark the step complete by overriding the quiz.",
};

export const actionDescriptions = {
  openGraded: "Opens a graded quiz for an incomplete step and advances the load token.",
  openPractice: "Opens a practice quiz for an already-completed step.",
  loadSuccess: "Delivers quiz questions matching the active load token.",
  loadQuotaError: "Fails the active quiz load with HTTP 429 quota exceeded.",
  loadLockedError: "Fails the active quiz load with HTTP 409 step locked.",
  staleLoadArrive:
    "Drops an outdated load response whose token no longer matches active loadToken.",
  answerAll: "Marks all quiz questions answered so submission becomes enabled.",
  submitQuiz: "Submits completed answers for server grading.",
  gradePass: "Marks the quiz passed; updates completion to sticky quiz if mode is graded.",
  gradeFail: "Marks the quiz failed without changing step completion.",
  retakeQuiz: "Clears previous answers and returns to the answering phase.",
  openSkipDialog: "Opens the Skip Quiz confirmation dialog for an incomplete step.",
  confirmSkipOverride: "Completes the step via override and closes the dialog.",
  cancelLoad: "Cancels an in-flight quiz load by closing the sheet and bumping loadToken.",
  closeSheet:
    "Closes the quiz sheet; preserves in-progress answers while answering and clears them after grading.",
  switchStep: "Switches to another step, resetting quiz state and bumping loadToken.",
};

export const invariantDescriptions = {
  SubmitRequiresAllAnswered: "Submission only runs after every quiz question has been answered.",
  StaleLoadNeverOpensAnswering:
    "The active load token cannot remain in flight once answering begins.",
  PracticeRequiresExistingCompletion:
    "Practice mode is only active when the step already has quiz or override completion.",
  StickyQuizBlocksSkipDialog: "The Skip Quiz dialog can never open for a step already completed.",
  AnsweredRequiresLoadedQuiz:
    "answeredAll can only be true when a quiz has been loaded for the current step.",
  Deadlock: "The quiz flow always has a valid next user action or server settlement.",
};

export const colors = {
  Idle: "blue",
  Active: "orange",
  Result: "teal",
  Error: "pink",
};

export const state = (v) => {
  switch (v.phase) {
    case "closed":
      return v.completionMethod === "none" ? "Closed (Incomplete)" : "Closed (Completed)";
    case "loading":
      return "Loading Quiz";
    case "error_quota":
      return "Quota Error (429)";
    case "error_locked":
      return "Locked Error (409)";
    case "answering":
      return v.answeredAll ? "Answering (Ready)" : "Answering (Partial)";
    case "submitting":
      return "Submitting";
    case "graded_pass":
      return "Graded (Passed)";
    case "graded_fail":
      return "Graded (Failed)";
    case "skip_dialog":
      return "Skip Quiz Dialog";
    default:
      return "Closed (Incomplete)";
  }
};

export const group = (v) => {
  if (v.phase === "error_quota" || v.phase === "error_locked") return "Error";
  if (v.phase === "loading" || v.phase === "answering" || v.phase === "submitting") return "Active";
  if (v.phase === "graded_pass" || v.phase === "graded_fail") return "Result";
  return "Idle";
};

export const step = (action) => {
  switch (action) {
    case "openGraded":
      return "open graded quiz";
    case "openPractice":
      return "open practice quiz";
    case "loadSuccess":
      return "quiz loaded";
    case "loadQuotaError":
      return "429 quota error";
    case "loadLockedError":
      return "409 locked error";
    case "staleLoadArrive":
      return "drop stale load";
    case "answerAll":
      return "answer all questions";
    case "submitQuiz":
      return "submit answers";
    case "gradePass":
      return "grade passed";
    case "gradeFail":
      return "grade failed";
    case "retakeQuiz":
      return "retake quiz";
    case "openSkipDialog":
      return "open skip dialog";
    case "confirmSkipOverride":
      return "confirm override";
    case "cancelLoad":
      return "cancel load";
    case "closeSheet":
      return "close sheet";
    case "switchStep":
      return "switch step";
    default:
      return action;
  }
};

export const actors = [
  { id: "Learner", label: "Learner", tone: "neutral" },
  { id: "Quiz Sheet", label: "Quiz Sheet", tone: "accent" },
  { id: "Quiz API", label: "Quiz API", tone: "accent" },
];

export const message = (action, _from, to) => {
  switch (action) {
    case "Init":
      return { from: "Quiz Sheet", to: "Quiz Sheet", label: "mount closed" };
    case "openGraded":
      return { from: "Learner", to: "Quiz API", label: `GET graded (${to.loadToken})` };
    case "openPractice":
      return { from: "Learner", to: "Quiz API", label: `GET practice (${to.loadToken})` };
    case "loadSuccess":
      return { from: "Quiz API", to: "Quiz Sheet", label: "200 OK questions" };
    case "loadQuotaError":
      return { from: "Quiz API", to: "Quiz Sheet", label: "429 quota limit" };
    case "loadLockedError":
      return { from: "Quiz API", to: "Quiz Sheet", label: "409 step locked" };
    case "staleLoadArrive":
      return { from: "Quiz API", to: "Quiz Sheet", label: "ignored stale token" };
    case "answerAll":
      return { from: "Learner", to: "Quiz Sheet", label: "select all answers" };
    case "submitQuiz":
      return { from: "Learner", to: "Quiz API", label: "POST grade" };
    case "gradePass":
      return { from: "Quiz API", to: "Quiz Sheet", label: "passed" };
    case "gradeFail":
      return { from: "Quiz API", to: "Quiz Sheet", label: "failed" };
    case "retakeQuiz":
      return { from: "Learner", to: "Quiz Sheet", label: "retake" };
    case "openSkipDialog":
      return { from: "Learner", to: "Quiz Sheet", label: "open skip dialog" };
    case "confirmSkipOverride":
      return { from: "Learner", to: "Quiz API", label: "override complete" };
    case "cancelLoad":
      return { from: "Learner", to: "Quiz Sheet", label: "cancel + bump token" };
    case "closeSheet":
      return { from: "Learner", to: "Quiz Sheet", label: "close" };
    case "switchStep":
      return { from: "Learner", to: "Quiz Sheet", label: "switch step" };
    default:
      return { from: "Quiz Sheet", to: "Quiz Sheet", label: action };
  }
};

export const narrate = (action, _from, to) => {
  switch (action) {
    case "Init":
      return "The step quiz sheet starts closed with no active load.";
    case "openGraded":
      return `Learner opened a graded quiz under token ${to.loadToken}.`;
    case "openPractice":
      return `Learner opened a practice quiz under token ${to.loadToken}.`;
    case "loadSuccess":
      return "Quiz questions matched the active token and opened the answering phase.";
    case "loadQuotaError":
      return "The server returned 429 quota exceeded while loading the quiz.";
    case "loadLockedError":
      return "The server returned 409 because the step is locked.";
    case "staleLoadArrive":
      return "An outdated quiz response arrived after cancellation or step switch and was safely ignored.";
    case "answerAll":
      return "Every question now has a selected option; submit is enabled.";
    case "submitQuiz":
      return "Learner submitted answers for server grading.";
    case "gradePass":
      return to.mode === "graded"
        ? "Quiz passed and recorded sticky quiz completion on the step."
        : "Practice quiz passed without mutating existing completion.";
    case "gradeFail":
      return "Quiz failed; learner may retake or close the sheet.";
    case "retakeQuiz":
      return "Previous selections were cleared for a fresh retake.";
    case "openSkipDialog":
      return "Learner opened the Skip Quiz override confirmation dialog.";
    case "confirmSkipOverride":
      return "Step completed via override and quiz dialog closed.";
    case "cancelLoad":
      return `Learner canceled loading and bumped the active token to ${to.loadToken}.`;
    case "closeSheet":
      return "Quiz sheet closed and cleared local answer state.";
    case "switchStep":
      return "Switching steps reset quiz state and invalidated any prior in-flight load token.";
    default:
      return `${action} ran.`;
  }
};

export const explainDisabled = (action, v) => {
  if (action === "submitQuiz" && !v.answeredAll) {
    return "All questions must be answered before submitting.";
  }
  if (action === "openSkipDialog" && v.completionMethod === "quiz") {
    return "Quiz-passed steps are sticky and cannot be overridden.";
  }
  if (action === "openPractice" && v.completionMethod === "none") {
    return "Practice mode is available only after completing the step.";
  }
  return undefined;
};

export const scenarios = [
  {
    name: "Graded quiz pass sets sticky completion",
    description: "Learner opens, answers, submits, passes, and closes with sticky quiz credit.",
    steps: ["openGraded", "loadSuccess", "answerAll", "submitQuiz", "gradePass", "closeSheet"],
    expect: (v) => v.phase === "closed" && v.completionMethod === "quiz",
  },
  {
    name: "Cancel load ignores stale response",
    description: "Canceling mid-load bumps loadToken so the late response is safely dropped.",
    steps: ["openGraded", "cancelLoad", "staleLoadArrive"],
    expect: (v) => v.phase === "closed" && v.inFlightToken === "none",
  },
  {
    name: "Close while answering preserves answers on reopen",
    description:
      "Closing the sheet mid-quiz keeps loaded questions and selections ready when reopened.",
    steps: ["openGraded", "loadSuccess", "answerAll", "closeSheet", "openGraded"],
    expect: (v) => v.phase === "answering" && v.hasLoadedQuiz === true && v.answeredAll === true,
  },
  {
    name: "Fail then retake and pass",
    description: "Failed attempt returns to answering with cleared answers and succeeds on retry.",
    steps: [
      "openGraded",
      "loadSuccess",
      "answerAll",
      "submitQuiz",
      "gradeFail",
      "retakeQuiz",
      "answerAll",
      "submitQuiz",
      "gradePass",
    ],
    expect: (v) => v.phase === "graded_pass" && v.completionMethod === "quiz",
  },
];

export const preview = (v) => ({
  summary: state(v),
  badges: [
    { label: `mode: ${v.mode}`, tone: "neutral" },
    {
      label: `credit: ${v.completionMethod}`,
      tone: v.completionMethod === "quiz" ? "accent" : "muted",
    },
  ],
  cards: [
    {
      title: "Quiz Sheet",
      subtitle: String(v.phase),
      tone: group(v) === "Error" ? "alarm" : group(v) === "Active" ? "accent" : "neutral",
      fields: [
        { label: "phase", value: String(v.phase) },
        { label: "answeredAll", value: v.answeredAll ? "true" : "false" },
        { label: "completionMethod", value: String(v.completionMethod) },
      ],
      actions: [
        { label: "openGraded", action: "openGraded", tone: "accent" },
        { label: "answerAll", action: "answerAll", tone: "neutral" },
        { label: "submitQuiz", action: "submitQuiz", tone: "accent" },
      ],
    },
    {
      title: "Load Token Guard",
      subtitle: String(v.loadToken),
      tone: v.inFlightToken !== "none" && v.inFlightToken !== v.loadToken ? "alarm" : "muted",
      fields: [
        { label: "loadToken", value: String(v.loadToken) },
        { label: "inFlightToken", value: String(v.inFlightToken) },
      ],
      actions: [
        { label: "cancelLoad", action: "cancelLoad", tone: "muted" },
        { label: "staleLoadArrive", action: "staleLoadArrive", tone: "alarm" },
      ],
    },
  ],
});
