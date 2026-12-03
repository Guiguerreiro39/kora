---
status: accepted
---

# Lazy on-demand generation for Quizzes and Chapter Summaries

During an **Intake**, Kora generates only the **Path** structure (**Chapters**, **Steps**, **Study Briefs**, and grounded **Resources**); **Quizzes** and **Chapter Summaries** are generated lazily on first request and cached in the database. Upfront generation across 30+ Steps would make **Path** creation slow, burn AI quota on Steps a **Learner** never reaches, and prevent **Chapter Summaries** from incorporating the **Learner**'s own **Notes**.

## Considered Options

- **Pre-generate everything during Intake**: Faster clicks later, but 5–10× higher latency and token cost at Path creation, plus static Chapter Summaries that cannot synthesize Learner Notes.
- **Generate ephemerally on every view**: Avoids cache tables, but wastes API quota and makes revisiting a Quiz or Summary slow and inconsistent.

## Consequences

- **Quizzes** are cached per **Step** with an explicit option to generate a fresh question set on retry.
- **Chapter Summaries** are cached per **Chapter** with an explicit **Regenerate** action (counted against per-Learner AI quotas) when the **Learner** adds more **Notes**.
