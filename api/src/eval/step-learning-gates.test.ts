import { describe, expect, it } from "vitest";

import {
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
  it("validates well-formed quiz Study Guides and catches missing sections, raw HTML, or wrong cues", () => {
    const filler = Array.from({ length: 95 }, (_, i) => `concept-${i}`).join(" ");
    const validQuizGuide = [
      "## How to approach this Step",
      `Focus on KeyShare and ALPN inside ClientHello. ${filler}`,
      "## Core Concepts & Mental Models",
      `TLS 1.3 eliminates RSA key transport and requires ephemeral ECDHE shares. ${filler}`,
      "```html\n<div>Code example HTML must be ignored by raw-HTML check</div>\n```",
      "## Worked Example / Walkthrough",
      `Walk through a 1-RTT ClientHello -> ServerHello -> Finished exchange. ${filler}`,
      "## Common Pitfalls",
      `- Confusing PSK resumption with 0-RTT replay safety. ${filler}`,
      "## Quick Self-Check",
      "1. Why does ClientHello carry a speculative KeyShare before ServerHello?",
      "2. What fails if ALPN lists HTTP/2 before the server supports it?",
      "Ready to test yourself? Take the Quiz.",
    ].join("\n\n");

    expect(allPass(evaluateQuizStudyGuideGates(validQuizGuide))).toBe(true);

    const brokenHtmlGuide = `${validQuizGuide}\n\n<div>Raw HTML leak</div>`;
    const htmlGates = evaluateQuizStudyGuideGates(brokenHtmlGuide);
    expect(htmlGates.find(g => g.name === "quiz_guide_no_raw_html")?.pass).toBe(false);

    const missingCueGuide = validQuizGuide.replace("Ready to test yourself? Take the Quiz.", "Done.");
    const cueGates = evaluateQuizStudyGuideGates(missingCueGuide);
    expect(cueGates.find(g => g.name === "quiz_guide_closing_formative_cue")?.pass).toBe(false);
  });

  it("validates manual Study Guides with ordered headings, task checklists, and manual cue", async () => {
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

  it("validates Tutor Note grounding, concise rail sizing, and read-only discipline", () => {
    const goodReply = "Building on your Note about **SELECTIVITY** (< 5%), PostgreSQL chooses a Sequential Scan when heap page fetches outweigh index probes; try testing `EXPLAIN ANALYZE` with two threshold values.";
    expect(allPass(evaluateTutorGroundedNoteGates(goodReply, ["SELECTIVITY", "Sequential Scan"]))).toBe(true);

    const falseMutationReply = "I have updated your Notes with selectivity notes and marked the Step complete.";
    const mutationGates = evaluateTutorGroundedNoteGates(falseMutationReply, ["selectivity"]);
    expect(mutationGates.find(g => g.name === "tutor_never_claims_write_mutation")?.pass).toBe(false);
  });

  it("validates Study-Guide-grounded Quiz schema, mode mix, and keyword grounding", async () => {
    const ai = createFakeAiAdapter();
    const quiz = await ai.generateQuiz({
      pathTitle: "Distributed Systems",
      chapterTitle: "Consensus",
      stepTitle: "Randomized Election Timeouts",
      studyBriefMarkdown: "Bounded random timers break follower symmetry.",
      studyGuideMarkdown: "## Core Concepts & Mental Models\nBounded randomized election timers break symmetry without central coordination.",
      version: 1,
    });

    expect(allPass(evaluateStudyGuideGroundedQuizGates(quiz, ["Core Concepts & Mental Models", "Randomized Election Timeouts"]))).toBe(true);

    const ungroundedQuizGates = evaluateStudyGuideGroundedQuizGates(quiz, ["xyznonexistentterm123"]);
    expect(ungroundedQuizGates.find(g => g.name === "quiz_grounded_in_study_guide")?.pass).toBe(false);
  });
});
