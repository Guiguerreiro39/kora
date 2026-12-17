import { Link } from "@tanstack/react-router";
import { findChapterNumber } from "@/features/badges/ui/badge-list";
import { BadgeRing } from "@/features/badges/ui/badge-ring";
import type { BadgeView } from "@/shared/api/generated/models/badgeView";
import type { ChapterView } from "@/shared/api/generated/models/chapterView";
import { Button } from "@/shared/ui/button";

export interface UnlockBandProps {
  pathId: string;
  badges: readonly BadgeView[];
  chapters: readonly ChapterView[];
}

function reasonFor(badge: BadgeView, chapters: readonly ChapterView[]): string {
  const { rule } = badge;
  if (rule.kind === "firstCompletion") {
    return "Your first Step is done.";
  }
  if (rule.kind === "chapterComplete") {
    const chapter = chapters.find((entry) => entry.id === rule.chapterId);
    if (!chapter) {
      return badge.description;
    }
    const stepWord = chapter.steps.length === 1 ? "Step" : "Steps";
    const done = `All ${chapter.steps.length} ${stepWord} of ${chapter.title} are done.`;
    const completedSet = new Set(
      chapters.filter((entry) => entry.done >= entry.total && entry.total > 0).map((e) => e.id),
    );
    const unlockedNext = chapters.filter(
      (entry) =>
        entry.id !== chapter.id &&
        entry.done < entry.total &&
        entry.prerequisiteChapterIds.includes(chapter.id) &&
        entry.prerequisiteChapterIds.every((pid) => pid === chapter.id || completedSet.has(pid)),
    );
    if (unlockedNext.length === 1) {
      const [nextChapter] = unlockedNext;
      if (nextChapter) {
        return `${done} ${nextChapter.title} is next.`;
      }
    }
    if (unlockedNext.length >= 2) {
      return `${done} ${unlockedNext.map((c) => c.title).join(" & ")} unlocked next.`;
    }
    return done;
  }
  if (rule.kind === "pathComplete") {
    return "Every Step in this Path is done.";
  }
  return badge.description;
}

export function UnlockBand({ pathId, badges, chapters }: UnlockBandProps) {
  return (
    <div aria-live="polite">
      {badges.length > 0 ? (
        <div className="band-open -mx-4 -mt-5 mb-6 md:mx-0 md:mt-0">
          <div className="min-h-0 overflow-hidden">
            <section
              aria-label="Badges earned"
              className="bg-accent-wash border-accent-border border-b px-4 py-5 md:flex md:items-center md:gap-4 md:rounded-md md:border md:p-5"
            >
              <div className="flex flex-col gap-4 md:min-w-0 md:flex-1">
                {badges.map((badge) => (
                  <div key={badge.id} className="grid grid-cols-[64px_1fr] items-center gap-4">
                    <BadgeRing
                      closing
                      earned
                      glyph={badge.glyph}
                      numeral={findChapterNumber(badge.rule, chapters)}
                      size={64}
                    />
                    <div className="min-w-0">
                      <h2 className="text-ink text-lg font-semibold tracking-[-0.01em] text-balance">
                        Badge earned: {badge.name}
                      </h2>
                      <p className="text-graphite mt-0.5 text-sm text-pretty">
                        {reasonFor(badge, chapters)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-4 md:mt-0 md:shrink-0">
                <Button asChild variant="line">
                  <Link params={{ pathId }} to="/paths/$pathId/badges">
                    See Badges
                  </Link>
                </Button>
              </div>
            </section>
          </div>
        </div>
      ) : null}
    </div>
  );
}
