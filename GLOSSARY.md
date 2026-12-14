# Kora

A multi-user learning tracker that turns any topic into a structured, AI-generated **Path** with **Study Guides**, **Tutor** coaching, notes, quizzes, chapter summaries, and game mechanics so **Learners** keep studying.

## Language

### The plan

**Path**:
A complete learning plan for one topic, made of **Chapters** linked by **Prerequisites** into a linear chain or branching graph. Owned privately by one **Learner**, created through an **Intake** conversation, and either active or archived.
_Avoid_: Roadmap, course, curriculum, template

**Chapter**:
One thematic stage of a **Path**, made of ordered **Steps**. Unlocks once all of its **Prerequisite** **Chapters** are complete (or immediately when it has no **Prerequisites**).
_Avoid_: Phase, level, module, stage, section

**Prerequisite**:
A required **Chapter** within the same **Path** that must be 100% complete before a dependent **Chapter** unlocks (strict AND semantics across all **Prerequisites**).
_Avoid_: Dependency, blocker, parent

**Branch**:
One of two or more parallel tracks of **Chapters** in a **Path** that can be studied in any order once unlocked; every **Branch** is a first-class required unit of the **Path**.
_Avoid_: Track, elective, optional path

**Step**:
One concrete deliverable or learning unit inside a **Chapter**, pairing an upfront **Study Brief** with an on-demand **Study Guide**, **Tutor**, and curated external **Resources**. Completed either by passing its **Quiz** or by manual check-off for hands-on deliverables.
_Avoid_: Task, lesson, lab, item

**Study Brief**:
A concise upfront orientation (2–4 sentences) generated in the **Draft Path** stating a **Step**'s learning objectives and core concepts, always readable immediately including on locked **Steps**.
_Avoid_: Lesson body, textbook, article

**Resource**:
A verified external learning item a **Step** points to — a specific video, article, documentation page, book, course, or interactive lab rather than a generic site homepage — serving as a curated optional deep-dive on conceptual **Steps** or hands-on reference on manual **Steps**, and optionally surfacing an embedded player or preview image.
_Avoid_: Content, material, link

### Creation

**Intake**:
An adaptive AI conversation where the **Learner** clarifies goals into an **Intake Brief**, confirms readiness, and reviews or revises a **Draft Path** before starting it.
_Avoid_: Onboarding, wizard, prompt

**Intake Brief**:
The structured summary of a **Learner**'s topic, starting baseline, target horizon and mastery depth, scope boundaries, constraints, and readiness state captured during an **Intake** to guide **Draft Path** generation and calibrate **Study Guides**, **Quizzes**, **Chapter Summaries**, and the **Tutor**.
_Avoid_: Intake metadata, preferences, intake context, onboarding profile

**Draft Path**:
An uncommitted **Path** preview generated asynchronously during an **Intake** — tracked through generating, ready, and failed states — that can be inspected and revised before the **Learner** confirms and starts it.
_Avoid_: Preview plan, proposal

### Study tools

**Study Guide**:
Self-contained, on-demand in-app teaching material generated per **Step** in plain Markdown, tailored to the **Learner**'s **Intake Brief** and structured around core concepts, worked examples, pitfalls, and formative self-checks.
_Avoid_: Lesson, textbook, article, tutorial

**Tutor**:
A persistent, read-only, **Step**-scoped AI coach that answers questions, probes understanding, and adapts between direct explanations and Socratic hints using the **Step**'s **Study Guide**, **Resources**, **Notes**, and **Intake Brief**, while staying strictly isolated from **Quiz** questions and answers.
_Avoid_: Assistant, chatbot, copilot

**Note**:
The **Learner**'s own Markdown notes attached to a single **Step**.
_Avoid_: Journal, memo, scratchpad

**Quiz**:
A scenario-focused set of multiple-choice questions generated for a **Step**, calibrated to the **Intake Brief** and grounded in its **Study Guide** and **Study Brief**, to verify understanding before advancing.
_Avoid_: Test, exam, assessment

**Quiz Attempt**:
One graded submission of a **Quiz** by the **Learner**, recording score, pass/fail result, and per-question answers.
_Avoid_: Run, try, submission

**Chapter Summary**:
An AI-synthesized revision sheet for a **Chapter** distilled from its **Steps**, **Study Briefs**, generated **Study Guides**, the **Learner**'s **Notes**, and the **Intake Brief**.
_Avoid_: Recap, digest, overview

### Progress

**Completion**:
The record that a **Learner** finished a **Step** (by passing its **Quiz**, ticking a manual **Step**, or using an override), with the date it happened.
_Avoid_: Check, done-mark

**Learner**:
A person with an account in Kora who creates and works through private **Paths**, with a personal timezone for **Streak** calculation.
_Avoid_: User, player, account

### Game mechanics

**XP**:
Points earned when a **Step** gets a **Completion**, tracked per **Path** and summed across all of a **Learner**'s **Paths**.
_Avoid_: Score, points

**Badge**:
A named award scoped to a **Path**, unlocked once when a milestone condition is met (first **Step**, **Chapter** complete, or **Path** complete).
_Avoid_: Achievement, trophy

**Streak**:
The number of consecutive calendar weeks (Monday to Sunday in the **Learner**'s timezone) with at least one **Completion** across any of their **Paths**.
_Avoid_: Chain, run
