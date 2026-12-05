---
status: accepted
---

# Hybrid quiz-gated progression with readable-ahead Steps and manual override

Knowledge **Steps** default to sequential **Quiz**-gated progression (passing ≥ 80% on a 4–5 question multiple-choice **Quiz** records **Completion** and unlocks the next **Step**), while hands-on deliverables use manual check-off. Future **Steps** remain readable ahead of time so **Learners** can inspect **Study Briefs** and **Resources**, and the current unlocked **Step** always provides an explicit "skip quiz & mark complete" override so an off-target AI question never blocks progress.

## Considered Options

- **Strict hard-locked LMS (no skip, locked steps hidden)**: High risk of blocking Learners on hands-on projects or flawed generated questions.
- **Free-order manual checklist (v1 behavior)**: No active recall check before advancing; defeats the goal of verifying understanding.

## Consequences

- Passing a **Quiz** creates a sticky **Completion**; retaking a passed **Quiz** works as practice without revoking **Completion** or **XP**.
- Unticking a manual or overridden **Step** stays allowed without cascade-deleting **Completions** on later **Steps**.
