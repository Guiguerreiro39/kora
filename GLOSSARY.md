# Kora

A multi-user learning tracker that turns any topic into a structured, AI-generated **Path** with study briefs, notes, quizzes, chapter summaries, and game mechanics so **Learners** keep studying.

## Language

### The plan

**Path**:
A complete learning plan for one topic, made of ordered **Chapters**. Owned privately by one **Learner**, created through an **Intake** conversation, and either active or archived.
_Avoid_: Roadmap, course, curriculum, template

**Chapter**:
One thematic stage of a **Path**, made of ordered **Steps**.
_Avoid_: Phase, level, module, stage

**Step**:
One concrete deliverable or learning unit inside a **Chapter**, pairing a **Study Brief** with **Resources**. Completed either by passing its **Quiz** or by manual check-off for hands-on deliverables.
_Avoid_: Task, lesson, lab, item

**Study Brief**:
A concise in-app orientation for a **Step** stating its learning objectives and core concepts.
_Avoid_: Lesson body, textbook, article

**Resource**:
A verified external link a **Step** points to (documentation, a tutorial, an interactive lab, a video, or a book).
_Avoid_: Content, material, link

### Creation

**Intake**:
A short adaptive conversation where the **Learner** states what they want to learn and refines a **Draft Path** before starting it.
_Avoid_: Onboarding, wizard, prompt

**Draft Path**:
An uncommitted preview of a **Path** generated during an **Intake** that can be revised through conversation before the **Learner** confirms and starts it.
_Avoid_: Preview plan, proposal

### Study tools

**Note**:
The **Learner**'s own Markdown notes attached to a single **Step**.
_Avoid_: Journal, memo, scratchpad

**Quiz**:
A short set of multiple-choice questions generated for a **Step** to verify understanding before advancing.
_Avoid_: Test, exam, assessment

**Quiz Attempt**:
One graded submission of a **Quiz** by the **Learner**, recording score, pass/fail result, and per-question answers.
_Avoid_: Run, try, submission

**Chapter Summary**:
An AI-synthesized revision sheet for a **Chapter** distilled from its **Steps**, **Study Briefs**, and the **Learner**'s **Notes** in that **Chapter**.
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
