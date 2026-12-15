> [!WARNING]
> **Superseded v1 Snapshot:** This document captures the original single-user v1 (`security-path`) PRD from November 2026 and is preserved strictly for historical reference. Kora has since evolved into a multi-user, topic-agnostic AI **Path** learning platform — see [GLOSSARY.md](../../GLOSSARY.md), [DESIGN.md](../../DESIGN.md), [README.md](../../README.md), and [docs/adr/](../adr/) for current behavior.

# PRD: Security Path

Status: draft, 29 Nov 2026. Owner: PO. Source plan: [security path Page](https://cursor.com/canvas/store-9056f528-a8f6-4f85-aa52-76b7354bf3cf/0b190e84-aded-4635-bb26-33ef7f110997). Vocabulary: see `GLOSSARY.md`.

## Problem Statement

I'm a frontend engineer learning AppSec on the side, about 8 to 10 hours a week, next to a full-time job. The plan exists (four phases over 12 to 15 months: PortSwigger Web Security Academy, OWASP, BSCP, bug bounty, write-ups), but it lives in a long research page. I lose track of where I am, I can't see progress building up, and nothing pulls me back after a busy week. Side-learning plans like this die quietly in week 3.

## Who it's for

Only me. One **Learner**, no sign-up for anyone else, nothing to sell. Nobody pays. The return is that I keep studying.

## Solution

A small web app that shows my **Roadmap** as **Phases** and **Steps**. Every **Step** links straight to the **Resources** it needs. I tick a **Step** off when I've done it. Ticking earns **XP**, fills phase and overall progress bars, keeps a weekly **Streak** alive, and unlocks **Badges** at milestones. Progress works on my laptop and my phone.

### The one core workflow

Open the app, see the current **Phase** and the next **Step**, open its **Resource**, do the work, come back, tick it off, see XP, progress, streak and any new badge.

## User Stories

1. As the Learner, I want to see the whole Roadmap as ordered Phases, so that I know the shape of the 12 months.
2. As the Learner, I want each Phase to list its Steps in order, so that I always know what comes next.
3. As the Learner, I want the app to open on my current Phase and next unticked Step, so that I can start studying in one click.
4. As the Learner, I want each Step to show its Resources as links, so that I never hunt for the lab or doc I need.
5. As the Learner, I want Resource links to open in a new tab, so that I keep my place in the app.
6. As the Learner, I want to tick a Step off, so that my progress is recorded.
7. As the Learner, I want to untick a Step I ticked by mistake, so that my progress stays honest.
8. As the Learner, I want each Completion to keep the date it happened, so that streaks and history are correct.
9. As the Learner, I want to see the XP I earned when I tick a Step, so that each step feels like a win.
10. As the Learner, I want to see my total XP, so that I see effort piling up.
11. As the Learner, I want a progress bar for each Phase, so that I know how close I am to finishing it.
12. As the Learner, I want an overall Roadmap progress bar, so that I see the big picture.
13. As the Learner, I want to see my current weekly Streak, so that I don't want to break it.
14. As the Learner, I want a week to count toward the Streak when I complete at least one Step in it (Monday to Sunday, Lisbon time), so that one study session a week is enough.
15. As the Learner, I want to see my longest Streak, so that I have something to beat.
16. As the Learner, I want to unlock a Badge when I complete my first Step, so that starting feels rewarded.
17. As the Learner, I want a Badge when I complete each Phase, so that big milestones feel big.
18. As the Learner, I want Badges for the plan's key moments (BSCP passed, first bug bounty report, first write-up published), so that the real-world wins show up in the app.
19. As the Learner, I want to see a newly unlocked Badge clearly the moment it unlocks, so that I notice it.
20. As the Learner, I want a page with all Badges, earned and locked, so that I can see what's left to chase.
21. As the Learner, I want locked Badges to show what unlocks them, so that I know what to aim for.
22. As the Learner, I want my progress to survive a refresh and show the same on my laptop and phone, so that I can tick steps wherever I am.
23. As the Learner, I want the app to work well on a phone screen, so that I can check what's next on the go.
24. As the Learner, I want only me to be able to see or change my progress, so that nobody else messes with it.
25. As the Learner, I want to change the Roadmap (add, reword, reorder or remove Steps and Resources) by editing one plain file in the repo, so that the plan can follow reality without an admin screen.
26. As the Learner, I want my existing Completions to survive a Roadmap edit, so that changing the plan doesn't wipe my history.

## Success metric

I tick off at least one Step every week for 8 consecutive weeks (a Streak of 8), and I finish the "Months 0 to 3" Phase by its planned end. If I stop opening the app after 2 to 3 weeks, we cut the project instead of adding features.

## Implementation Decisions

Product-level only. Architecture, stack and hosting are Engineering Lead's call.

- The Roadmap is hand-authored data in the repo, seeded once from the security path Page (4 Phases, their Steps, each Step's Resources and XP value). No syncing with the Page, no scraping PortSwigger or anyone else.
- Steps are concrete deliverables from the plan (for example "Finish Apprentice XSS labs"), not every single PortSwigger lab.
- Progress is manual: the Learner ticks Steps. No integration with PortSwigger, Hack The Box, TryHackMe or bug bounty platforms.
- Real-world milestones (BSCP passed, first report, first write-up) are ordinary Steps in the Roadmap, so their Badges unlock from Completions like everything else.
- XP, Streak and Badges are derived from Completions and the Roadmap.
- Completions are keyed so that rewording or reordering a Step keeps its history.
- Single Learner. Access is restricted to Guilherme; no multi-user model, no public profile.
- Progress must persist server-side (or equivalent) so it syncs across devices.

## Testing Decisions

- Test behaviour the Learner sees, not internals: ticking a Step changes XP, Phase progress, overall progress, Streak and Badge state as expected.
- The derived-state logic (XP totals, Phase and overall progress, Streak across week boundaries in Lisbon time, Badge unlock rules) is the highest-value seam: pure inputs (Roadmap + Completions + now) to outputs. Cover edge cases there: unticking, a Step completed on Sunday 23:59 vs Monday 00:01, a Roadmap edit after Completions exist.
- One end-to-end check of the core workflow: open, tick the next Step, see the update, refresh, still there.

## Out of Scope

- Anyone but Guilherme as a user: sign-up, teams, sharing, public profiles, leaderboards.
- Selling it. If that idea comes up, it goes to Skeptic.
- Reminders, emails, push notifications.
- Logging study hours or time per Step.
- An AI tutor, quizzes, or content written inside the app.
- Automatic progress from PortSwigger, HTB, TryHackMe or bug bounty sites.
- An in-app Roadmap editor.
- Notes or journaling per Step.
- Job tracking, salary data, or anything else from the research Page beyond the plan.

## Open risks

- Novelty fades: badges and streaks may stop motivating after a few weeks. The success metric is there to catch it early.
- Steps that are too big (weeks long) make the Streak hard to keep. Seed the Roadmap with steps sized to one or two sessions.
- Building the app becomes procrastination from actually studying. Keep the MVP to the core workflow; ship in days, not weeks.

## Further Notes

- Design goes to Pixel next (DESIGN.md and mockups); high-level tickets come after the design is approved.
