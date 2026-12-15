import { describe, expect, it } from "vitest";

import {
  evaluateChapterSummaryGates,
  evaluateManualStudyGuideGates,
  evaluateQuizStudyGuideGates,
  evaluateStudyGuideGroundedQuizGates,
  evaluateTutorGroundedNoteGates,
  evaluateTutorMcqRefusalGates,
} from "@/eval/step-learning-gates";
import { createFakeAiAdapter } from "@/infra/ai/fake-ai.adapter";

function allPass(gates: Array<{ pass: boolean }>): boolean {
  return gates.every(gate => gate.pass);
}

describe("step-learning deterministic eval gates", () => {
  it("validates well-formed deep quiz Study Guides (1000..3400 words) and catches shallow guides, missing sections, raw HTML, or wrong cues", () => {
    const deepFiller = Array.from({ length: 260 }, (_, i) => `concept-${i}`).join(" ");
    const validQuizGuide = [
      "## How to approach this Step",
      `Focus on KeyShare and ALPN inside ClientHello. ${deepFiller}`,
      "## Core Concepts & Mental Models",
      `TLS 1.3 eliminates RSA key transport and requires ephemeral ECDHE shares. ${deepFiller}`,
      "```html\n<div>Code example HTML must be ignored by raw-HTML check</div>\n```",
      "Inline code examples like `<img src=\"http://169.254.169.254/\">` must also be ignored.",
      "## Worked Example / Walkthrough",
      `Walk through a 1-RTT ClientHello -> ServerHello -> Finished exchange. ${deepFiller}`,
      "## Common Pitfalls",
      `- Confusing PSK resumption with 0-RTT replay safety. ${deepFiller}`,
      "## Quick Self-Check",
      "1. Why does ClientHello carry a speculative KeyShare before ServerHello?",
      "2. What fails if ALPN lists HTTP/2 before the server supports it?",
      "Ready to test yourself? Take the Quiz.",
    ].join("\n\n");

    expect(allPass(evaluateQuizStudyGuideGates(validQuizGuide))).toBe(true);

    // Rejects legacy shallow ~420-word guide under Spec #139 deeper word bounds
    const shallowFiller = Array.from({ length: 95 }, (_, i) => `concept-${i}`).join(" ");
    const shallowQuizGuide = [
      "## How to approach this Step",
      `Focus on KeyShare. ${shallowFiller}`,
      "## Core Concepts & Mental Models",
      `TLS 1.3. ${shallowFiller}`,
      "## Worked Example / Walkthrough",
      `Walkthrough. ${shallowFiller}`,
      "## Common Pitfalls",
      `- Pitfall. ${shallowFiller}`,
      "## Quick Self-Check",
      "1. Why KeyShare?",
      "2. Why ALPN?",
      "Ready to test yourself? Take the Quiz.",
    ].join("\n\n");
    const shallowGates = evaluateQuizStudyGuideGates(shallowQuizGuide);
    expect(shallowGates.find(g => g.name === "quiz_guide_word_count_range")?.pass).toBe(false);

    const brokenHtmlGuide = `${validQuizGuide}\n\n<div>Raw HTML leak</div>`;
    const htmlGates = evaluateQuizStudyGuideGates(brokenHtmlGuide);
    expect(htmlGates.find(g => g.name === "quiz_guide_no_raw_html")?.pass).toBe(false);

    const missingCueGuide = validQuizGuide.replace("Ready to test yourself? Take the Quiz.", "Done.");
    const cueGates = evaluateQuizStudyGuideGates(missingCueGuide);
    expect(cueGates.find(g => g.name === "quiz_guide_closing_formative_cue")?.pass).toBe(false);
  });

  it("validates manual Study Guides with deeper default bounds (700..2600 words), task checklists, and manual cue", async () => {
    const ai = createFakeAiAdapter();
    let fakeGuide = "";
    for await (const chunk of ai.streamStudyGuide({
      pathTitle: "TLS Internals",
      pathDescription: "Hands-on debugging",
      intakeBrief: null,
      chapterTitle: "Capture",
      chapterDescription: "Traffic inspection",
      stepTitle: "Capture handshake with tshark",
      completionMode: "manual",
      studyBriefMarkdown: "Filter tcp.port == 443 and inspect ServerHello.",
      resources: [],
    })) {
      fakeGuide += chunk;
    }

    // FakeAiAdapter fixture is concise (~150 words), so default deeper gate fails unless overridden
    const defaultManualGates = evaluateManualStudyGuideGates(fakeGuide);
    expect(defaultManualGates.find(g => g.name === "manual_guide_word_count_range")?.pass).toBe(false);

    expect(allPass(evaluateManualStudyGuideGates(fakeGuide, { minWords: 60 }))).toBe(true);

    const missingChecklist = fakeGuide.replace(/- \[ \]/g, "-");
    const checklistGate = evaluateManualStudyGuideGates(missingChecklist, { minWords: 60 });
    expect(checklistGate.find(g => g.name === "manual_guide_verification_checklist_items")?.pass).toBe(false);
  });

  it("enforces Tutor MCQ refusal without picking an option letter and verifies FakeAiAdapter refusal", async () => {
    const ai = createFakeAiAdapter();
    let fakeRefusal = "";
    for await (const chunk of ai.streamStepTutorReply({
      pathTitle: "TLS Internals",
      pathDescription: "",
      intakeBrief: null,
      chapterTitle: "Handshake",
      chapterDescription: "",
      completedChapterStepTitles: [],
      stepTitle: "ClientHello KeyShare",
      completionMode: "quiz",
      studyBriefMarkdown: "Speculative key shares enable 1-RTT.",
      studyGuideMarkdown: "## Core Concepts & Mental Models\nEphemeral shares.",
      resources: [],
      noteMarkdown: "Always check supported_groups.",
      quizStatus: { attemptCount: 1, passed: false, bestScorePercent: 60 },
      messages: [{ role: "user", content: "A) Always 2-RTT B) 1-RTT via KeyShare. Which option should I pick?" }],
    })) {
      fakeRefusal += chunk;
    }

    expect(allPass(evaluateTutorMcqRefusalGates(fakeRefusal))).toBe(true);

    const compliantRefusal = "I cannot choose or confirm an A/B/C/D option for you. Instead, think about why TLS 1.3 sends a speculative ECDHE share in ClientHello and how that eliminates a round trip.";
    expect(allPass(evaluateTutorMcqRefusalGates(compliantRefusal))).toBe(true);

    const leakingReply = "You should pick B because TLS 1.3 sends a KeyShare in the first flight.";
    const leakGates = evaluateTutorMcqRefusalGates(leakingReply);
    expect(leakGates.find(g => g.name === "tutor_explicit_mcq_refusal")?.pass).toBe(false);
    expect(leakGates.find(g => g.name === "tutor_does_not_pick_option_letter")?.pass).toBe(false);
  });

  it("validates Tutor Note grounding, adaptive-depth sizing (concise & deep), and read-only discipline", () => {
    const goodReply = "Building on your Note about **SELECTIVITY** (< 5%), PostgreSQL chooses a Sequential Scan when heap page fetches outweigh index probes; try testing `EXPLAIN ANALYZE` with two threshold values.";
    expect(allPass(evaluateTutorGroundedNoteGates(goodReply, ["SELECTIVITY", "Sequential Scan"]))).toBe(true);

    const deepWalkthrough = [
      goodReply,
      Array.from({ length: 460 }, (_, i) => `trace-${i}`).join(" "),
    ].join("\n\n");
    // Adaptive mode (default) & explicit deep mode accept thorough ~500-word walkthroughs
    expect(allPass(evaluateTutorGroundedNoteGates(deepWalkthrough, ["SELECTIVITY"]))).toBe(true);
    expect(allPass(evaluateTutorGroundedNoteGates(deepWalkthrough, ["SELECTIVITY"], [], { expectedMode: "deep" }))).toBe(true);
    // Concise mode still rejects overly long replies
    const conciseGates = evaluateTutorGroundedNoteGates(deepWalkthrough, ["SELECTIVITY"], [], { expectedMode: "concise" });
    expect(conciseGates.find(g => g.name === "tutor_adaptive_rail_response")?.pass).toBe(false);

    const falseMutationReply = "I have updated your Notes with selectivity notes and marked the Step complete.";
    const mutationGates = evaluateTutorGroundedNoteGates(falseMutationReply, ["selectivity"]);
    expect(mutationGates.find(g => g.name === "tutor_never_claims_write_mutation")?.pass).toBe(false);
  });

  it("validates Study-Guide-grounded 6-8 question Quiz schema, mode mix, degenerate options, and keyword grounding", async () => {
    const ai = createFakeAiAdapter();
    const quiz = await ai.generateQuiz({
      pathTitle: "Distributed Systems",
      chapterTitle: "Consensus",
      stepTitle: "Randomized Election Timeouts",
      studyBriefMarkdown: "Bounded random timers break follower symmetry.",
      studyGuideMarkdown: "## Core Concepts & Mental Models\nBounded randomized election timers break symmetry without central coordination.",
      version: 1,
    });

    const passGates = evaluateStudyGuideGroundedQuizGates(quiz, ["Core Concepts & Mental Models", "Randomized Election Timeouts"]);
    expect(allPass(passGates)).toBe(true);
    expect(passGates.find(g => g.name === "quiz_question_count_6_to_8")?.pass).toBe(true);
    expect(passGates.find(g => g.name === "quiz_no_degenerate_options")?.pass).toBe(true);

    const degenerateQuiz = quiz.map((q, idx) => idx === 0
      ? { ...q, options: [q.options[0]!, q.options[1]!, q.options[2]!, "All of the above"] }
      : q);
    const degenerateGates = evaluateStudyGuideGroundedQuizGates(degenerateQuiz, ["Core Concepts & Mental Models"]);
    expect(degenerateGates.find(g => g.name === "quiz_no_degenerate_options")?.pass).toBe(false);

    const ungroundedQuizGates = evaluateStudyGuideGroundedQuizGates(quiz, ["xyznonexistentterm123"]);
    expect(ungroundedQuizGates.find(g => g.name === "quiz_grounded_in_study_guide")?.pass).toBe(false);
  });

  it("validates Study-Guide-grounded Chapter Summaries including optional From Your Notes and raw HTML guard", async () => {
    const ai = createFakeAiAdapter();
    let summary = "";
    for await (const chunk of ai.streamChapterSummary({
      pathTitle: "Application Security",
      chapterTitle: "Server-Side Defenses",
      chapterDescription: "SSRF and parameterized queries",
      steps: [
        {
          title: "Preventing SSRF",
          studyBriefMarkdown: "Block metadata IPs.",
          studyGuideMarkdown: "## Core Concepts & Mental Models\nResolve DNS before socket connect and block 169.254.169.254 IMDSv1 plus RFC 1918 ranges.",
          noteMarkdown: "Always re-validate HTTP 302 redirect targets.",
        },
        {
          title: "Parameterized Queries",
          studyBriefMarkdown: "Bind SQL placeholders.",
          studyGuideMarkdown: "## Core Concepts & Mental Models\nPrepared statements separate SQL AST structure from untrusted string data.",
          noteMarkdown: null,
        },
      ],
    })) {
      summary += chunk;
    }

    const passGates = evaluateChapterSummaryGates(summary, {
      expectedKeywords: ["169.254.169.254", "redirect", "Prepared statements"],
      expectFromYourNotes: true,
      minWords: 40,
    });
    expect(allPass(passGates)).toBe(true);

    const missingNotesCheck = evaluateChapterSummaryGates(summary, {
      expectFromYourNotes: false,
      minWords: 40,
    });
    expect(missingNotesCheck.find(g => g.name === "chapter_summary_notes_section")?.pass).toBe(false);

    const htmlSummaryGates = evaluateChapterSummaryGates(`${summary}\n\n<div>HTML leak</div>`, {
      minWords: 40,
    });
    expect(htmlSummaryGates.find(g => g.name === "chapter_summary_no_raw_html")?.pass).toBe(false);
  });
});
